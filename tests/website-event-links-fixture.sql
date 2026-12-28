-- Disposable PostgreSQL fixture, never a remote project.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA paw_webtest;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('fixture.uid',true),'')::uuid$$;
CREATE FUNCTION public.is_test_admin() RETURNS boolean LANGUAGE sql AS $$SELECT current_setting('fixture.verified',true)='yes'$$;
CREATE FUNCTION public.paw_test_email_stepup_status() RETURNS boolean LANGUAGE sql AS $$SELECT current_setting('fixture.verified',true)='yes'$$;
CREATE FUNCTION paw_webtest.active(d jsonb) RETURNS boolean LANGUAGE sql AS $$SELECT d IS NOT NULL$$;
CREATE FUNCTION paw_webtest.lost_public_allowed(d jsonb) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE TABLE public.test_employee_access(auth_user_id uuid,role text,is_active boolean);
CREATE TABLE public.test_cases(id bigint,total_amount numeric);
CREATE TABLE public.test_website_receipts(case_id bigint);
CREATE TABLE paw_webtest.items(id text PRIMARY KEY,kind text,draft jsonb,visible jsonb,rev integer DEFAULT 1,updated timestamptz DEFAULT now());
CREATE TABLE paw_webtest.audit(actor uuid,action text,id text,rev int,at timestamptz DEFAULT now());
CREATE TABLE paw_webtest.metrics(path text,src text,n int,day date);
CREATE TABLE paw_webtest.inbox(case_id bigint,service text,src text,consent boolean,created timestamptz);
INSERT INTO public.test_employee_access VALUES ('10000000-0000-0000-0000-000000000001','operations',true),('10000000-0000-0000-0000-000000000002','accountant',true);
CREATE OR REPLACE FUNCTION paw_webtest.event_media_allowed(d jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE entry jsonb; s text; raw bytea;
BEGIN
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 IF d?'icon' AND (jsonb_typeof(d->'icon') IS DISTINCT FROM 'string' OR NOT (d->>'icon'=ANY(ARRAY['PawPrint','HeartHandshake','CalendarDays','Dog','Cat','Heart','Sparkles','Camera','ShoppingBag','BookOpen']))) THEN RETURN false; END IF;
 IF NOT(d?'gallery') THEN RETURN true; END IF;
 IF jsonb_typeof(d->'gallery') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(d->'gallery')>8 THEN RETURN false; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(d->'gallery') LOOP
  IF jsonb_typeof(entry) IS DISTINCT FROM 'string' THEN RETURN false; END IF;
  s:=entry#>>'{}';
  IF length(s)>80000 OR s !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+={0,2}$' THEN RETURN false; END IF;
  BEGIN
   raw:=decode(substring(s from 24),'base64');
   IF octet_length(raw)<16 OR substring(raw from 1 for 3)<>decode('ffd8ff','hex') OR substring(raw from octet_length(raw)-1 for 2)<>decode('ffd9','hex') THEN RETURN false; END IF;
  EXCEPTION WHEN OTHERS THEN RETURN false;
  END;
 END LOOP;
 RETURN true;
END $function$;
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
CREATE OR REPLACE FUNCTION public.paw_test_public_events(p_mode text, p_event_id text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT coalesce(jsonb_agg(CASE
 WHEN p_mode='covers' THEN jsonb_build_object('id',x->>'id','kind','event','published',true,'photo',x->>'photo')
 WHEN p_mode='list' AND x->>'kind'='event' THEN (x-'photo'-'gallery')||jsonb_build_object('hasPhoto',coalesce(x->>'photo','')<>'')
 WHEN x->>'kind'='service' THEN x-'photo'
 ELSE x END ORDER BY ord),'[]'::jsonb)
 FROM jsonb_array_elements(public.paw_test_public_site()) WITH ORDINALITY AS a(x,ord)
 WHERE (p_mode='list' AND x->>'kind' IN ('event','service','settings'))
 OR (p_mode='covers' AND x->>'kind'='event' AND jsonb_typeof(x->'photo')='string' AND coalesce(x->>'photo','')<>'')
 OR (p_mode='detail' AND (x->>'kind' IN ('service','settings') OR (x->>'kind'='event' AND x->>'id'=p_event_id AND p_event_id~'^[A-Za-z0-9-]{1,100}$')));
$function$;

REVOKE ALL ON FUNCTION public.paw_test_editor(text,text,text,integer,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.paw_test_editor(text,text,text,integer,jsonb) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.paw_test_public_site(),public.paw_test_public_events(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.paw_test_public_site(),public.paw_test_public_events(text,text) TO anon,authenticated,service_role;
REVOKE ALL ON FUNCTION paw_webtest.event_media_allowed(jsonb) FROM PUBLIC;
INSERT INTO paw_webtest.items(id,kind,draft,visible) SELECT 'fixture-event','event',d,d FROM (SELECT '{"nameAr":"Test AR","nameEn":"Fixture","date":"2027-01-02","storyAr":"AR","storyEn":"EN","venueAr":"AR","venueEn":"EN","url":"https://example.org/main"}'::jsonb AS d)s;
SET fixture.uid='10000000-0000-0000-0000-000000000001';SET fixture.verified='yes';
SET ROLE authenticated;
DO $test$
DECLARE d jsonb;
BEGIN
 d:=(public.paw_test_editor('list')->'items'->0->'draft')||'{"links":["https://example.org/extra"]}'::jsonb;
 BEGIN PERFORM public.paw_test_editor('save','event','fixture-event',1,d);RAISE EXCEPTION 'RED unexpectedly accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'field' THEN RAISE;END IF;END;
END $test$;
RESET ROLE;
\echo PASS baseline rejected new field
\ir ../release-notes/website-event-links-test.sql
\ir ../release-notes/website-event-links-rollback-test.sql
\ir ../release-notes/website-event-links-test.sql
\echo PASS install, pre-use rollback and reinstall
DO $test$ BEGIN
 IF has_function_privilege('anon','public.paw_test_editor(text,text,text,integer,jsonb)','EXECUTE') OR NOT has_function_privilege('authenticated','public.paw_test_editor(text,text,text,integer,jsonb)','EXECUTE') OR has_function_privilege('authenticated','paw_webtest.event_links_allowed(jsonb)','EXECUTE') OR NOT has_function_privilege('anon','public.paw_test_public_site()','EXECUTE') THEN RAISE EXCEPTION 'ACL regression';END IF;
END $test$;
SET ROLE authenticated;
DO $test$
DECLARE d jsonb; links jsonb:='["https://example.org/extra","https://www.facebook.com/example/"]'; out jsonb; bad jsonb; prior jsonb;
BEGIN
 prior:=public.paw_test_editor('list')->'items'->0->'draft';
 d:=prior||jsonb_build_object('links',links);
 out:=public.paw_test_editor('save','event','fixture-event',1,d);
 IF (out->>'rev')::int<>2 OR (public.paw_test_editor('list')->'items'->0->'draft'->'links') IS DISTINCT FROM links THEN RAISE EXCEPTION 'save failed';END IF;
 IF (public.paw_test_public_site()->0)?'links' THEN RAISE EXCEPTION 'draft leaked';END IF;
 PERFORM public.paw_test_editor('publish','event','fixture-event',2,'{}');
 IF (public.paw_test_public_site()->0->'links') IS DISTINCT FROM links OR (public.paw_test_public_events('list','')->0->'links') IS DISTINCT FROM links OR (public.paw_test_public_events('detail','fixture-event')->0->'links') IS DISTINCT FROM links THEN RAISE EXCEPTION 'public projection failed';END IF;
 PERFORM public.paw_test_editor('save','event','fixture-event',3,prior);
 IF (public.paw_test_editor('list')->'items'->0->'draft'->'links') IS DISTINCT FROM links THEN RAISE EXCEPTION 'legacy save lost links';END IF;
 FOR bad IN SELECT value FROM jsonb_array_elements('[null,{},["javascript:alert(1)"],["http://example.org/"],["https://user:pass@example.org/"],["https://example.org/main"],["https://example.org/a","https://example.org/a"],[1],["https://a.org/1","https://a.org/2","https://a.org/3","https://a.org/4","https://a.org/5","https://a.org/6","https://a.org/7","https://a.org/8","https://a.org/9"]]'::jsonb) LOOP
 BEGIN PERFORM public.paw_test_editor('save','event','fixture-event',4,prior||jsonb_build_object('links',bad)); RAISE EXCEPTION 'bad links accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'invalid event links' THEN RAISE;END IF;END;
 END LOOP;
 BEGIN PERFORM public.paw_test_editor('save','clinic','',0,d);RAISE EXCEPTION 'cross-kind allowed';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'invalid event links' THEN RAISE;END IF;END;
 BEGIN PERFORM public.paw_test_editor('save','event','fixture-event',3,d);RAISE EXCEPTION 'stale allowed';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'stale' THEN RAISE;END IF;END;
 PERFORM public.paw_test_editor('save','event','fixture-event',4,prior||'{"links":[]}'::jsonb);
 IF (public.paw_test_public_site()->0->'links') IS DISTINCT FROM links THEN RAISE EXCEPTION 'unpublished removal leaked';END IF;
 PERFORM public.paw_test_editor('publish','event','fixture-event',5,'{}');
 IF (public.paw_test_public_site()->0->'links') IS DISTINCT FROM '[]'::jsonb OR (public.paw_test_public_site()->0->>'url') IS DISTINCT FROM 'https://example.org/main' THEN RAISE EXCEPTION 'removal or legacy URL failed';END IF;
END $test$;
SET fixture.uid='10000000-0000-0000-0000-000000000002';
DO $test$ BEGIN
 BEGIN PERFORM public.paw_test_editor('list');RAISE EXCEPTION 'accountant allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $test$;
RESET ROLE;
SET ROLE anon;
DO $test$ BEGIN
 BEGIN PERFORM public.paw_test_editor('list');RAISE EXCEPTION 'anonymous editor allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF (public.paw_test_public_events('list','')->0->'links') IS DISTINCT FROM '[]'::jsonb THEN RAISE EXCEPTION 'anonymous public feed regression';END IF;
END $test$;
RESET ROLE;
\echo PASS save, publication, old client compatibility, removal, invalid values, stale revision, role checks and public feed
