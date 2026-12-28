-- TEST-only pre-use rollback. Refuse after any links have been saved or published.
BEGIN;
SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='30s';
DO $guard$ BEGIN
 IF to_regprocedure('paw_webtest.event_links_allowed(jsonb)') IS NULL OR EXISTS (SELECT 1 FROM paw_webtest.items WHERE kind='event' AND (draft?'links' OR visible?'links')) THEN RAISE EXCEPTION 'Rollback blocked: preserve event link data';END IF;
 IF strpos(pg_get_functiondef('public.paw_test_editor(text,text,text,integer,jsonb)'::regprocedure),'paw_webtest.event_links_allowed')=0 OR strpos(pg_get_functiondef('public.paw_test_public_site()'::regprocedure),'paw_webtest.event_links_allowed')=0 THEN RAISE EXCEPTION 'Rollback baseline mismatch';END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.paw_test_editor(op text DEFAULT 'list'::text, k text DEFAULT ''::text, i text DEFAULT ''::text, v integer DEFAULT 0, d jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r text; allowed text[]; item paw_webtest.items; pair record; published jsonb; rid text:=coalesce(nullif(i,''),gen_random_uuid()::text);
begin
 select role into r from public.test_employee_access where auth_user_id=auth.uid() and is_active;
 if r is null or not coalesce(case when r='admin' then public.is_test_admin() else public.paw_test_email_stepup_status() end,false) then raise exception 'verification required' using errcode='42501';end if;
 allowed:=case when r in ('admin','operations','marketing_manager','qa_tester') then array['home','clinic','service','banner','event','guide','pet','lost','partner','settings'] else null::text[] end;
 if allowed is null then raise exception 'role denied' using errcode='42501';end if;
 if op='list' then
 return jsonb_build_object('role',r,'allowed',allowed,'items',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'rev',rev,'draft',draft,'published',visible is not null,'changed',visible is distinct from draft,'active',paw_webtest.active(visible)) order by updated desc,id),'[]') from paw_webtest.items where kind=any(allowed)),
 'audit',(select jsonb_agg(t) from (select a.at,a.action,a.id,a.rev,case when r='admin' then a.actor end as actor from paw_webtest.audit a join paw_webtest.items x using(id) where x.kind=any(allowed) order by at desc limit 40)t),
 'views',(select jsonb_agg(t) from (select path,src,sum(n) as total from paw_webtest.metrics where day>=(now() at time zone 'Asia/Kuwait')::date-29 group by path,src order by sum(n) desc limit 100)t),
 'orders',(select jsonb_agg(t) from (select service,src,count(*) as total from paw_webtest.inbox where created>=now()-interval '30 days' group by service,src)t),
 'cases',case when r in ('admin','operations','qa_tester') then (select jsonb_agg(t) from (select * from paw_webtest.inbox order by created desc limit 50)t) end,
 'finance',case when r='admin' then (select sum(total_amount) from public.test_cases c join public.test_website_receipts w on w.case_id=c.id) end);
 end if;
 if k is null or not k=any(allowed) or op is null or op not in ('save','publish','hide') then raise exception 'role denied' using errcode='42501';end if;
 if k in ('home','banner','pet','settings') then rid:=k;end if;
 select * into item from paw_webtest.items where id=rid for update;
 if v is distinct from coalesce(item.rev,0) or (item.kind is not null and item.kind<>k) or (item.id is null and (op<>'save' or (i<>'' and k not in ('home','banner','pet','settings')))) then raise exception 'stale';end if;
 if op='save' then
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>1400000 or coalesce(trim(d->>'nameAr'),'')='' or coalesce(trim(d->>'nameEn'),'')='' then raise exception 'names';end if;
 if (d?'gallery' OR d?'icon') AND (k<>'event' OR NOT paw_webtest.event_media_allowed(d)) then raise exception 'invalid event gallery or icon';end if;
 for pair in select * from jsonb_each_text(d) loop
 if pair.key not in ('nameAr','nameEn','storyAr','storyEn','areaAr','areaEn','addressAr','addressEn','hoursAr','hoursEn','venueAr','venueEn','date','past','phone','map','url','pets','photo','mobile','rank','start','end','price','emergency','featured','book','paused','instagram','tiktok','whatsapp','apple','google','form','case','gallery','icon') or pair.value is null then raise exception 'field';end if;
 if pair.key in ('photo','mobile') and pair.value<>'' then
 if pair.value !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/=]+$' or length(pair.value)>690000 then raise exception 'image';end if;
 elsif pair.key in ('gallery','icon') then
 if k<>'event' then raise exception 'event media only';end if;
 elsif pair.key='pets' then
 if jsonb_typeof(d->'pets')<>'array' or not (d->'pets'<@'["Cat","Dog","Bird","Other"]'::jsonb) then raise exception 'pets';end if;
 elsif pair.key in ('past','emergency','featured','book','paused') then
 if jsonb_typeof(d->pair.key)<>'boolean' then raise exception 'flag';end if;
 elsif jsonb_typeof(d->pair.key)<>'string' or length(pair.value)>4000 then raise exception 'text';end if;
 if pair.key in ('map','url','instagram','tiktok','apple','google') and pair.value<>'' and pair.value !~ '^https://[A-Za-z0-9.-]+(/[^[:space:]]*)?$' then raise exception 'https';end if;
 if pair.key in ('phone','whatsapp') and pair.value<>'' and pair.value !~ '^[0-9]{8}$' then raise exception 'phone';end if;
 end loop;
 if d?'rank' and d->>'rank' !~ '^[0-9]{1,4}$' then raise exception 'rank';end if;
 if nullif(d->>'start','')::timestamptz>=nullif(d->>'end','')::timestamptz then raise exception 'dates';end if;
 perform paw_webtest.active(d);
 if k='service' and (item.draft?'form') then d:=d||jsonb_build_object('form',item.draft->>'form');end if;
 if k='service' and not exists(select 1 from paw_webtest.items where kind='service' and id=d->>'form' and id=draft->>'form') then raise exception 'form';end if;
 if k='lost' and not exists(select 1 from paw_webtest.inbox where consent AND service='lost-and-found' and case_id::text=d->>'case') then raise exception 'consent';end if;
 if item.id is null then insert into paw_webtest.items(id,kind,draft) values(rid,k,d) returning * into item;
 else update paw_webtest.items set draft=d,rev=rev+1,updated=now() where id=rid returning * into item;end if;
 else
 if op='publish' then
 published:=item.draft;
 if k='event' and (jsonb_typeof(published->'date') is distinct from 'string' OR coalesce(published->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR NOT coalesce(pg_catalog.pg_input_is_valid(published->>'date','date'),false) OR EXISTS (SELECT 1 FROM unnest(ARRAY['storyAr','storyEn','venueAr','venueEn']) AS required(field) WHERE jsonb_typeof(published->required.field) IS DISTINCT FROM 'string' OR coalesce(published->>required.field,'') !~ '[^[:space:]]')) then raise exception 'event_required' using errcode='22023';end if;
 if k='event' and not paw_webtest.event_media_allowed(published) then raise exception 'invalid event gallery or icon';end if;
 if k='clinic' and (coalesce(published->>'phone','')='' or coalesce(published->>'areaAr','')='' or coalesce(published->>'areaEn','')='' or coalesce(jsonb_array_length(published->'pets'),0)=0) then raise exception 'clinic';end if;
 if k='banner' and (coalesce(published->>'photo','')='' or coalesce(published->>'mobile','')='') then raise exception 'banner';end if;
 if k='lost' then
 if not exists(select 1 from paw_webtest.inbox where consent AND service='lost-and-found' and case_id::text=published->>'case') then raise exception 'consent';end if;
 if not paw_webtest.lost_public_allowed(published) then raise exception 'lost publication: remove private details and unsupported fields';end if;
 -- Retain consent reference in the private publication snapshot only.
 end if;
 end if;
 update paw_webtest.items set visible=published,rev=rev+1,updated=now() where id=rid returning * into item;
 end if;
 insert into paw_webtest.audit(actor,action,id,rev) values(auth.uid(),op,rid,item.rev);
 return jsonb_build_object('id',rid,'rev',item.rev);
end$function$;
CREATE OR REPLACE FUNCTION public.paw_test_public_site()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT coalesce(jsonb_agg(
 coalesce((SELECT jsonb_object_agg(e.key,e.value) FROM jsonb_each(x.visible) e
 WHERE e.key=ANY(CASE x.kind
 WHEN 'service' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','form','paused','price','photo','rank']
 WHEN 'clinic' THEN ARRAY['nameAr','nameEn','areaAr','areaEn','addressAr','addressEn','hoursAr','hoursEn','phone','map','pets','photo','emergency','featured','book','rank']
 WHEN 'event' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','date','venueAr','venueEn','past','photo','gallery','icon','url','rank']
 WHEN 'banner' THEN ARRAY['nameAr','nameEn','photo','mobile','url','rank']
 WHEN 'home' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','photo','rank']
 WHEN 'guide' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','photo','url','rank']
 WHEN 'pet' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','photo','price','url','rank']
 WHEN 'partner' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','photo','url','rank']
 WHEN 'lost' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','photo','rank']
 WHEN 'settings' THEN ARRAY['nameAr','nameEn','phone','whatsapp','apple','google','instagram','tiktok','rank']
 ELSE ARRAY[]::text[] END)
 AND (e.key NOT IN ('gallery','icon') OR (x.kind='event' AND paw_webtest.event_media_allowed(x.visible)))
 AND (x.kind<>'settings' OR CASE e.key
 WHEN 'phone' THEN e.value#>>'{}'='41117003'
 WHEN 'whatsapp' THEN e.value#>>'{}'='41117003'
 WHEN 'apple' THEN e.value#>>'{}' ~ '^https://apps[.]apple[.]com/([a-z]{2}/)?app/([a-zA-Z0-9-]+/)?id6474899820/?$'
 WHEN 'google' THEN e.value#>>'{}' ~ '^https://play[.]google[.]com/store/apps/details[?]id=com[.]paw[.]customer(&hl=[a-z]{2}(-[A-Za-z]{2})?)?(&gl=[A-Za-z]{2})?$'
 WHEN 'instagram' THEN e.value#>>'{}' ~ '^https://(www[.])?instagram[.]com/pawapp_/?$'
 WHEN 'tiktok' THEN e.value#>>'{}' ~ '^https://(www[.])?tiktok[.]com/@pawappkw/?$'
 ELSE true END)),'{}'::jsonb)
 ||jsonb_build_object('id',x.id,'kind',x.kind,'published',true)
 ORDER BY coalesce((x.visible->>'rank')::int,100),x.id),'[]'::jsonb)
 FROM paw_webtest.items x
 WHERE paw_webtest.active(x.visible)
 AND x.kind IN ('service','clinic','event','banner','home','guide','pet','partner','lost','settings')
 AND (x.kind<>'settings' OR x.id='settings')
 AND (x.kind<>'lost' OR (paw_webtest.lost_public_allowed(x.visible) AND EXISTS(
 SELECT 1 FROM paw_webtest.inbox q WHERE q.consent IS TRUE AND q.service='lost-and-found' AND q.case_id::text=x.visible->>'case')));
$function$;
DROP FUNCTION paw_webtest.event_links_allowed(jsonb) RESTRICT;
COMMIT;
