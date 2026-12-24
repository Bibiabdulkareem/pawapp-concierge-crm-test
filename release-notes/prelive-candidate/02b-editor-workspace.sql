-- Additive editor/workspace candidate, no account activation.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $release$
DECLARE f record;
BEGIN
 IF current_setting('pawapp.release_stage',true) IS DISTINCT FROM 'website-editor-workspace-v1' THEN RAISE EXCEPTION 'Explicit release stage required';END IF;
 IF to_regnamespace('paw_web') IS NULL OR to_regclass('paw_web.alerts') IS NOT NULL OR to_regprocedure('public.paw_live_editor(text,text,text,integer,jsonb)') IS NOT NULL OR to_regprocedure('public.paw_live_qa_workspace()') IS NOT NULL OR to_regprocedure('public.paw_live_qa_advance(bigint,text,text,timestamp with time zone)') IS NOT NULL THEN RAISE EXCEPTION 'Editor prerequisites or collision';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.test_employee_access'::regclass AND conname='test_employee_access_role_check' AND pg_get_constraintdef(oid) LIKE '%qa_tester%') THEN RAISE EXCEPTION 'Restricted role required';END IF;
 FOR f IN SELECT unnest(ARRAY['paw_web.items','paw_web.audit','paw_web.metrics','paw_web.inbox','public.test_cases','public.test_employee_access','public.test_providers','public.test_services','public.test_pet_registry','public.test_followups','public.test_client_payments','public.test_settlements']) AS name LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass(f.name) AND relrowsecurity) THEN RAISE EXCEPTION 'Protected relation missing/RLS disabled: %',f.name;END IF;
 END LOOP;
 FOR f IN SELECT * FROM (VALUES ('paw_security.email_admin_session_active(uuid,uuid)','4026c4c6c9ed0774e686a634d2d1224a'),('public.is_test_admin()','02797e7a8e2b6bb747f77aae83034772'),('public.test_finance_role(boolean)','3d6d1484a914eb559237bb38f745389f')) AS p(signature,hash) LOOP
 IF to_regprocedure(f.signature) IS NULL OR md5(pg_get_functiondef(to_regprocedure(f.signature))) IS DISTINCT FROM f.hash THEN RAISE EXCEPTION 'Authorization baseline differs: %',f.signature;END IF;
 END LOOP;
