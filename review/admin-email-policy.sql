-- Candidate for TEST only. Existing administrator promotion gate preserved.
SET LOCAL lock_timeout='1500ms'; SET LOCAL statement_timeout='20s';
CREATE TABLE paw_security.admin_auth_policy(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, method text NOT NULL CHECK(method IN ('totp','email')), enabled_at timestamptz NOT NULL DEFAULT clock_timestamp());
REVOKE ALL ON TABLE paw_security.admin_auth_policy FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE paw_security.admin_auth_policy ENABLE ROW LEVEL SECURITY;
INSERT INTO paw_security.admin_auth_policy(user_id,method) SELECT a.auth_user_id,'totp' FROM public.test_employee_access a WHERE a.role='admin' AND a.auth_user_id IS NOT NULL;
DO $t$ BEGIN IF (SELECT count(*) FROM paw_security.admin_auth_policy WHERE method='totp')<>2 THEN RAISE EXCEPTION 'Unexpected current administrator identities'; END IF; END $t$;
CREATE FUNCTION paw_security.email_admin_session_active(p_user_id uuid,p_session_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
SELECT EXISTS(SELECT 1 FROM paw_security.admin_auth_policy p JOIN public.test_employee_access a ON a.auth_user_id=p.user_id JOIN auth.users u ON u.id=p.user_id JOIN auth.sessions s ON s.user_id=p.user_id AND s.id=p_session_id JOIN paw_security.email_stepup c ON c.user_id=p.user_id AND c.password_session=s.id WHERE p.user_id=p_user_id AND p.method='email' AND a.role='admin' AND a.is_active AND u.email_confirmed_at IS NOT NULL AND coalesce(u.phone,'')='' AND lower(u.email)=lower(a.email) AND c.email=lower(a.email) AND c.verified_at>=p.enabled_at AND c.verified_at>now()-interval '12 hours' AND c.otp_session IS NOT NULL AND (s.not_after IS NULL OR s.not_after>now()) AND EXISTS(SELECT 1 FROM auth.mfa_amr_claims m WHERE m.session_id=s.id AND m.authentication_method='password'));
$fn$;
REVOKE ALL ON FUNCTION paw_security.email_admin_session_active(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.test_my_auth_method() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
SELECT CASE WHEN a.role='admin' THEN coalesce(p.method,'totp') ELSE 'email' END FROM public.test_employee_access a LEFT JOIN paw_security.admin_auth_policy p ON p.user_id=a.auth_user_id WHERE a.auth_user_id=auth.uid() AND a.is_active;
$fn$;
REVOKE ALL ON FUNCTION public.test_my_auth_method() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.test_my_auth_method() TO authenticated;
DO $m$
DECLARE f regprocedure;s text; old_gate constant text:='a.role in (''operations'',''accountant'',''read_only'',''marketing_manager'')'; new_gate constant text:='(a.role in (''operations'',''accountant'',''read_only'',''marketing_manager'') OR (a.role=''admin'' AND EXISTS(SELECT 1 FROM paw_security.admin_auth_policy p WHERE p.user_id=a.auth_user_id AND p.method=''email'')))';
BEGIN
FOREACH f IN ARRAY ARRAY['public.paw_test_email_stepup_start()'::regprocedure,'public.paw_test_email_stepup_finish(uuid)'::regprocedure,'public.paw_test_email_stepup_status()'::regprocedure] LOOP
s:=pg_get_functiondef(f);IF strpos(s,old_gate)=0 THEN RAISE EXCEPTION 'Unexpected baseline %',f;END IF;EXECUTE replace(s,old_gate,new_gate);END LOOP;
s:=pg_get_functiondef('public.paw_test_email_stepup_status()'::regprocedure);
IF strpos(s,'select exists(')=0 THEN RAISE EXCEPTION 'Unexpected status gate';END IF;
s:=replace(s,'select exists(','select paw_security.email_admin_session_active(auth.uid(),nullif(auth.jwt()->>''session_id'','''')::uuid) OR exists(');
s:=replace(s,new_gate,old_gate);
EXECUTE s;
s:=pg_get_functiondef('public.is_test_admin()'::regprocedure);IF strpos(s,' SELECT EXISTS (')=0 THEN RAISE EXCEPTION 'Unexpected admin gate';END IF;
s:=replace(s,' SELECT EXISTS (',' SELECT paw_security.email_admin_session_active(auth.uid(),nullif(auth.jwt()->>''session_id'','''')::uuid) OR EXISTS (');EXECUTE s;
s:=pg_get_functiondef('public.test_google_oauth_admin_active(uuid,uuid)'::regprocedure);IF strpos(s,'select exists (')=0 THEN RAISE EXCEPTION 'Unexpected OAuth gate';END IF;
s:=replace(s,'select exists (','select paw_security.email_admin_session_active(p_user_id,p_session_id) OR exists (');EXECUTE s;
s:=pg_get_functiondef('paw_security.require_verified_staff_for_admin()'::regprocedure);
IF strpos(s,'  RETURN NEW;'||chr(10)||'END;')=0 THEN RAISE EXCEPTION 'Unexpected promotion trigger';END IF;
s:=replace(s,'  RETURN NEW;'||chr(10)||'END;','  INSERT INTO paw_security.admin_auth_policy(user_id,method,enabled_at) VALUES(NEW.auth_user_id,''email'',clock_timestamp()) ON CONFLICT(user_id) DO UPDATE SET enabled_at=EXCLUDED.enabled_at WHERE paw_security.admin_auth_policy.method=''email'';'||chr(10)||'  RETURN NEW;'||chr(10)||'END;');EXECUTE s;
END $m$;
