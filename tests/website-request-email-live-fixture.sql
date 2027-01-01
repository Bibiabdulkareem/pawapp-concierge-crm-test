-- Disposable database; never connected to production.
CREATE SCHEMA auth; CREATE SCHEMA paw_web; CREATE SCHEMA vault;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,banned_until timestamptz);
CREATE TABLE public.test_employees(id uuid PRIMARY KEY,name text);
CREATE TABLE public.test_employee_access(employee_id uuid,auth_user_id uuid,email text,role text,is_active boolean);
CREATE TABLE paw_web.inbox(case_id bigint PRIMARY KEY,service text,created timestamptz DEFAULT now());
CREATE TABLE vault.decrypted_secrets(name text PRIMARY KEY,decrypted_secret text);
INSERT INTO vault.decrypted_secrets VALUES('pawapp_notify_live_worker','fixture-only-live-worker-token-not-real');
INSERT INTO auth.users SELECT md5(n::text)::uuid,'staff'||n||'@example.invalid',now(),NULL FROM generate_series(1,6)n;
INSERT INTO public.test_employees SELECT md5('employee'||n)::uuid,CASE n WHEN 5 THEN 'Hawra' ELSE 'Fixture '||n END FROM generate_series(1,6)n;
INSERT INTO public.test_employee_access SELECT md5('employee'||n)::uuid,md5(n::text)::uuid,'staff'||n||'@example.invalid',CASE n WHEN 5 THEN 'marketing_manager' WHEN 6 THEN 'accountant' WHEN 1 THEN 'admin' ELSE 'operations' END,true FROM generate_series(1,6)n;
INSERT INTO paw_web.inbox VALUES(100,'historical',now()-interval '1 day');
\if :{?live_candidate}
\ir ../release-notes/website-request-email-live-candidate.sql
\endif
DO $$ BEGIN
 IF to_regprocedure('paw_web.discover_request_email()') IS NULL THEN RAISE EXCEPTION 'RED: LIVE candidate missing'; END IF;
 IF (SELECT count(*) FROM paw_web.request_email_exclusions)<>1 OR paw_web.discover_request_email()<>0 THEN RAISE EXCEPTION 'inactive or exclusions'; END IF;
 IF has_function_privilege('authenticated','public.paw_live_request_email_claim(text)','EXECUTE') OR has_function_privilege('anon','public.paw_live_request_email_ready(text)','EXECUTE') OR has_table_privilege('authenticated','paw_web.request_email_outbox','SELECT') THEN RAISE EXCEPTION 'private access exposed'; END IF;
END $$;
UPDATE paw_web.request_email_activation SET enabled=true,starts_at=clock_timestamp();
INSERT INTO paw_web.inbox VALUES(101,'new',clock_timestamp());
DO $$ BEGIN
 IF paw_web.discover_request_email()<>4 THEN RAISE EXCEPTION 'four eligible recipients required'; END IF;
 IF paw_web.discover_request_email()<>0 THEN RAISE EXCEPTION 'duplicate discovery'; END IF;
 IF (SELECT count(*) FROM paw_web.request_email_outbox)<>4 OR EXISTS(SELECT 1 FROM paw_web.request_email_outbox WHERE case_id<>101 OR recipient_id IN(md5('5')::uuid,md5('6')::uuid)) THEN RAISE EXCEPTION 'unexpected recipient or old request'; END IF;
END $$;
UPDATE public.test_employee_access SET is_active=false WHERE auth_user_id=md5('2')::uuid;
DO $test$
DECLARE t text:='fixture-only-live-worker-token-not-real'; j jsonb; seen uuid[]:='{}'; i integer; u uuid;
BEGIN
 BEGIN PERFORM public.paw_live_request_email_claim('wrong'); RAISE EXCEPTION 'invalid credential accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF NOT public.paw_live_request_email_ready(t) THEN RAISE EXCEPTION 'valid worker rejected'; END IF;
 FOR i IN 1..3 LOOP
  j:=public.paw_live_request_email_claim(t); u:=(j->>'recipient_id')::uuid;
  IF j IS NULL OR u=ANY(seen) OR u NOT IN(md5('1')::uuid,md5('3')::uuid,md5('4')::uuid) OR j->>'recipient_email'<>(SELECT email FROM auth.users WHERE id=u) THEN RAISE EXCEPTION 'invalid claim'; END IF;
  seen:=array_append(seen,u);
  IF NOT public.paw_live_request_email_ack(t,101,u,(j->>'lease')::uuid,'accepted') THEN RAISE EXCEPTION 'ack failed'; END IF;
 END LOOP;
 IF public.paw_live_request_email_claim(t) IS NOT NULL THEN RAISE EXCEPTION 'duplicate or inactive claim'; END IF;
 IF (SELECT count(*) FROM paw_web.request_email_outbox WHERE status='sent')<>3 OR (SELECT count(*) FROM paw_web.request_email_outbox WHERE status='cancelled')<>1 THEN RAISE EXCEPTION 'wrong final states'; END IF;
END $test$;
INSERT INTO auth.users VALUES(md5('7')::uuid,'other-marketing@example.invalid',now(),NULL);
INSERT INTO public.test_employees VALUES(md5('employee7')::uuid,'Other marketing');
INSERT INTO public.test_employee_access VALUES(md5('employee7')::uuid,md5('7')::uuid,'other-marketing@example.invalid','marketing_manager',true);
INSERT INTO paw_web.inbox VALUES(102,'new',clock_timestamp());
DO $$ BEGIN
 IF paw_web.discover_request_email()<>4 THEN RAISE EXCEPTION 'expected four eligible accounts after roster change'; END IF;
 IF NOT EXISTS(SELECT 1 FROM paw_web.request_email_outbox WHERE case_id=102 AND recipient_id=md5('7')::uuid) THEN RAISE EXCEPTION 'marketing incorrectly excluded'; END IF;
END $$;
UPDATE paw_web.request_email_activation SET enabled=false;
DO $$ BEGIN IF public.paw_live_request_email_claim('fixture-only-live-worker-token-not-real') IS NOT NULL THEN RAISE EXCEPTION 'disabled worker claimed'; END IF; END $$;
\ir ../release-notes/website-request-email-live-rollback.sql
DO $$ BEGIN IF to_regclass('paw_web.request_email_outbox') IS NOT NULL OR (SELECT count(*) FROM paw_web.inbox)<>3 OR (SELECT count(*) FROM auth.users)<>7 THEN RAISE EXCEPTION 'rollback data regression'; END IF; END $$;
\echo PASS LIVE recipient selection, exclusions, no history, deduplication, dynamic eligibility, disable, and rollback
