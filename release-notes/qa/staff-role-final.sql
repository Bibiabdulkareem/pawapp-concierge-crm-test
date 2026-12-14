-- Actual candidate RPCs, synthetic GoTrue session records; never run on LIVE.
-- Test the backend state machine; no real email, passwords, network or external accounts.
ALTER TABLE auth.mfa_amr_claims ADD COLUMN created_at timestamptz NOT NULL DEFAULT clock_timestamp();
GRANT SELECT ON public.test_cases TO authenticated;
CREATE POLICY fixture_baseline_read ON public.test_cases FOR SELECT TO authenticated USING (true);
DO $qa$
BEGIN
 IF has_function_privilege('anon','public.paw_test_email_stepup_start()','EXECUTE')
 OR has_function_privilege('anon','public.paw_test_email_stepup_finish(uuid)','EXECUTE')
 OR has_function_privilege('anon','public.test_finance_role(boolean)','EXECUTE') THEN
  RAISE EXCEPTION 'Anonymous privileged RPC access';
 END IF;
END;
$qa$;
INSERT INTO auth.sessions(id,user_id,created_at,not_after,aal) VALUES ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',clock_timestamp(),now()+interval '1 hour','aal1');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('20000000-0000-4000-8000-000000000001','password');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","session_id":"20000000-0000-4000-8000-000000000001","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF public.test_my_auth_method() IS DISTINCT FROM 'email' OR public.is_test_admin() OR public.paw_test_email_stepup_status() OR public.can_test_manage_marketing() THEN
  RAISE EXCEPTION 'admin: unverified session was allowed';
 END IF;
 IF (SELECT count(*) FROM public.test_cases)<>0 THEN RAISE EXCEPTION 'admin: unverified case read'; END IF;
 BEGIN PERFORM public.test_finance_role(false); RAISE EXCEPTION 'admin: unverified finance RPC allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$qa$;
SELECT public.paw_test_email_stepup_start() AS challenge \gset
SELECT set_config('pawapp.qa_challenge',:'challenge',false);
DO $qa$ BEGIN
 IF public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'admin: password session reused as OTP proof'; END IF;
END; $qa$;
RESET ROLE;
INSERT INTO auth.sessions(id,user_id,created_at,not_after,aal) VALUES ('90000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',clock_timestamp(),now()+interval '1 hour','aal1');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('90000000-0000-4000-8000-000000000001','otp');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","session_id":"90000000-0000-4000-8000-000000000001","aal":"aal1"}',false);
DO $qa$ BEGIN
 IF NOT public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'admin: valid separate OTP proof rejected'; END IF;
 IF public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'admin: OTP replay accepted'; END IF;
END; $qa$;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","session_id":"20000000-0000-4000-8000-000000000001","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF NOT public.paw_test_email_stepup_status() OR public.is_test_admin() IS DISTINCT FROM true OR public.can_test_manage_marketing() IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'admin: verified session role mismatch';
 END IF;
 IF (SELECT count(*) FROM public.test_cases)<>1 THEN RAISE EXCEPTION 'admin: case visibility mismatch'; END IF;
 IF public.test_finance_role(false) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'admin: finance read role mismatch'; END IF;
 IF public.test_finance_role(true) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'admin: finance write role mismatch'; END IF;
END;
$qa$;
RESET ROLE;
UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE id='20000000-0000-4000-8000-000000000001';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","session_id":"20000000-0000-4000-8000-000000000001","aal":"aal1"}',false);
DO $qa$ BEGIN
 IF public.paw_test_email_stepup_status() OR public.is_test_admin() OR public.can_test_manage_marketing() OR (SELECT count(*) FROM public.test_cases)<>0 THEN
   RAISE EXCEPTION 'admin: expired session accepted'; END IF;
END; $qa$;
RESET ROLE;
SELECT 'admin: password-only denied, separate OTP accepted, replay denied, role checked, expiry enforced: PASS' AS result;
INSERT INTO auth.users(id,email,phone,email_confirmed_at,confirmed_at) VALUES ('10000000-0000-4000-8000-000000000002','qa-role-2@example.invalid','',now(),now());
INSERT INTO public.test_employee_access(auth_user_id,email,role,is_active) VALUES ('10000000-0000-4000-8000-000000000002','qa-role-2@example.invalid','operations',true);
INSERT INTO auth.sessions(id,user_id,created_at,not_after,aal) VALUES ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002',clock_timestamp(),now()+interval '1 hour','aal1');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('20000000-0000-4000-8000-000000000002','password');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","session_id":"20000000-0000-4000-8000-000000000002","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF public.test_my_auth_method() IS DISTINCT FROM 'email' OR public.is_test_admin() OR public.paw_test_email_stepup_status() OR public.can_test_manage_marketing() THEN
  RAISE EXCEPTION 'operations: unverified session was allowed';
 END IF;
 IF (SELECT count(*) FROM public.test_cases)<>0 THEN RAISE EXCEPTION 'operations: unverified case read'; END IF;
 BEGIN PERFORM public.test_finance_role(false); RAISE EXCEPTION 'operations: unverified finance RPC allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$qa$;
