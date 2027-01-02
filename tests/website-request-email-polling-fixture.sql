-- New isolated fixture; existing roles are cluster-wide, no hosted connection.
CREATE SCHEMA auth; CREATE SCHEMA paw_webtest; CREATE SCHEMA vault;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,banned_until timestamptz);
CREATE TABLE public.test_employee_access(employee_id uuid,auth_user_id uuid,email text,role text,is_active boolean);
CREATE TABLE public.test_cases(id bigint PRIMARY KEY,client_name text,requested_service text,service_name text,client_phone text,notes text);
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
\if :{?details}
\ir ../release-notes/website-request-email-details-test.sql
\endif
INSERT INTO public.test_cases VALUES(102,'[WEB TEST] QA Client','Grooming','Grooming','00000000','private fixture notes');
DO $details$
DECLARE t text:='fixture-only-worker-token-not-a-real-secret'; j jsonb; result jsonb; uid uuid:=md5('owner')::uuid; lid uuid;
BEGIN
 IF to_regprocedure('public.paw_test_request_email_details(text,bigint,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'RED: details function missing'; END IF;
 IF has_function_privilege('anon','public.paw_test_request_email_details(text,bigint,uuid,uuid)','EXECUTE') OR has_function_privilege('authenticated','public.paw_test_request_email_details(text,bigint,uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'details exposed'; END IF;
 j:=public.paw_test_request_email_claim(t); lid:=(j->>'lease')::uuid;
 IF lid IS NULL THEN RAISE EXCEPTION 'fixture claim failed'; END IF;
 result:=public.paw_test_request_email_details(t,102,uid,lid);
 IF result IS DISTINCT FROM jsonb_build_object('client_name','[WEB TEST] QA Client','service','Grooming') THEN RAISE EXCEPTION 'incorrect detail payload'; END IF;
 IF public.paw_test_request_email_details(t,102,uid,gen_random_uuid()) IS NOT NULL OR public.paw_test_request_email_details(t,100,uid,lid) IS NOT NULL OR public.paw_test_request_email_details(t,102,md5('other')::uuid,lid) IS NOT NULL THEN RAISE EXCEPTION 'invalid lease/case/recipient exposed'; END IF;
 BEGIN PERFORM public.paw_test_request_email_details('wrong',102,uid,lid); RAISE EXCEPTION 'invalid token accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.test_employee_access SET is_active=false WHERE auth_user_id=uid;
 IF public.paw_test_request_email_details(t,102,uid,lid) IS NOT NULL THEN RAISE EXCEPTION 'inactive recipient exposed'; END IF;
 UPDATE public.test_employee_access SET is_active=true WHERE auth_user_id=uid;
 UPDATE paw_webtest.request_email_outbox SET lease_until=now()-interval '1 second' WHERE case_id=102;
 IF public.paw_test_request_email_details(t,102,uid,lid) IS NOT NULL THEN RAISE EXCEPTION 'expired lease exposed'; END IF;
END $details$;
DROP FUNCTION public.paw_test_request_email_details(text,bigint,uuid,uuid);
UPDATE public.test_employee_access SET is_active=false WHERE auth_user_id=md5('owner')::uuid;
DO $$ BEGIN IF public.paw_test_request_email_claim('fixture-only-worker-token-not-a-real-secret') IS NOT NULL THEN RAISE EXCEPTION 'inactive owner claimed'; END IF; END $$;
\ir ../release-notes/website-request-email-hosted-rollback.sql
DO $$ BEGIN
 IF to_regclass('paw_webtest.request_email_outbox') IS NOT NULL OR to_regprocedure('public.paw_test_request_email_claim(text)') IS NOT NULL OR (SELECT count(*) FROM paw_webtest.inbox)<>3 OR (SELECT count(*) FROM auth.users)<>2 THEN RAISE EXCEPTION 'rollback did not restore baseline'; END IF;
END $$;
\echo PASS nonblocking polling, activation cutoff, owner isolation, deduplication, private access and rollback preserves existing data
