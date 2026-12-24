\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Offline fixture only'; END IF; END $$;
-- RED must fail because the existing role constraint does not accept qa_tester.
INSERT INTO public.test_employee_access(email,role) VALUES ('qa@fixture.invalid','qa_tester'),('ops@fixture.invalid','operations'),('inactive@fixture.invalid','qa_tester');
UPDATE public.test_employee_access SET is_active=false WHERE email='inactive@fixture.invalid';
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('00000000-0000-4000-8000-000000000001','qa@fixture.invalid',now()),('00000000-0000-4000-8000-000000000002','ops@fixture.invalid',now()),('00000000-0000-4000-8000-000000000003','inactive@fixture.invalid',now());
DO $$ BEGIN
 IF (SELECT auth_user_id FROM public.test_employee_access WHERE email='qa@fixture.invalid') IS DISTINCT FROM '00000000-0000-4000-8000-000000000001'::uuid THEN RAISE EXCEPTION 'QA account not linked'; END IF;
 IF (SELECT auth_user_id FROM public.test_employee_access WHERE email='inactive@fixture.invalid') IS NOT NULL THEN RAISE EXCEPTION 'Inactive account linked'; END IF;
 RAISE NOTICE 'PASS restricted QA linking and inactive denial';
END $$;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('00000000-0000-4000-8000-000000000004','qa@fixture.invalid',now());
DO $$ BEGIN IF (SELECT auth_user_id FROM public.test_employee_access WHERE email='qa@fixture.invalid') IS DISTINCT FROM '00000000-0000-4000-8000-000000000001'::uuid THEN RAISE EXCEPTION 'Linked identity overwritten'; END IF; END $$;
INSERT INTO auth.sessions(id,user_id) VALUES ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('10000000-0000-4000-8000-000000000001','password'),('10000000-0000-4000-8000-000000000002','password');
SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-4000-8000-000000000001',false),set_config('fixture.sid','10000000-0000-4000-8000-000000000001',false);
DO $$ DECLARE c uuid; BEGIN
 IF public.paw_test_email_stepup_status() OR public.is_test_admin() THEN RAISE EXCEPTION 'Unverified QA elevated'; END IF;
 c:=public.paw_test_email_stepup_start();
 PERFORM set_config('fixture.challenge',c::text,false);
 IF public.paw_test_email_stepup_finish(c) THEN RAISE EXCEPTION 'Same password session accepted as OTP'; END IF;
 BEGIN PERFORM public.test_finance_role(false); RAISE EXCEPTION 'QA finance read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS QA fresh password challenge, no MFA shortcut';
END $$;
RESET ROLE;
INSERT INTO auth.sessions(id,user_id,created_at) VALUES ('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',clock_timestamp());
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('20000000-0000-4000-8000-000000000001','otp');
SET ROLE authenticated;
SELECT set_config('fixture.sid','20000000-0000-4000-8000-000000000001',false);
DO $$ BEGIN
 IF NOT public.paw_test_email_stepup_finish(current_setting('fixture.challenge')::uuid) THEN RAISE EXCEPTION 'QA OTP contract rejected'; END IF;
 IF public.paw_test_email_stepup_finish(current_setting('fixture.challenge')::uuid) THEN RAISE EXCEPTION 'OTP replay accepted'; END IF;
END $$;
SELECT set_config('fixture.sid','10000000-0000-4000-8000-000000000001',false);
DO $$ BEGIN
 IF NOT public.paw_test_email_stepup_status() OR public.is_test_admin() THEN RAISE EXCEPTION 'Verified QA not recognized or elevated'; END IF;
 BEGIN PERFORM public.test_finance_role(false); RAISE EXCEPTION 'Verified QA finance read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.test_finance_role(true); RAISE EXCEPTION 'Verified QA finance write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM * FROM public.test_cases; RAISE EXCEPTION 'QA raw case read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS verified QA without admin or finance RPC access; protected fixture case denied';
END $$;
RESET ROLE;
UPDATE auth.sessions SET not_after=now()-interval '1 minute' WHERE id='10000000-0000-4000-8000-000000000001';
SET ROLE authenticated;
DO $$ BEGIN IF public.paw_test_email_stepup_status() THEN RAISE EXCEPTION 'Expired session accepted'; END IF; RAISE NOTICE 'PASS expired QA denied'; END $$;
RESET ROLE;
UPDATE auth.sessions SET not_after=NULL WHERE id='10000000-0000-4000-8000-000000000001';
UPDATE public.test_employee_access SET is_active=false WHERE email='qa@fixture.invalid';
SET ROLE authenticated;
DO $$ BEGIN IF public.paw_test_email_stepup_status() THEN RAISE EXCEPTION 'Inactive QA verified'; END IF; RAISE NOTICE 'PASS revoked QA denied'; END $$;
SELECT set_config('fixture.uid','00000000-0000-4000-8000-000000000002',false),set_config('fixture.sid','10000000-0000-4000-8000-000000000002',false);
SELECT set_config('fixture.opschallenge',public.paw_test_email_stepup_start()::text,false);
RESET ROLE;
INSERT INTO auth.sessions(id,user_id) VALUES ('20000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002');
INSERT INTO auth.mfa_amr_claims(session_id,authentication_method) VALUES ('20000000-0000-4000-8000-000000000002','otp');
SET ROLE authenticated;
SELECT set_config('fixture.sid','20000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN IF NOT public.paw_test_email_stepup_finish(current_setting('fixture.opschallenge')::uuid) THEN RAISE EXCEPTION 'Existing operations OTP regression'; END IF; END $$;
SELECT set_config('fixture.sid','10000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN IF NOT public.paw_test_email_stepup_status() OR public.test_finance_role(false)<>'operations' OR public.test_finance_role(true)<>'operations' THEN RAISE EXCEPTION 'Existing operations finance regression'; END IF; RAISE NOTICE 'PASS existing operations verified finance contract preserved'; END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN BEGIN PERFORM public.paw_test_email_stepup_start(); RAISE EXCEPTION 'Anonymous verification start allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; RAISE NOTICE 'PASS anonymous auth RPC denied'; END $$;
RESET ROLE;
