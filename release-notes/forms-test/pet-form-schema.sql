-- Additive TEST-only synthetic Pet Information intake. Do not promote to LIVE.
create schema paw_forms_test_private;
revoke all on schema paw_forms_test_private from public,anon,authenticated;
grant usage on schema paw_forms_test_private to service_role;
create table paw_forms_test_private.pet_receipts(
 request_id uuid primary key,
 fingerprint text not null,
 case_id bigint not null,
 created_at timestamptz not null default now()
);
alter table paw_forms_test_private.pet_receipts enable row level security;
revoke all on table paw_forms_test_private.pet_receipts from public,anon,authenticated;
grant select,insert on table paw_forms_test_private.pet_receipts to service_role;
create or replace function public.paw_test_pet_form_submit(p jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare rid uuid; prior paw_forms_test_private.pet_receipts%rowtype; fp text; cid bigint; d date; n text; phone text; details text; current_day date;
begin
 if jsonb_typeof(p)<>'object' or octet_length(p::text)>18000 or (p->'test_consent') is distinct from 'true'::jsonb then raise exception 'Invalid TEST payload' using errcode='22023'; end if;
 rid:=(p->>'request_id')::uuid;
 if rid is null then raise exception 'Missing request id' using errcode='22023';end if;
 n:=btrim(coalesce(p->>'owner_name',''));phone:=coalesce(p->>'phone','');
 if length(n) not between 1 and 120 or phone !~ '^000000[0-9]{2}$' or coalesce(p->>'civil_id','')<>'000000000000' then raise exception 'Use synthetic TEST identity' using errcode='22023'; end if;
 if length(btrim(coalesce(p->>'pet_name',''))) not between 1 and 100 or length(btrim(coalesce(p->>'area',''))) not between 1 and 80 or length(btrim(coalesce(p->>'address',''))) not between 12 and 650 or coalesce(p->>'visit_time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p->>'request_language','') not in ('ar','en') then raise exception 'Missing required fields' using errcode='22023';end if;
 if coalesce(p->>'visit_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid date' using errcode='22023';end if;
 d:=(p->>'visit_date')::date;current_day:=(now() at time zone 'Asia/Kuwait')::date;
 if d<current_day or d>current_day+365 then raise exception 'Invalid date' using errcode='22023';end if;
 if coalesce(p->>'microchipped','') not in ('yes','no','unknown') or coalesce(p->>'has_pet_id','') not in ('yes','no','unknown') or coalesce(p->>'annual_vaccination','') not in ('yes','no','unknown') or coalesce(p->>'rabies_vaccination','') not in ('yes','no','unknown') then raise exception 'Missing pet answers' using errcode='22023';end if;
 if jsonb_typeof(p->'requested_services') is distinct from 'array' or jsonb_array_length(p->'requested_services')>5 then raise exception 'Invalid services' using errcode='22023';end if;
 fp:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(5874120261222::bigint);
 select * into prior from paw_forms_test_private.pet_receipts where request_id=rid;
 if found then
  if prior.fingerprint<>fp then raise exception 'Request already used with different fields' using errcode='23505';end if;
  if not exists(select 1 from public.test_cases where id=prior.case_id) then raise exception 'Original test request removed' using errcode='22023';end if;
  return jsonb_build_object('ok',true,'case_id',prior.case_id,'duplicate',true);
 end if;
 if (select count(*) from paw_forms_test_private.pet_receipts where created_at>now()-interval '1 hour')>=20 then raise exception 'TEST submission limit' using errcode='54000';end if;
 details:=left(concat_ws(E'\n','[TEST Pet Information — fictional data]', 'Pet name: '||btrim(p->>'pet_name'),'Area: '||btrim(p->>'area'),'Preferred time: '||(p->>'visit_time'),'Annual vaccination: '||(p->>'annual_vaccination'),'Rabies: '||(p->>'rabies_vaccination'),'Vaccination date: '||coalesce(p->>'vaccination_date',''),'Requested services: '||(p->'requested_services')::text,coalesce(p->>'notes','')),1200);
 insert into public.test_cases(client_name,client_phone,service_date,preferred_date,service_name,requested_service,location,pet_type,breed,pet_age,has_pet_id,microchipped,vaccinated,source,workflow_status,client_paid,client_payment_plan,total_amount,pawapp_amount,provider_amount,fee_type,fee_value,request_language,notes,reason,intake_received_at)
 values('[TEST] '||n,phone,d,d,'استكمال بيانات حيوان أليف','استكمال بيانات حيوان أليف',left(p->>'address',650),'dog',nullif(left(coalesce(p->>'breed',''),100),''),nullif(left(coalesce(p->>'pet_age',''),80),''),case p->>'has_pet_id' when 'yes' then true when 'no' then false else null end,case p->>'microchipped' when 'yes' then true when 'no' then false else null end,case p->>'annual_vaccination' when 'yes' then true when 'no' then false else null end,'pet_information_form','new_request',false,'later',0,0,0,'percent',0,p->>'request_language',details,'TEST Pet Information',now()) returning id into cid;
 insert into paw_forms_test_private.pet_receipts(request_id,fingerprint,case_id) values(rid,fp,cid);
 return jsonb_build_object('ok',true,'case_id',cid,'duplicate',false);
end;$$;
revoke all on function public.paw_test_pet_form_submit(jsonb) from public,anon,authenticated;
grant execute on function public.paw_test_pet_form_submit(jsonb) to service_role;
