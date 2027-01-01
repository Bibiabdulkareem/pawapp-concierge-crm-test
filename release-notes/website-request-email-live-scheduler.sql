-- LIVE candidate only. Install inactive; no existing data or credentials copied.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='60s';
DO $guard$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM paw_web.request_email_activation WHERE singleton AND NOT enabled) OR EXISTS(SELECT 1 FROM paw_web.request_email_outbox) THEN RAISE EXCEPTION 'expected inactive LIVE candidate'; END IF;
 IF (SELECT count(*) FROM auth.users u WHERE paw_web.email_recipient_eligible(u.id))<>4 THEN RAISE EXCEPTION 'expected four eligible accounts'; END IF;
 IF NOT EXISTS(SELECT 1 FROM vault.secrets WHERE name='pawapp_notify_live_worker') THEN
  PERFORM vault.create_secret(replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),'pawapp_notify_live_worker','Scoped LIVE notification worker only');
 END IF;
 IF (SELECT count(*) FROM vault.secrets WHERE name='pawapp_notify_live_worker')<>1 THEN RAISE EXCEPTION 'worker credential ambiguous'; END IF;
END $guard$;
CREATE EXTENSION IF NOT EXISTS http WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE OR REPLACE FUNCTION paw_web.request_email_tick() RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $body$
DECLARE token text; http_status integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM paw_web.request_email_activation WHERE singleton AND enabled) THEN RETURN NULL; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtext('pawapp-live-website-email-tick')) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM paw_web.request_email_outbox WHERE (status='pending' AND next_attempt_at<=now()) OR (status='processing' AND lease_until<=now())) THEN RETURN NULL; END IF;
 SELECT decrypted_secret INTO STRICT token FROM vault.decrypted_secrets WHERE name='pawapp_notify_live_worker';
 IF length(token)<>64 THEN RAISE EXCEPTION 'worker credential invalid'; END IF;
 PERFORM extensions.http_reset_curlopt();
 PERFORM extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS','35000');
 PERFORM extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS','5000');
 BEGIN
 SELECT r.status INTO http_status FROM extensions.http(ROW('POST','https://faireklbtnbcvvgiyyxd.supabase.co/functions/v1/website-live-email-worker',ARRAY[extensions.http_header('x-pawapp-worker',token)],'application/json','{}')::extensions.http_request) r;
 EXCEPTION WHEN OTHERS THEN
  PERFORM extensions.http_reset_curlopt();
  RAISE EXCEPTION 'notification worker transport unavailable';
 END;
 PERFORM extensions.http_reset_curlopt();
 IF http_status IS DISTINCT FROM 200 THEN RAISE EXCEPTION 'notification worker non-success status: %',http_status; END IF;
 RETURN http_status::bigint;
END $body$;
REVOKE ALL ON FUNCTION paw_web.request_email_tick() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION paw_web.request_email_health() RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $body$
DECLARE token text; http_status integer; body text;
BEGIN
 SELECT decrypted_secret INTO STRICT token FROM vault.decrypted_secrets WHERE name='pawapp_notify_live_worker';
 IF length(token)<>64 THEN RETURN false; END IF;
 PERFORM extensions.http_reset_curlopt();
 PERFORM extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS','25000');
 PERFORM extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS','5000');
 BEGIN
 SELECT r.status,r.content INTO http_status,body FROM extensions.http(ROW('POST','https://faireklbtnbcvvgiyyxd.supabase.co/functions/v1/website-live-email-worker',ARRAY[extensions.http_header('x-pawapp-worker',token),extensions.http_header('x-pawapp-mode','health')],'application/json','{}')::extensions.http_request) r;
 EXCEPTION WHEN OTHERS THEN
  PERFORM extensions.http_reset_curlopt(); RETURN false;
 END;
 PERFORM extensions.http_reset_curlopt();
 RETURN coalesce(http_status=200 AND body::jsonb->>'status'='ready' AND body::jsonb->>'environment'='LIVE',false);
EXCEPTION WHEN OTHERS THEN RETURN false;
END $body$;
REVOKE ALL ON FUNCTION paw_web.request_email_health() FROM PUBLIC,anon,authenticated,service_role;
SELECT cron.schedule('pawapp-live-website-email-discovery','* * * * *','SELECT paw_web.discover_request_email();');
SELECT cron.schedule('pawapp-live-website-email','* * * * *','SELECT paw_web.request_email_tick();');
COMMIT;
