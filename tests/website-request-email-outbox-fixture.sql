CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA paw_webtest;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,banned_until timestamptz);
CREATE TABLE public.test_employee_access(employee_id uuid,auth_user_id uuid,email text,role text,is_active boolean);
CREATE TABLE paw_webtest.inbox(case_id bigint PRIMARY KEY,service text,created timestamptz DEFAULT now());
INSERT INTO auth.users SELECT md5(n::text)::uuid,'staff'||n||'@example.invalid',now(),NULL FROM generate_series(1,6)n;
INSERT INTO public.test_employee_access SELECT md5('employee'||n)::uuid,md5(n::text)::uuid,'staff'||n||'@example.invalid',CASE n WHEN 3 THEN 'accountant' WHEN 4 THEN 'marketing_manager' WHEN 5 THEN 'marketing_manager' ELSE 'operations' END,n<>6 FROM generate_series(1,6)n;
INSERT INTO paw_webtest.inbox VALUES(100,'old',now());
\if :{?candidate}
\ir ../release-notes/website-request-email-outbox-test.sql
INSERT INTO paw_webtest.request_email_exclusions VALUES(md5('employee4')::uuid);
\endif
DO $$ BEGIN IF to_regclass('paw_webtest.request_email_outbox') IS NULL THEN RAISE EXCEPTION 'RED: notification queue missing'; END IF; IF EXISTS(SELECT 1 FROM paw_webtest.request_email_outbox) THEN RAISE EXCEPTION 'old requests queued';END IF;END $$;
INSERT INTO paw_webtest.inbox VALUES(101,'new',now());
INSERT INTO paw_webtest.inbox VALUES(101,'new',now()) ON CONFLICT DO NOTHING;
DO $$ BEGIN IF (SELECT count(*) FROM paw_webtest.request_email_outbox WHERE case_id=101)<>3 OR EXISTS(SELECT 1 FROM paw_webtest.request_email_outbox WHERE recipient_id NOT IN(md5('1')::uuid,md5('2')::uuid,md5('5')::uuid)) THEN RAISE EXCEPTION 'recipient mismatch';END IF;END $$;
BEGIN; INSERT INTO paw_webtest.inbox VALUES(102,'rollback',now());ROLLBACK;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM paw_webtest.request_email_outbox WHERE case_id=102) OR has_table_privilege('authenticated','paw_webtest.request_email_outbox','SELECT') THEN RAISE EXCEPTION 'rollback or access failure';END IF;END $$;
\echo PASS recipient exclusions, deduplication, rollback, private queue