SELECT public.paw_test_email_stepup_start() AS challenge \gset
SELECT set_config('pawapp.qa_challenge',:'challenge',false);
DO $qa$ BEGIN
 IF public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'operations: password session reused as OTP proof'; END IF;
END; $qa$;
RESET ROLE;
INSERT INTO auth.sessions(id,user_id,created_at,not_after,aal) VALUES ('90000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002',clock_timestamp(),now()+interval '1 hour','aal1');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('90000000-0000-4000-8000-000000000002','otp');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","session_id":"90000000-0000-4000-8000-000000000002","aal":"aal1"}',false);
DO $qa$ BEGIN
 IF NOT public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'operations: valid separate OTP proof rejected'; END IF;
 IF public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'operations: OTP replay accepted'; END IF;
END; $qa$;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","session_id":"20000000-0000-4000-8000-000000000002","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF NOT public.paw_test_email_stepup_status() OR public.is_test_admin() IS DISTINCT FROM false OR public.can_test_manage_marketing() IS DISTINCT FROM false THEN
  RAISE EXCEPTION 'operations: verified session role mismatch';
 END IF;
 IF (SELECT count(*) FROM public.test_cases)<>1 THEN RAISE EXCEPTION 'operations: case visibility mismatch'; END IF;
 IF public.test_finance_role(false) IS DISTINCT FROM 'operations' THEN RAISE EXCEPTION 'operations: finance read role mismatch'; END IF;
 IF public.test_finance_role(true) IS DISTINCT FROM 'operations' THEN RAISE EXCEPTION 'operations: finance write role mismatch'; END IF;
END;
$qa$;
RESET ROLE;
UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE id='20000000-0000-4000-8000-000000000002';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","session_id":"20000000-0000-4000-8000-000000000002","aal":"aal1"}',false);
DO $qa$ BEGIN
 IF public.paw_test_email_stepup_status() OR public.is_test_admin() OR public.can_test_manage_marketing() OR (SELECT count(*) FROM public.test_cases)<>0 THEN
   RAISE EXCEPTION 'operations: expired session accepted'; END IF;
END; $qa$;
RESET ROLE;
SELECT 'operations: password-only denied, separate OTP accepted, replay denied, role checked, expiry enforced: PASS' AS result;
INSERT INTO auth.users(id,email,phone,email_confirmed_at,confirmed_at) VALUES ('10000000-0000-4000-8000-000000000003','qa-role-3@example.invalid','',now(),now());
INSERT INTO public.test_employee_access(auth_user_id,email,role,is_active) VALUES ('10000000-0000-4000-8000-000000000003','qa-role-3@example.invalid','accountant',true);
INSERT INTO auth.sessions(id,user_id,created_at,not_after,aal) VALUES ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003',clock_timestamp(),now()+interval '1 hour','aal1');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('20000000-0000-4000-8000-000000000003','password');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","session_id":"20000000-0000-4000-8000-000000000003","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF public.test_my_auth_method() IS DISTINCT FROM 'email' OR public.is_test_admin() OR public.paw_test_email_stepup_status() OR public.can_test_manage_marketing() THEN
  RAISE EXCEPTION 'accountant: unverified session was allowed';
 END IF;
 IF (SELECT count(*) FROM public.test_cases)<>0 THEN RAISE EXCEPTION 'accountant: unverified case read'; END IF;
 BEGIN PERFORM public.test_finance_role(false); RAISE EXCEPTION 'accountant: unverified finance RPC allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$qa$;
SELECT public.paw_test_email_stepup_start() AS challenge \gset
SELECT set_config('pawapp.qa_challenge',:'challenge',false);
DO $qa$ BEGIN
 IF public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'accountant: password session reused as OTP proof'; END IF;