END $release$;
CREATE TABLE paw_web.alerts(case_id bigint PRIMARY KEY REFERENCES paw_web.inbox(case_id),has_photo boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE paw_web.alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON paw_web.alerts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION paw_web.is_verified_qa() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$ SELECT EXISTS(SELECT 1 FROM public.test_employee_access a WHERE a.auth_user_id=auth.uid() AND a.role='qa_tester' AND a.is_active) AND coalesce(public.paw_test_email_stepup_status(),false) $$;
REVOKE ALL ON FUNCTION paw_web.is_verified_qa() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.paw_live_editor(op text DEFAULT 'list'::text, k text DEFAULT ''::text, i text DEFAULT ''::text, v integer DEFAULT 0, d jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r text; allowed text[]; item paw_web.items; pair record; published jsonb; rid text:=coalesce(nullif(i,''),gen_random_uuid()::text);
begin
 select role into r from public.test_employee_access where auth_user_id=auth.uid() and is_active;
 if r is null or not coalesce(case when r='admin' then public.is_test_admin() else public.paw_test_email_stepup_status() end,false) then raise exception 'verification required' using errcode='42501';end if;
 allowed:=case when r in ('admin','operations','marketing_manager','qa_tester') then array['home','clinic','service','banner','event','guide','pet','lost','partner','settings'] else null::text[] end;
 if allowed is null then raise exception 'role denied' using errcode='42501';end if;
 if op='list' then
 return jsonb_build_object('role',r,'allowed',allowed,'items',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'rev',rev,'draft',draft,'published',visible is not null,'changed',visible is distinct from draft,'active',paw_web.active(visible)) order by updated desc,id),'[]') from paw_web.items where kind=any(allowed)),
 'audit',(select jsonb_agg(t) from (select a.at,a.action,a.id,a.rev,case when r='admin' then a.actor end as actor from paw_web.audit a join paw_web.items x using(id) where x.kind=any(allowed) order by at desc limit 40)t),
 'views',(select jsonb_agg(t) from (select path,src,sum(n) as total from paw_web.metrics where day>=(now() at time zone 'Asia/Kuwait')::date-29 group by path,src order by sum(n) desc limit 100)t),
 'orders',(select jsonb_agg(t) from (select service,src,count(*) as total from paw_web.inbox where created>=now()-interval '30 days' group by service,src)t),
 'cases',case when r in ('admin','operations','qa_tester') then (select jsonb_agg(t) from (select * from paw_web.inbox order by created desc limit 50)t) end,
 'finance',case when r='admin' then (select sum(total_amount) from public.test_cases c join paw_web.inbox w on w.case_id=c.id) end);
 end if;
 if k is null or not k=any(allowed) or op is null or op not in ('save','publish','hide') then raise exception 'role denied' using errcode='42501';end if;
 if k in ('home','banner','pet','settings') then rid:=k;end if;
 select * into item from paw_web.items where id=rid for update;
 if v is distinct from coalesce(item.rev,0) or (item.kind is not null and item.kind<>k) or (item.id is null and (op<>'save' or (i<>'' and k not in ('home','banner','pet','settings')))) then raise exception 'stale';end if;
 if op='save' then
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>1400000 or coalesce(trim(d->>'nameAr'),'')='' or coalesce(trim(d->>'nameEn'),'')='' then raise exception 'names';end if;
 if (d?'gallery' OR d?'icon') AND (k<>'event' OR NOT paw_web.event_media_allowed(d)) then raise exception 'invalid event gallery or icon';end if;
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
 perform paw_web.active(d);
 if k='service' and (item.draft?'form') then d:=d||jsonb_build_object('form',item.draft->>'form');end if;
 if k='service' and not exists(select 1 from paw_web.items where kind='service' and id=d->>'form' and id=draft->>'form') then raise exception 'form';end if;
 if k='lost' and not exists(select 1 from paw_web.inbox where consent AND service='lost-and-found' and case_id::text=d->>'case') then raise exception 'consent';end if;
 if item.id is null then insert into paw_web.items(id,kind,draft) values(rid,k,d) returning * into item;
 else update paw_web.items set draft=d,rev=rev+1,updated=now() where id=rid returning * into item;end if;
 else
 if op='publish' then
 published:=item.draft;
 if k='event' and (jsonb_typeof(published->'date') is distinct from 'string' OR coalesce(published->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR NOT coalesce(pg_catalog.pg_input_is_valid(published->>'date','date'),false) OR EXISTS (SELECT 1 FROM unnest(ARRAY['storyAr','storyEn','venueAr','venueEn']) AS required(field) WHERE jsonb_typeof(published->required.field) IS DISTINCT FROM 'string' OR coalesce(published->>required.field,'') !~ '[^[:space:]]')) then raise exception 'event_required' using errcode='22023';end if;
 if k='event' and not paw_web.event_media_allowed(published) then raise exception 'invalid event gallery or icon';end if;
 if k='clinic' and (coalesce(published->>'phone','')='' or coalesce(published->>'areaAr','')='' or coalesce(published->>'areaEn','')='' or coalesce(jsonb_array_length(published->'pets'),0)=0) then raise exception 'clinic';end if;
 if k='banner' and (coalesce(published->>'photo','')='' or coalesce(published->>'mobile','')='') then raise exception 'banner';end if;
 if k='lost' then
 if not exists(select 1 from paw_web.inbox where consent AND service='lost-and-found' and case_id::text=published->>'case') then raise exception 'consent';end if;
 if not paw_web.lost_public_allowed(published) then raise exception 'lost publication: remove private details and unsupported fields';end if;
 -- Retain consent reference in the private publication snapshot only.
 end if;
 end if;
 update paw_web.items set visible=published,rev=rev+1,updated=now() where id=rid returning * into item;
 end if;
 insert into paw_web.audit(actor,action,id,rev) values(auth.uid(),op,rid,item.rev);
 return jsonb_build_object('id',rid,'rev',item.rev);
end$function$;

CREATE FUNCTION public.paw_live_qa_advance(p_case_id bigint, p_expected text, p_next text, p_appointment timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE oldrow public.test_cases%rowtype; newrow public.test_cases%rowtype;
BEGIN
 IF NOT paw_web.is_verified_qa() OR NOT public.paw_test_email_stepup_status() THEN RAISE EXCEPTION 'Verified QA session required' USING ERRCODE='42501'; END IF;
 IF NOT ((p_expected='new_request' AND p_next='client_contacted') OR (p_expected='client_contacted' AND p_next='doctor_confirmed') OR (p_expected='doctor_confirmed' AND p_next='appointment_completed')) THEN RAISE EXCEPTION 'Operational transition only' USING ERRCODE='42501'; END IF;
 IF p_next='doctor_confirmed' AND p_appointment IS NULL THEN RAISE EXCEPTION 'Appointment date required'; END IF;
 IF p_appointment IS NOT NULL AND (p_next<>'doctor_confirmed' OR p_appointment < now()-interval '1 day' OR p_appointment > now()+interval '1 year') THEN RAISE EXCEPTION 'Invalid appointment'; END IF;
 SELECT c.* INTO oldrow FROM public.test_cases c WHERE c.id=p_case_id AND EXISTS(SELECT 1 FROM paw_web.inbox w WHERE w.case_id=c.id) FOR UPDATE;
 IF NOT FOUND OR oldrow.workflow_status IS DISTINCT FROM p_expected OR coalesce(oldrow.total_amount,0)<>0 OR coalesce(oldrow.transport_total_amount,0)<>0 OR coalesce(oldrow.client_paid,false) OR coalesce(oldrow.transport_client_paid,false) OR EXISTS(SELECT 1 FROM public.test_client_payments p WHERE p.case_id=p_case_id) OR EXISTS(SELECT 1 FROM public.test_settlements s WHERE s.case_id=p_case_id) THEN RAISE EXCEPTION 'Only unpaid website cases without financial records are eligible'; END IF;
 UPDATE public.test_cases SET workflow_status=p_next,appointment_at=CASE WHEN p_next='doctor_confirmed' THEN p_appointment ELSE appointment_at END WHERE id=p_case_id RETURNING * INTO newrow;
 SELECT * INTO newrow FROM public.test_cases WHERE id=p_case_id;
 IF (to_jsonb(oldrow)-'workflow_status'-'appointment_at'-'finance_revision') IS DISTINCT FROM (to_jsonb(newrow)-'workflow_status'-'appointment_at'-'finance_revision') OR newrow.workflow_status IS DISTINCT FROM p_next THEN RAISE EXCEPTION 'Protected fields changed; operation rolled back'; END IF;
 RETURN jsonb_build_object('id',newrow.id,'workflow_status',newrow.workflow_status,'appointment_at',newrow.appointment_at);
END $function$;

CREATE FUNCTION public.paw_live_qa_workspace()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT paw_web.is_verified_qa() OR NOT public.paw_test_email_stepup_status() THEN RAISE EXCEPTION 'Verified QA session required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
 'cases',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id DESC),'[]'::jsonb) FROM (SELECT c.id,c.service_date,c.client_name,c.client_phone,c.service_name,c.requested_service,c.workflow_status,c.source,c.pet_type,c.breed,c.pet_age,c.appointment_at,c.preferred_date,c.intake_received_at,c.location,c.provider_id,c.employee_id,c.created_at,EXISTS(SELECT 1 FROM paw_web.inbox w WHERE w.case_id=c.id) AS website_request,CASE WHEN EXISTS(SELECT 1 FROM paw_web.inbox w WHERE w.case_id=c.id) THEN c.reason END AS website_reason FROM public.test_cases c ORDER BY c.id DESC LIMIT 1000)x),
 'providers',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.name),'[]'::jsonb) FROM (SELECT id,name,provider_type,category,phone FROM public.test_providers)x),
 'services',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.name),'[]'::jsonb) FROM (SELECT id,provider_id,name FROM public.test_services)x),
 'pets',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (SELECT id,customer_phone,pet_name,pet_type,breed,verified FROM public.test_pet_registry)x),
 'followups',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.followup_at DESC),'[]'::jsonb) FROM (SELECT id,case_id,followup_at,next_followup_at,status,completed_at FROM public.test_followups)x),
 'alerts',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]'::jsonb) FROM (SELECT case_id,has_photo,created_at FROM paw_web.alerts ORDER BY created_at DESC LIMIT 50)x),
 'sources',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (SELECT coalesce(nullif(source,''),'unknown') AS source,count(*) AS count FROM public.test_cases GROUP BY 1)x),
 'as_of',now());
END $function$;
REVOKE ALL ON FUNCTION public.paw_live_editor(text,text,text,integer,jsonb),public.paw_live_qa_workspace(),public.paw_live_qa_advance(bigint,text,text,timestamp with time zone) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.paw_live_editor(text,text,text,integer,jsonb),public.paw_live_qa_workspace(),public.paw_live_qa_advance(bigint,text,text,timestamp with time zone) TO authenticated;
COMMIT;
