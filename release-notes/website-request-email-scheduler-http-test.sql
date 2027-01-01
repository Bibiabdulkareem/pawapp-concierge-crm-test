-- TEST-only replacement of newly introduced pg_net scheduler; never queues credentials.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='60s';
DO $guard$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM paw_webtest.request_email_activation WHERE singleton AND NOT enabled) OR EXISTS(SELECT 1 FROM paw_webtest.request_email_outbox) THEN RAISE EXCEPTION 'expected empty inactive TEST'; END IF;
 IF EXISTS(SELECT 1 FROM net.http_request_queue) OR EXISTS(SELECT 1 FROM net._http_response) OR EXISTS(SELECT 1 FROM cron.job WHERE jobname<>'pawapp-test-website-email' AND command ILIKE '%net.%') THEN RAISE EXCEPTION 'pg_net has other use'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('net','pg_catalog','information_schema') AND p.prokind IN ('f','p') AND p.oid<>'paw_webtest.request_email_tick()'::regprocedure AND NOT (n.nspname='extensions' AND p.proname='grant_pg_net_access') AND p.prosrc ILIKE '%net.http_%') THEN RAISE EXCEPTION 'pg_net dependency found'; END IF;
END $guard$;
CREATE EXTENSION http WITH SCHEMA extensions;
CREATE OR REPLACE FUNCTION paw_webtest.request_email_tick() RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $body$
DECLARE token text; http_status integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM paw_webtest.request_email_activation WHERE singleton AND enabled) THEN RETURN NULL; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtext('pawapp-test-website-email-tick')) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM paw_webtest.request_email_outbox WHERE (status='pending' AND next_attempt_at<=now()) OR (status='processing' AND lease_until<=now())) THEN RETURN NULL; END IF;
 SELECT decrypted_secret INTO STRICT token FROM vault.decrypted_secrets WHERE name='pawapp_notify_test_worker';
 IF length(token)<>64 THEN RAISE EXCEPTION 'worker credential invalid'; END IF;
 PERFORM extensions.http_reset_curlopt();
 PERFORM extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS','35000');
 PERFORM extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS','5000');
 BEGIN
 SELECT r.status INTO http_status FROM extensions.http(ROW('POST','https://fccvnotgsmxirhztveai.supabase.co/functions/v1/website-test-email-worker',ARRAY[extensions.http_header('x-pawapp-worker',token)],'application/json','{}')::extensions.http_request) r;
 EXCEPTION WHEN OTHERS THEN
  PERFORM extensions.http_reset_curlopt();
  RAISE EXCEPTION 'notification worker transport unavailable';
 END;
 PERFORM extensions.http_reset_curlopt();
 IF http_status IS DISTINCT FROM 200 THEN RAISE EXCEPTION 'notification worker non-success status: %',http_status; END IF;
 RETURN http_status::bigint;
END $body$;
REVOKE ALL ON FUNCTION paw_webtest.request_email_tick() FROM PUBLIC,anon,authenticated,service_role;
-- Discovery commits independently before the worker can claim a row.
SELECT cron.schedule('pawapp-test-website-email-discovery','* * * * *','SELECT paw_webtest.discover_request_email();');
SELECT cron.schedule('pawapp-test-website-email','* * * * *','SELECT paw_webtest.request_email_tick();');
DROP EXTENSION pg_net RESTRICT;
COMMIT;