END; $qa$;
RESET ROLE;
INSERT INTO auth.sessions(id,user_id,created_at,not_after,aal) VALUES ('90000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003',clock_timestamp(),now()+interval '1 hour','aal1');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('90000000-0000-4000-8000-000000000003','otp');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","session_id":"90000000-0000-4000-8000-000000000003","aal":"aal1"}',false);
DO $qa$ BEGIN
 IF NOT public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'accountant: valid separate OTP proof rejected'; END IF;
 IF public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'accountant: OTP replay accepted'; END IF;
END; $qa$;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","session_id":"20000000-0000-4000-8000-000000000003","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF NOT public.paw_test_email_stepup_status() OR public.is_test_admin() IS DISTINCT FROM false OR public.can_test_manage_marketing() IS DISTINCT FROM false THEN
  RAISE EXCEPTION 'accountant: verified session role mismatch';
 END IF;
 IF (SELECT count(*) FROM public.test_cases)<>1 THEN RAISE EXCEPTION 'accountant: case visibility mismatch'; END IF;
 IF public.test_finance_role(false) IS DISTINCT FROM 'accountant' THEN RAISE EXCEPTION 'accountant: finance read role mismatch'; END IF;
 BEGIN PERFORM public.test_finance_role(true); RAISE EXCEPTION 'accountant: prohibited finance action RPC allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$qa$;
RESET ROLE;
UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE id='20000000-0000-4000-8000-000000000003';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","session_id":"20000000-0000-4000-8000-000000000003","aal":"aal1"}',false);
DO $qa$ BEGIN
 IF public.paw_test_email_stepup_status() OR public.is_test_admin() OR public.can_test_manage_marketing() OR (SELECT count(*) FROM public.test_cases)<>0 THEN
   RAISE EXCEPTION 'accountant: expired session accepted'; END IF;
END; $qa$;
RESET ROLE;
SELECT 'accountant: password-only denied, separate OTP accepted, replay denied, role checked, expiry enforced: PASS' AS result;
INSERT INTO auth.users(id,email,phone,email_confirmed_at,confirmed_at) VALUES ('10000000-0000-4000-8000-000000000004','qa-role-4@example.invalid','',now(),now());
INSERT INTO public.test_employee_access(auth_user_id,email,role,is_active) VALUES ('10000000-0000-4000-8000-000000000004','qa-role-4@example.invalid','marketing_manager',true);
INSERT INTO auth.sessions(id,user_id,created_at,not_after,aal) VALUES ('20000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000004',clock_timestamp(),now()+interval '1 hour','aal1');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('20000000-0000-4000-8000-000000000004','password');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","session_id":"20000000-0000-4000-8000-000000000004","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF public.test_my_auth_method() IS DISTINCT FROM 'email' OR public.is_test_admin() OR public.paw_test_email_stepup_status() OR public.can_test_manage_marketing() THEN
  RAISE EXCEPTION 'marketing_manager: unverified session was allowed';
 END IF;
 IF (SELECT count(*) FROM public.test_cases)<>0 THEN RAISE EXCEPTION 'marketing_manager: unverified case read'; END IF;
 BEGIN PERFORM public.test_finance_role(false); RAISE EXCEPTION 'marketing_manager: unverified finance RPC allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$qa$;
SELECT public.paw_test_email_stepup_start() AS challenge \gset
SELECT set_config('pawapp.qa_challenge',:'challenge',false);
DO $qa$ BEGIN
 IF public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'marketing_manager: password session reused as OTP proof'; END IF;
END; $qa$;
RESET ROLE;
INSERT INTO auth.sessions(id,user_id,created_at,not_after,aal) VALUES ('90000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000004',clock_timestamp(),now()+interval '1 hour','aal1');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('90000000-0000-4000-8000-000000000004','otp');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","session_id":"90000000-0000-4000-8000-000000000004","aal":"aal1"}',false);
DO $qa$ BEGIN
 IF NOT public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'marketing_manager: valid separate OTP proof rejected'; END IF;
 IF public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'marketing_manager: OTP replay accepted'; END IF;
END; $qa$;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","session_id":"20000000-0000-4000-8000-000000000004","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF NOT public.paw_test_email_stepup_status() OR public.is_test_admin() IS DISTINCT FROM false OR public.can_test_manage_marketing() IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'marketing_manager: verified session role mismatch';
 END IF;
 IF (SELECT count(*) FROM public.test_cases)<>0 THEN RAISE EXCEPTION 'marketing_manager: case visibility mismatch'; END IF;
 BEGIN PERFORM public.test_finance_role(false); RAISE EXCEPTION 'Marketing finance read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.test_finance_role(true); RAISE EXCEPTION 'marketing_manager: prohibited finance action RPC allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$qa$;
