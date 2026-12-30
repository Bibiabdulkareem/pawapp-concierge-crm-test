-- New isolated fixture; existing roles are cluster-wide, no hosted connection.
CREATE SCHEMA auth; CREATE SCHEMA paw_webtest; CREATE SCHEMA vault;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,banned_until timestamptz);
CREATE TABLE public.test_employee_access(employee_id uuid,auth_user_id uuid,email text,role text,is_active boolean);
CREATE TABLE paw_webtest.inbox(case_id bigint PRIMARY KEY,service text,created timestamptz DEFAULT now());
CREATE TABLE vault.decrypted_secrets(name text PRIMARY KEY,decrypted_secret text);
INSERT INTO vault.decrypted_secrets VALUES('pawapp_notify_test_worker','fixture-only-worker-token-not-a-real-secret');
INSERT INTO auth.users VALUES(md5('owner')::uuid,'owner@example.invalid',now(),NULL),(md5('other')::uuid,'other@example.invalid',now(),NULL);
INSERT INTO public.test_employee_access SELECT id,id,email,'operations',true FROM auth.users;
INSERT INTO paw_webtest.inbox VALUES(100,'historical',now()-interval '1 day');
\if :{?polling}
\ir ../release-notes/website-request-email-hosted-test.sql
\endif
DO $$ BEGIN IF to_regprocedure('paw_webtest.discover_request_email()') IS NULL THEN RAISE EXCEPTION 'RED: nonblocking discovery missing'; END IF; END $$;
INSERT INTO paw_webtest.request_email_test_target VALUES(md5('owner')::uuid);
INSERT INTO paw_webtest.inbox VALUES(101,'before activation',now()-interval '1 minute');
DO $$ BEGIN IF paw_webtest.discover_request_email()<>0 THEN RAISE EXCEPTION 'disabled discovery'; END IF; END $$;
UPDATE paw_webtest.request_email_activation SET enabled=true,starts_at=clock_timestamp();
INSERT INTO paw_webtest.inbox VALUES(102,'new',clock_timestamp());
DO $$ BEGIN
 IF paw_webtest.discover_request_email()<>1 THEN RAISE EXCEPTION 'new request not discovered'; END IF;
 IF paw_webtest.discover_request_email()<>0 THEN RAISE EXCEPTION 'duplicate discovery'; END IF;
 IF (SELECT count(*) FROM paw_webtest.request_email_outbox)<>1 OR NOT EXISTS(SELECT 1 FROM paw_webtest.request_email_outbox WHERE case_id=102 AND recipient_id=md5('owner')::uuid) THEN RAISE EXCEPTION 'historical or other recipient'; END IF;
 IF EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='paw_webtest.inbox'::regclass AND NOT tgisinternal) THEN RAISE EXCEPTION 'intake trigger added'; END IF;
 IF has_function_privilege('authenticated','paw_webtest.discover_request_email()','EXECUTE') OR has_table_privilege('authenticated','paw_webtest.request_email_discovered','SELECT') THEN RAISE EXCEPTION 'private discovery exposed'; END IF;
END $$;
UPDATE public.test_employee_access SET is_active=false WHERE auth_user_id=md5('owner')::uuid;
DO $$ BEGIN IF public.paw_test_request_email_claim('fixture-only-worker-token-not-a-real-secret') IS NOT NULL THEN RAISE EXCEPTION 'inactive owner claimed'; END IF; END $$;
\ir ../release-notes/website-request-email-hosted-rollback.sql
DO $$ BEGIN
 IF to_regclass('paw_webtest.request_email_outbox') IS NOT NULL OR to_regprocedure('public.paw_test_request_email_claim(text)') IS NOT NULL OR (SELECT count(*) FROM paw_webtest.inbox)<>3 OR (SELECT count(*) FROM auth.users)<>2 THEN RAISE EXCEPTION 'rollback did not restore baseline'; END IF;
END $$;
\echo PASS nonblocking polling, activation cutoff, owner isolation, deduplication, private access and rollback preserves existing data
