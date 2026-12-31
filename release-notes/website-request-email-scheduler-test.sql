-- TEST only; install disabled. Scheduler uses a scoped random worker credential, not a project API key.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='60s';
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron;
-- The newly installed pg_net transport temporarily holds the scoped token.
REVOKE ALL ON net.http_request_queue,net._http_response FROM PUBLIC,anon,authenticated,service_role;
DO $config$
DECLARE owner_count integer; hawra_count integer;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM paw_webtest.request_email_activation WHERE singleton AND NOT enabled) THEN RAISE EXCEPTION 'expected inactive TEST configuration'; END IF;
 SELECT count(DISTINCT u.id) INTO owner_count FROM public.test_employee_access a JOIN auth.users u ON u.id=a.auth_user_id
 WHERE a.is_active IS TRUE AND a.employee_id IS NOT NULL AND lower(trim(a.email))='bibi@pawapp.net' AND lower(trim(u.email))='bibi@pawapp.net' AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now()) AND lower(trim(a.role))<>'accountant';
 SELECT count(DISTINCT a.employee_id) INTO hawra_count FROM public.test_employee_access a JOIN public.test_employees e ON e.id=a.employee_id WHERE a.is_active AND e.name ~* '(حوراء|حورا|hawra|houra)';
 IF owner_count<>1 OR hawra_count<>1 THEN RAISE EXCEPTION 'TEST recipient configuration ambiguous'; END IF;
 INSERT INTO paw_webtest.request_email_exclusions(employee_id)
 SELECT DISTINCT a.employee_id FROM public.test_employee_access a JOIN public.test_employees e ON e.id=a.employee_id WHERE a.is_active AND e.name ~* '(حوراء|حورا|hawra|houra)' ON CONFLICT DO NOTHING;
 INSERT INTO paw_webtest.request_email_test_target(recipient_id)
 SELECT DISTINCT u.id FROM public.test_employee_access a JOIN auth.users u ON u.id=a.auth_user_id
 WHERE a.is_active IS TRUE AND a.employee_id IS NOT NULL AND lower(trim(a.email))='bibi@pawapp.net' AND lower(trim(u.email))='bibi@pawapp.net' AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now()) AND lower(trim(a.role))<>'accountant' ON CONFLICT DO NOTHING;
 IF (SELECT count(*) FROM paw_webtest.request_email_test_target)<>1 OR NOT EXISTS (SELECT 1 FROM paw_webtest.request_email_test_target t WHERE paw_webtest.email_recipient_eligible(t.recipient_id)) THEN RAISE EXCEPTION 'owner not eligible'; END IF;
 IF NOT EXISTS(SELECT 1 FROM vault.secrets WHERE name='pawapp_notify_test_worker') THEN
  PERFORM vault.create_secret(replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),'pawapp_notify_test_worker','Scoped TEST notification worker only');
 END IF;
 IF (SELECT count(*) FROM vault.secrets WHERE name='pawapp_notify_test_worker')<>1 THEN RAISE EXCEPTION 'worker credential ambiguous'; END IF;
END $config$;
CREATE FUNCTION paw_webtest.request_email_tick() RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $body$
DECLARE token text; rid bigint;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM paw_webtest.request_email_activation WHERE singleton AND enabled) THEN RETURN NULL; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtext('pawapp-test-website-email-tick')) THEN RETURN NULL; END IF;
 PERFORM paw_webtest.discover_request_email();
 IF NOT EXISTS(SELECT 1 FROM paw_webtest.request_email_outbox WHERE (status='pending' AND next_attempt_at<=now()) OR (status='processing' AND lease_until<=now())) THEN RETURN NULL; END IF;
 SELECT decrypted_secret INTO STRICT token FROM vault.decrypted_secrets WHERE name='pawapp_notify_test_worker';
 IF length(token)<>64 THEN RAISE EXCEPTION 'worker credential invalid'; END IF;
 SELECT net.http_post(url:='https://fccvnotgsmxirhztveai.supabase.co/functions/v1/website-test-email-worker',body:='{}'::jsonb,headers:=jsonb_build_object('Content-Type','application/json','x-pawapp-worker',token),timeout_milliseconds:=30000) INTO rid;
 RETURN rid;
END $body$;
REVOKE ALL ON FUNCTION paw_webtest.request_email_tick() FROM PUBLIC,anon,authenticated,service_role;
SELECT cron.schedule('pawapp-test-website-email','* * * * *','SELECT paw_webtest.request_email_tick();');
COMMIT;
