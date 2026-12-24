-- Scoped backup authorization candidate. Recovery and exact LIVE approval required.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $release$
BEGIN
 IF current_setting('pawapp.release_stage',true) IS DISTINCT FROM 'backup-auth-v1' THEN RAISE EXCEPTION 'Explicit backup authorization release stage required';END IF;
 IF md5(pg_get_functiondef('public.create_test_data_backup(text)'::regprocedure)) IS DISTINCT FROM 'd7d2e4eabb6bd4c995f69e6c95640578'
 OR md5(pg_get_functiondef('public.create_test_extended_backup(text)'::regprocedure)) IS DISTINCT FROM '5168fee4d48d3971ff794bf6fe5be071'
 OR md5(pg_get_functiondef('public.test_finance_backup()'::regprocedure)) IS DISTINCT FROM '348495bf8d46d57e5dc5623ce1314743'
 OR md5(pg_get_functiondef('public.is_test_admin()'::regprocedure)) IS DISTINCT FROM '02797e7a8e2b6bb747f77aae83034772' THEN RAISE EXCEPTION 'Backup authorization baseline differs';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.test_data_backups'::regclass AND relrowsecurity) OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='test_data_backups') THEN RAISE EXCEPTION 'Backup table access baseline differs';END IF;
END $release$;
CREATE TEMP TABLE backup_acl_baseline ON COMMIT DROP AS SELECT oid,proowner,proacl FROM pg_proc WHERE oid IN ('public.create_test_data_backup(text)'::regprocedure,'public.create_test_extended_backup(text)'::regprocedure);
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
 IF NOT COALESCE(current_setting('role',true)='service_role' OR (current_setting('role',true)='none' AND session_user='postgres') OR (current_setting('role',true)='authenticated' AND public.is_test_admin() IS TRUE),false) THEN RAISE EXCEPTION 'Verified administrator or authorized service required' USING ERRCODE='42501'; END IF;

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
AS $function$ declare v_id uuid; v_payload jsonb; begin
 IF NOT COALESCE(current_setting('role',true)='service_role' OR (current_setting('role',true)='none' AND session_user='postgres') OR (current_setting('role',true)='authenticated' AND public.is_test_admin() IS TRUE),false) THEN RAISE EXCEPTION 'Verified administrator or authorized service required' USING ERRCODE='42501'; END IF;
 v_payload := jsonb_build_object('test_cases',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_cases t),'test_services',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_services t),'test_providers',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_providers t),'test_employees',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_employees t),'test_client_payments',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_client_payments t),'test_settlements',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_settlements t),'test_followups',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_followups t),'test_case_attachments',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_case_attachments t),'test_activity_log',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_activity_log t),'test_finance_events',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_finance_events t),'test_transport_jobs',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_transport_jobs t),'test_installment_schedule',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_installment_schedule t),'test_whatsapp_events',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.test_whatsapp_events t)); insert into public.test_data_backups(label,payload,counts) values(p_label,v_payload,jsonb_build_object('tables',jsonb_object_length(v_payload))) returning id into v_id; return v_id; end $function$;
DO $release$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_temp.backup_acl_baseline b LEFT JOIN pg_proc p ON p.oid=b.oid WHERE p.oid IS NULL OR p.proowner IS DISTINCT FROM b.proowner OR p.proacl IS DISTINCT FROM b.proacl) THEN RAISE EXCEPTION 'Backup ACL or owner changed';END IF;
 IF md5(pg_get_functiondef('public.test_finance_backup()'::regprocedure)) IS DISTINCT FROM '348495bf8d46d57e5dc5623ce1314743' THEN RAISE EXCEPTION 'Existing finance backup interface changed';END IF;
END $release$;
COMMIT;
