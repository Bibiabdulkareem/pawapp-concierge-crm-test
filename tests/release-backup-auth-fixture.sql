\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only';END IF;END $$;
-- Only synthetic records in ephemeral PostgreSQL. Actual LIVE routines, no production payload.
ALTER TABLE public.test_followups ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();
CREATE TABLE IF NOT EXISTS public.test_activity_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.test_transport_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.test_installment_schedule(id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.test_whatsapp_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.test_data_backups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),label text,payload jsonb,counts jsonb);
ALTER TABLE public.test_data_backups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.test_data_backups FROM PUBLIC,anon;
GRANT ALL ON public.test_data_backups TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.create_test_data_backup(p_label text DEFAULT 'manual backup'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid;
  v_payload jsonb;
  v_counts jsonb;
begin
  v_payload := jsonb_build_object(
    'test_cases', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.test_cases t), '[]'::jsonb),
    'test_providers', coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from public.test_providers t), '[]'::jsonb),
    'test_services', coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from public.test_services t), '[]'::jsonb),
    'test_employees', coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from public.test_employees t), '[]'::jsonb),
    'test_followups', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.test_followups t), '[]'::jsonb),
    'test_client_payments', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.test_client_payments t), '[]'::jsonb),
    'test_settlements', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.test_settlements t), '[]'::jsonb),
    'test_case_attachments', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.test_case_attachments t), '[]'::jsonb),
    'test_activity_log', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.test_activity_log t), '[]'::jsonb)
  );

  v_counts := jsonb_build_object(
    'cases', (select count(*) from public.test_cases),
    'providers', (select count(*) from public.test_providers),
    'services', (select count(*) from public.test_services),
    'employees', (select count(*) from public.test_employees),
    'followups', (select count(*) from public.test_followups),
    'client_payments', (select count(*) from public.test_client_payments),
    'settlements', (select count(*) from public.test_settlements),
    'attachments', (select count(*) from public.test_case_attachments)
  );

  insert into public.test_data_backups(label,payload,counts)
  values (coalesce(nullif(trim(p_label),''),'manual backup'), v_payload, v_counts)
  returning id into v_id;

  return v_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.create_test_extended_backup(p_label text DEFAULT 'TEST extended backup'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ declare v_id uuid; v_payload jsonb; begin v_payload := jsonb_build_object('test_cases',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_cases t),'test_services',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_services t),'test_providers',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_providers t),'test_employees',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_employees t),'test_client_payments',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_client_payments t),'test_settlements',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_settlements t),'test_followups',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_followups t),'test_case_attachments',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_case_attachments t),'test_activity_log',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_activity_log t),'test_finance_events',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_finance_events t),'test_transport_jobs',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_transport_jobs t),'test_installment_schedule',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_installment_schedule t),'test_whatsapp_events',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_whatsapp_events t)); insert into public.test_data_backups(label,payload,counts) values(p_label,v_payload,jsonb_build_object('tables',jsonb_object_length(v_payload))) returning id into v_id; return v_id; end $function$;
CREATE OR REPLACE FUNCTION public.jsonb_object_length(p_value jsonb)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE STRICT
AS $function$ select count(*)::integer from jsonb_object_keys(p_value) $function$;
CREATE OR REPLACE FUNCTION public.test_finance_backup()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE bid uuid; payload jsonb;
BEGIN
 IF public.test_finance_role(false)<>'admin' THEN RAISE EXCEPTION 'Admin only' USING ERRCODE='42501';END IF;
 bid:=public.create_test_data_backup('TEST finance v3 manual backup');
 UPDATE public.test_data_backups SET payload=public.test_data_backups.payload||jsonb_build_object('test_finance_events',coalesce((SELECT jsonb_agg(to_jsonb(e)) FROM public.test_finance_events e),'[]'::jsonb)) WHERE id=bid;
 SELECT b.payload INTO payload FROM public.test_data_backups b WHERE b.id=bid;
 RETURN jsonb_build_object('version',3,'backup_type','pawapp_concierge_test','created_at',now(),'backup_id',bid,'data',payload);
END $function$;
REVOKE ALL ON FUNCTION public.create_test_data_backup(text),public.create_test_extended_backup(text),public.test_finance_backup() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_test_data_backup(text),public.create_test_extended_backup(text),public.test_finance_backup() TO authenticated,service_role;
INSERT INTO public.test_employee_access(email,role,auth_user_id) VALUES('backup-admin@fixture.invalid','admin','00000000-0000-4000-8000-000000000031');
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('00000000-0000-4000-8000-000000000031','backup-admin@fixture.invalid',now());
INSERT INTO auth.sessions(id,user_id) VALUES('10000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000031');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES('10000000-0000-4000-8000-000000000031','password');
INSERT INTO paw_security.admin_auth_policy(user_id,method,enabled_at) VALUES('00000000-0000-4000-8000-000000000031','email',now()-interval '1 minute');
INSERT INTO paw_security.email_stepup(user_id,password_session,email,verified_at,otp_session) VALUES('00000000-0000-4000-8000-000000000031','10000000-0000-4000-8000-000000000031','backup-admin@fixture.invalid',now(),'20000000-0000-4000-8000-000000000031');