RESET ROLE;
UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE id='20000000-0000-4000-8000-000000000004';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","session_id":"20000000-0000-4000-8000-000000000004","aal":"aal1"}',false);
DO $qa$ BEGIN
 IF public.paw_test_email_stepup_status() OR public.is_test_admin() OR public.can_test_manage_marketing() OR (SELECT count(*) FROM public.test_cases)<>0 THEN
   RAISE EXCEPTION 'marketing_manager: expired session accepted'; END IF;
END; $qa$;
RESET ROLE;
SELECT 'marketing_manager: password-only denied, separate OTP accepted, replay denied, role checked, expiry enforced: PASS' AS result;
INSERT INTO auth.users(id,email,phone,email_confirmed_at,confirmed_at) VALUES ('10000000-0000-4000-8000-000000000005','qa-role-5@example.invalid','',now(),now());
INSERT INTO public.test_employee_access(auth_user_id,email,role,is_active) VALUES ('10000000-0000-4000-8000-000000000005','qa-role-5@example.invalid','read_only',true);
INSERT INTO auth.sessions(id,user_id,created_at,not_after,aal) VALUES ('20000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000005',clock_timestamp(),now()+interval '1 hour','aal1');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('20000000-0000-4000-8000-000000000005','password');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","session_id":"20000000-0000-4000-8000-000000000005","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF public.test_my_auth_method() IS DISTINCT FROM 'email' OR public.is_test_admin() OR public.paw_test_email_stepup_status() OR public.can_test_manage_marketing() THEN
  RAISE EXCEPTION 'read_only: unverified session was allowed';
 END IF;
 IF (SELECT count(*) FROM public.test_cases)<>0 THEN RAISE EXCEPTION 'read_only: unverified case read'; END IF;
 BEGIN PERFORM public.test_finance_role(false); RAISE EXCEPTION 'read_only: unverified finance RPC allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$qa$;
SELECT public.paw_test_email_stepup_start() AS challenge \gset
SELECT set_config('pawapp.qa_challenge',:'challenge',false);
DO $qa$ BEGIN
 IF public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'read_only: password session reused as OTP proof'; END IF;
END; $qa$;
RESET ROLE;
INSERT INTO auth.sessions(id,user_id,created_at,not_after,aal) VALUES ('90000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000005',clock_timestamp(),now()+interval '1 hour','aal1');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('90000000-0000-4000-8000-000000000005','otp');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","session_id":"90000000-0000-4000-8000-000000000005","aal":"aal1"}',false);
DO $qa$ BEGIN
 IF NOT public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'read_only: valid separate OTP proof rejected'; END IF;
 IF public.paw_test_email_stepup_finish(current_setting('pawapp.qa_challenge')::uuid) THEN RAISE EXCEPTION 'read_only: OTP replay accepted'; END IF;
END; $qa$;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","session_id":"20000000-0000-4000-8000-000000000005","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF NOT public.paw_test_email_stepup_status() OR public.is_test_admin() IS DISTINCT FROM false OR public.can_test_manage_marketing() IS DISTINCT FROM false THEN
  RAISE EXCEPTION 'read_only: verified session role mismatch';
 END IF;
 IF (SELECT count(*) FROM public.test_cases)<>1 THEN RAISE EXCEPTION 'read_only: case visibility mismatch'; END IF;
 IF public.test_finance_role(false) IS DISTINCT FROM 'read_only' THEN RAISE EXCEPTION 'read_only: finance read role mismatch'; END IF;
 BEGIN PERFORM public.test_finance_role(true); RAISE EXCEPTION 'read_only: prohibited finance action RPC allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$qa$;
RESET ROLE;
UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE id='20000000-0000-4000-8000-000000000005';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","session_id":"20000000-0000-4000-8000-000000000005","aal":"aal1"}',false);
DO $qa$ BEGIN
 IF public.paw_test_email_stepup_status() OR public.is_test_admin() OR public.can_test_manage_marketing() OR (SELECT count(*) FROM public.test_cases)<>0 THEN
   RAISE EXCEPTION 'read_only: expired session accepted'; END IF;
END; $qa$;
RESET ROLE;
SELECT 'read_only: password-only denied, separate OTP accepted, replay denied, role checked, expiry enforced: PASS' AS result;
