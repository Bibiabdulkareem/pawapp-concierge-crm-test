-- DRAFT: isolated rehearsal only. Never execute on LIVE.
-- No employee, auth policy, session or financial rows copied from TEST.
-- Existing administrators must have verified LIVE MFA enrollment or
-- a specifically authorized LIVE email-auth method before activation.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = public, pg_catalog;
CREATE SCHEMA paw_security;
REVOKE ALL ON SCHEMA paw_security FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE paw_security.admin_auth_policy (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 method text NOT NULL CHECK (method IN ('totp','email')),
 enabled_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (user_id)
);
CREATE TABLE paw_security.email_stepup (
 challenge_id uuid NOT NULL DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 password_session uuid NOT NULL UNIQUE,
 email text NOT NULL,
 requested_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamp with time zone NOT NULL DEFAULT (clock_timestamp() + interval '5 minutes'),
 verified_at timestamp with time zone,
 otp_session uuid UNIQUE,
 PRIMARY KEY (challenge_id)
);
ALTER TABLE paw_security.admin_auth_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE paw_security.email_stepup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE paw_security.admin_auth_policy, paw_security.email_stepup FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.test_employee_access DROP CONSTRAINT test_employee_access_role_check;
ALTER TABLE public.test_employee_access ADD CONSTRAINT test_employee_access_role_check
 CHECK (role IN ('admin','operations','accountant','read_only','marketing_manager'));

CREATE OR REPLACE FUNCTION paw_security.email_admin_session_active(p_user_id uuid, p_session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT EXISTS(SELECT 1 FROM paw_security.admin_auth_policy p JOIN public.test_employee_access a ON a.auth_user_id=p.user_id JOIN auth.users u ON u.id=p.user_id JOIN auth.sessions s ON s.user_id=p.user_id AND s.id=p_session_id JOIN paw_security.email_stepup c ON c.user_id=p.user_id AND c.password_session=s.id WHERE p.user_id=p_user_id AND p.method='email' AND a.role='admin' AND a.is_active AND u.email_confirmed_at IS NOT NULL AND coalesce(u.phone,'')='' AND lower(u.email)=lower(a.email) AND c.email=lower(a.email) AND c.verified_at>=p.enabled_at AND c.verified_at>now()-interval '12 hours' AND c.otp_session IS NOT NULL AND (s.not_after IS NULL OR s.not_after>now()) AND EXISTS(SELECT 1 FROM auth.mfa_amr_claims m WHERE m.session_id=s.id AND m.authentication_method='password'));
$function$
;
REVOKE ALL ON FUNCTION paw_security.email_admin_session_active(p_user_id uuid, p_session_id uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.test_google_oauth_admin_active(p_user_id uuid, p_session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select paw_security.email_admin_session_active(p_user_id,p_session_id) OR exists (
 select 1 from public.test_employee_access a
 join auth.users u on u.id=a.auth_user_id
 join auth.sessions s on s.user_id=a.auth_user_id
 join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id
 where a.auth_user_id=p_user_id and a.role='admin' and a.is_active
 and u.email_confirmed_at is not null and lower(u.email)=lower(a.email)
 and s.id=p_session_id and s.aal::text='aal2'
 and (s.not_after is null or s.not_after>now())
 and f.factor_type::text='totp' and f.status::text='verified'
 and exists(select 1 from auth.mfa_amr_claims m where m.session_id=s.id and m.authentication_method='password')
 and exists(select 1 from auth.mfa_amr_claims m where m.session_id=s.id and m.authentication_method='totp')
);
$function$
;
REVOKE ALL ON FUNCTION public.test_google_oauth_admin_active(p_user_id uuid, p_session_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_google_oauth_admin_active(p_user_id uuid, p_session_id uuid) TO "service_role";

CREATE OR REPLACE FUNCTION paw_security.test_marketing_session_active(p_user_id uuid, p_session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT p_user_id IS NOT NULL AND p_session_id IS NOT NULL AND (public.test_google_oauth_admin_active(p_user_id,p_session_id) OR EXISTS(
SELECT 1 FROM public.test_employee_access a JOIN auth.users u ON u.id=a.auth_user_id JOIN auth.sessions s ON s.user_id=a.auth_user_id AND s.id=p_session_id JOIN paw_security.email_stepup c ON c.user_id=a.auth_user_id AND c.password_session=s.id
WHERE a.auth_user_id=p_user_id AND a.role='marketing_manager' AND a.is_active AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=lower(a.email) AND c.email=lower(a.email) AND c.otp_session IS NOT NULL AND c.verified_at>now()-interval '12 hours' AND (s.not_after IS NULL OR s.not_after>now()) AND EXISTS(SELECT 1 FROM auth.mfa_amr_claims m WHERE m.session_id=s.id AND m.authentication_method='password')));
$function$
;
REVOKE ALL ON FUNCTION paw_security.test_marketing_session_active(p_user_id uuid, p_session_id uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_test_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT paw_security.email_admin_session_active(auth.uid(),nullif(auth.jwt()->>'session_id','')::uuid) OR EXISTS (
  SELECT 1 FROM public.test_employee_access a
  JOIN auth.users u ON u.id=a.auth_user_id
  JOIN auth.sessions s ON s.user_id=a.auth_user_id
  JOIN auth.mfa_factors f ON f.id=s.factor_id AND f.user_id=s.user_id
  WHERE a.auth_user_id=auth.uid() AND a.role='admin' AND a.is_active
  AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=lower(a.email)
  AND auth.jwt()->>'aal'='aal2'
  AND s.id::text=auth.jwt()->>'session_id' AND s.aal::text='aal2'
  AND (s.not_after IS NULL OR s.not_after>now())
  AND f.factor_type::text='totp' AND f.status::text='verified'
  AND EXISTS(SELECT 1 FROM auth.mfa_amr_claims m WHERE m.session_id=s.id AND m.authentication_method='password')
  AND EXISTS(SELECT 1 FROM auth.mfa_amr_claims m WHERE m.session_id=s.id AND m.authentication_method='totp')
 );
$function$
;
REVOKE ALL ON FUNCTION public.is_test_admin() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_test_admin() TO "authenticated";
GRANT EXECUTE ON FUNCTION public.is_test_admin() TO "service_role";

CREATE OR REPLACE FUNCTION public.is_test_marketing_manager()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT EXISTS(SELECT 1 FROM public.test_employee_access a WHERE a.auth_user_id=auth.uid() AND a.role='marketing_manager');
$function$
;
REVOKE ALL ON FUNCTION public.is_test_marketing_manager() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_test_marketing_manager() TO "authenticated";
GRANT EXECUTE ON FUNCTION public.is_test_marketing_manager() TO "service_role";

CREATE OR REPLACE FUNCTION public.paw_test_email_stepup_start()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := auth.uid(); sid uuid := nullif(auth.jwt()->>'session_id','')::uuid; mail text; cid uuid;
begin
 if uid is null or sid is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select lower(u.email) into mail from public.test_employee_access a join auth.users u on u.id=a.auth_user_id
 where a.auth_user_id=uid and a.is_active and (a.role in ('operations','accountant','read_only','marketing_manager') OR (a.role='admin' AND EXISTS(SELECT 1 FROM paw_security.admin_auth_policy p WHERE p.user_id=a.auth_user_id AND p.method='email'))) and lower(a.email)=lower(u.email) and coalesce(u.phone,'')='' and u.email_confirmed_at is not null;
 if mail is null or not exists(select 1 from auth.sessions s join auth.mfa_amr_claims m on m.session_id=s.id where s.id=sid and s.user_id=uid and s.created_at>now()-interval '15 minutes' and (s.not_after is null or s.not_after>now()) and m.authentication_method='password') then
 raise exception 'Fresh password login required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,318));
 if exists(select 1 from paw_security.email_stepup where user_id=uid and requested_at>now()-interval '60 seconds') then raise exception 'Please wait before requesting another code'; end if;
 delete from paw_security.email_stepup where user_id=uid and requested_at<now()-interval '1 day';
 insert into paw_security.email_stepup(user_id,password_session,email) values(uid,sid,mail)
 on conflict(password_session) do update set challenge_id=gen_random_uuid(),requested_at=clock_timestamp(),expires_at=clock_timestamp()+interval '5 minutes',verified_at=null,otp_session=null
 where paw_security.email_stepup.verified_at is null
 returning challenge_id into cid;
 if cid is null then raise exception 'Session already verified';end if;
 return cid;
end $function$
;
REVOKE ALL ON FUNCTION public.paw_test_email_stepup_start() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.paw_test_email_stepup_start() TO "service_role";
GRANT EXECUTE ON FUNCTION public.paw_test_email_stepup_start() TO "authenticated";

CREATE OR REPLACE FUNCTION public.paw_test_email_stepup_finish(p_challenge uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := auth.uid(); sid uuid := nullif(auth.jwt()->>'session_id','')::uuid; c paw_security.email_stepup%rowtype;
begin
 if uid is null or sid is null then return false;end if;
 select * into c from paw_security.email_stepup where challenge_id=p_challenge and user_id=uid for update;
 if not found or c.verified_at is not null or c.expires_at<=now() or c.password_session=sid then return false;end if;
 if not exists(select 1 from public.test_employee_access a join auth.users u on u.id=a.auth_user_id where a.auth_user_id=uid and a.is_active and (a.role in ('operations','accountant','read_only','marketing_manager') OR (a.role='admin' AND EXISTS(SELECT 1 FROM paw_security.admin_auth_policy p WHERE p.user_id=a.auth_user_id AND p.method='email'))) and lower(a.email)=c.email and lower(u.email)=c.email and coalesce(u.phone,'')='' and u.email_confirmed_at is not null) then return false;end if;
 if not exists(select 1 from auth.sessions s join auth.mfa_amr_claims m on m.session_id=s.id where s.id=sid and s.user_id=uid and s.created_at>=c.requested_at and (s.not_after is null or s.not_after>now()) and m.authentication_method='otp' and m.created_at>=c.requested_at) then return false;end if;
 if not exists(select 1 from auth.sessions s join auth.mfa_amr_claims m on m.session_id=s.id where s.id=c.password_session and s.user_id=uid and (s.not_after is null or s.not_after>now()) and m.authentication_method='password') then return false;end if;
 update paw_security.email_stepup set verified_at=clock_timestamp(),otp_session=sid where challenge_id=c.challenge_id;
 return true;
 exception when unique_violation then return false;
end $function$
;
REVOKE ALL ON FUNCTION public.paw_test_email_stepup_finish(p_challenge uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.paw_test_email_stepup_finish(p_challenge uuid) TO "service_role";
GRANT EXECUTE ON FUNCTION public.paw_test_email_stepup_finish(p_challenge uuid) TO "authenticated";

CREATE OR REPLACE FUNCTION public.paw_test_email_stepup_status()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select paw_security.email_admin_session_active(auth.uid(),nullif(auth.jwt()->>'session_id','')::uuid) OR exists(select 1 from paw_security.email_stepup c join auth.sessions s on s.id=c.password_session and s.user_id=c.user_id join public.test_employee_access a on a.auth_user_id=c.user_id join auth.users u on u.id=c.user_id
 where c.user_id=auth.uid() and c.password_session=nullif(auth.jwt()->>'session_id','')::uuid
 and c.verified_at>now()-interval '12 hours' and c.otp_session is not null and (s.not_after is null or s.not_after>now()) and a.is_active and a.role in ('operations','accountant','read_only','marketing_manager') and lower(a.email)=c.email and lower(u.email)=c.email)
$function$
;
REVOKE ALL ON FUNCTION public.paw_test_email_stepup_status() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.paw_test_email_stepup_status() TO "service_role";
GRANT EXECUTE ON FUNCTION public.paw_test_email_stepup_status() TO "authenticated";

CREATE OR REPLACE FUNCTION public.test_my_auth_method()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT CASE WHEN a.role='admin' THEN coalesce(p.method,'totp') ELSE 'email' END FROM public.test_employee_access a LEFT JOIN paw_security.admin_auth_policy p ON p.user_id=a.auth_user_id WHERE a.auth_user_id=auth.uid() AND a.is_active;
$function$
;
REVOKE ALL ON FUNCTION public.test_my_auth_method() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_my_auth_method() TO "authenticated";
GRANT EXECUTE ON FUNCTION public.test_my_auth_method() TO "service_role";

CREATE OR REPLACE FUNCTION public.test_finance_role(p_write boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 declare r text;
 begin
 select role into r from public.test_employee_access where auth_user_id=auth.uid() and is_active limit 1;
 if r is null or r not in ('admin','operations','accountant','read_only') or (p_write and r not in ('admin','operations')) then
   raise exception 'No permission for this TEST finance action' using errcode='42501';
 end if;
 if r='admin' and not public.is_test_admin() then
   raise exception 'Administrator MFA verification required' using errcode='42501';
 end if;
 if r<>'admin' and not public.paw_test_email_stepup_status() then
   raise exception 'Employee email verification required' using errcode='42501';
 end if;
 return r;
 end;
$function$
;
REVOKE ALL ON FUNCTION public.test_finance_role(p_write boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_finance_role(p_write boolean) TO "authenticated";
GRANT EXECUTE ON FUNCTION public.test_finance_role(p_write boolean) TO "service_role";

CREATE OR REPLACE FUNCTION public.can_test_manage_marketing()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT CASE WHEN auth.uid() IS NULL OR nullif(auth.jwt()->>'session_id','') IS NULL THEN false WHEN public.is_test_admin() THEN true WHEN public.is_test_marketing_manager() THEN paw_security.test_marketing_session_active(auth.uid(),nullif(auth.jwt()->>'session_id','')::uuid) ELSE false END;
$function$
;
REVOKE ALL ON FUNCTION public.can_test_manage_marketing() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_test_manage_marketing() TO "authenticated";
GRANT EXECUTE ON FUNCTION public.can_test_manage_marketing() TO "service_role";

CREATE OR REPLACE FUNCTION public.test_marketing_oauth_session_active(p_user_id uuid, p_session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT paw_security.test_marketing_session_active(p_user_id,p_session_id);
$function$
;
REVOKE ALL ON FUNCTION public.test_marketing_oauth_session_active(p_user_id uuid, p_session_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_marketing_oauth_session_active(p_user_id uuid, p_session_id uuid) TO "service_role";

CREATE OR REPLACE FUNCTION paw_security.require_verified_staff_for_admin()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.role='admin' THEN
      IF NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id OR lower(NEW.email) IS DISTINCT FROM lower(OLD.email) THEN
        RAISE EXCEPTION 'An existing administrator identity cannot be reassigned' USING ERRCODE='42501';
      END IF;
      RETURN NEW;
    END IF;
  END IF;
  IF NEW.role <> 'admin' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'Create a staff account and verify its email before administrator promotion' USING ERRCODE='42501';
  END IF;
  IF NOT public.is_test_admin() OR NOT OLD.is_active OR NOT NEW.is_active
     OR OLD.role NOT IN ('operations','accountant','read_only')
     OR NEW.auth_user_id IS NULL OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
     OR lower(NEW.email) IS DISTINCT FROM lower(OLD.email) THEN
    RAISE EXCEPTION 'Administrator promotion requires a verified administrator and an existing active staff account' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM paw_security.email_stepup c
    JOIN auth.users u ON u.id=c.user_id
    JOIN auth.sessions s ON s.id=c.password_session AND s.user_id=c.user_id
    WHERE c.user_id=NEW.auth_user_id AND lower(c.email)=lower(NEW.email)
      AND lower(u.email)=lower(NEW.email) AND u.email_confirmed_at IS NOT NULL
      AND c.verified_at>now()-interval '12 hours' AND c.otp_session IS NOT NULL
      AND (s.not_after IS NULL OR s.not_after>now())
      AND EXISTS(SELECT 1 FROM auth.mfa_amr_claims m WHERE m.session_id=s.id AND m.authentication_method='password')
  ) THEN
    RAISE EXCEPTION 'Staff member must complete email verification before administrator promotion' USING ERRCODE='42501';
  END IF;
  INSERT INTO paw_security.admin_auth_policy(user_id,method,enabled_at) VALUES(NEW.auth_user_id,'email',clock_timestamp()) ON CONFLICT(user_id) DO UPDATE SET enabled_at=EXCLUDED.enabled_at WHERE paw_security.admin_auth_policy.method='email';
  RETURN NEW;
END;
$function$
;
REVOKE ALL ON FUNCTION paw_security.require_verified_staff_for_admin() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION paw_security.test_case_attribution_role()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE role_value text; matching_rows integer;
BEGIN
 IF auth.uid() IS NULL OR nullif(auth.jwt()->>'session_id','') IS NULL THEN
  RAISE EXCEPTION 'Attribution access required' USING ERRCODE='42501';
 END IF;
 SELECT count(*)::integer, min(a.role) INTO matching_rows,role_value
 FROM public.test_employee_access a
 WHERE a.auth_user_id=auth.uid() AND a.is_active IS TRUE;
 IF matching_rows<>1 OR role_value IS NULL THEN
  RAISE EXCEPTION 'Attribution access required' USING ERRCODE='42501';
 END IF;
 IF role_value='admin' AND public.is_test_admin() IS TRUE THEN RETURN role_value; END IF;
 IF role_value IN ('operations','accountant','read_only') AND public.paw_test_email_stepup_status() IS TRUE THEN RETURN role_value; END IF;
 RAISE EXCEPTION 'Attribution access required' USING ERRCODE='42501';
END;
$function$
;
REVOKE ALL ON FUNCTION paw_security.test_case_attribution_role() FROM PUBLIC, anon, authenticated, service_role;

-- Rehearsal only: derive email policy from the destination's existing eligible admin identities.
-- No TEST users, policy rows, credentials, role changes, or confirmation overrides are imported.
-- Existing email OTP proof is still mandatory before privileged access.
DO $existing_admin_bootstrap$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.test_employee_access a
    LEFT JOIN auth.users u ON u.id=a.auth_user_id
    WHERE a.is_active AND a.role='admin' AND a.auth_user_id IS NOT NULL
      AND (u.id IS NULL OR u.email_confirmed_at IS NULL OR lower(u.email) IS DISTINCT FROM lower(a.email)
        OR (coalesce(u.phone,'')<>'' AND NOT EXISTS (
          SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=a.auth_user_id
            AND f.factor_type::text='totp' AND f.status::text='verified')))
  ) THEN RAISE EXCEPTION 'Existing linked administrator requires verified identity or MFA review'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.test_employee_access a JOIN auth.users u ON u.id=a.auth_user_id
    WHERE a.is_active AND a.role='admin' AND u.email_confirmed_at IS NOT NULL
      AND lower(u.email)=lower(a.email)
      AND (coalesce(u.phone,'')='' OR EXISTS (
        SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=a.auth_user_id
          AND f.factor_type::text='totp' AND f.status::text='verified'))
  ) THEN RAISE EXCEPTION 'No eligible existing administrator; stop before activation'; END IF;
END;
$existing_admin_bootstrap$;
INSERT INTO paw_security.admin_auth_policy(user_id,method)
SELECT DISTINCT a.auth_user_id,'email'
FROM public.test_employee_access a JOIN auth.users u ON u.id=a.auth_user_id
WHERE a.is_active AND a.role='admin' AND u.email_confirmed_at IS NOT NULL
  AND lower(u.email)=lower(a.email) AND coalesce(u.phone,'')=''
  AND NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=a.auth_user_id
    AND f.factor_type::text='totp' AND f.status::text='verified')
ON CONFLICT(user_id) DO NOTHING;
-- Existing unlinked admin rows are preserved, never auto-confirmed or assigned by this migration.
-- Resolve their approved secure enrollment path before production activation.

-- Replace legacy permissive signup/link hooks with reviewed TEST source.
CREATE OR REPLACE FUNCTION public.confirm_preapproved_test_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.test_employee_access a
    WHERE lower(a.email)=lower(NEW.email) AND a.is_active
      AND a.auth_user_id IS NULL AND a.role IN ('operations','accountant','read_only')
  ) THEN
    NEW.email_confirmed_at := coalesce(NEW.email_confirmed_at, now());
    NEW.confirmed_at := coalesce(NEW.confirmed_at, now());
  END IF;
  RETURN NEW;
END;
$function$
;
REVOKE ALL ON FUNCTION public.confirm_preapproved_test_user() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_preapproved_test_user() TO "service_role";

CREATE OR REPLACE FUNCTION public.is_test_email_preapproved(p_email text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT EXISTS (
  SELECT 1 FROM public.test_employee_access
  WHERE lower(email)=lower(trim(p_email)) AND is_active AND auth_user_id IS NULL
  AND role IN ('operations','accountant','read_only')
);
$function$
;
REVOKE ALL ON FUNCTION public.is_test_email_preapproved(p_email text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_test_email_preapproved(p_email text) TO "anon";
GRANT EXECUTE ON FUNCTION public.is_test_email_preapproved(p_email text) TO "authenticated";
GRANT EXECUTE ON FUNCTION public.is_test_email_preapproved(p_email text) TO "service_role";

CREATE OR REPLACE FUNCTION public.link_test_employee_access_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  UPDATE public.test_employee_access
  SET auth_user_id=NEW.id, updated_at=now()
  WHERE lower(email)=lower(NEW.email) AND is_active
    AND role IN ('operations','accountant','read_only','marketing_manager')
    AND (auth_user_id IS NULL OR auth_user_id=NEW.id);
  RETURN NEW;
END;
$function$
;
REVOKE ALL ON FUNCTION public.link_test_employee_access_user() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.link_test_employee_access_user() TO "service_role";


CREATE TRIGGER trg_paw_test_verified_admin_promotion
 BEFORE INSERT OR UPDATE ON public.test_employee_access
 FOR EACH ROW EXECUTE FUNCTION paw_security.require_verified_staff_for_admin();

-- Existing LIVE permissive policies are intentionally preserved.
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_activity_log" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_activity_log" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_case_attachments" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_case_attachments" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_cases" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "release_case_delete_admin" ON public."test_cases" AS RESTRICTIVE FOR DELETE TO "authenticated" USING (( SELECT is_test_admin() AS is_test_admin));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_cases" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_client_payments" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_client_payments" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_employees" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_employees" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_followups" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_followups" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_installment_schedule" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_installment_schedule" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_pet_case_links" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_pet_case_links" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_pet_registry" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_pet_registry" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_provider_period_settlements" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "release_period_delete_admin" ON public."test_provider_period_settlements" AS RESTRICTIVE FOR DELETE TO "authenticated" USING (( SELECT is_test_admin() AS is_test_admin));
CREATE POLICY "release_period_insert_staff" ON public."test_provider_period_settlements" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ((( SELECT test_finance_role(false) AS test_finance_role) = ANY (ARRAY['admin'::text, 'operations'::text, 'accountant'::text])));
CREATE POLICY "release_period_update_staff" ON public."test_provider_period_settlements" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ((( SELECT test_finance_role(false) AS test_finance_role) = ANY (ARRAY['admin'::text, 'accountant'::text]))) WITH CHECK ((( SELECT test_finance_role(false) AS test_finance_role) = ANY (ARRAY['admin'::text, 'accountant'::text])));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_provider_period_settlements" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_providers" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_providers" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_services" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_services" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_settlements" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "release_settlement_delete_admin" ON public."test_settlements" AS RESTRICTIVE FOR DELETE TO "authenticated" USING (( SELECT is_test_admin() AS is_test_admin));
CREATE POLICY "release_settlement_insert_staff" ON public."test_settlements" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ((( SELECT test_finance_role(false) AS test_finance_role) = ANY (ARRAY['admin'::text, 'operations'::text, 'accountant'::text])));
CREATE POLICY "release_settlement_update_staff" ON public."test_settlements" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ((( SELECT test_finance_role(false) AS test_finance_role) = ANY (ARRAY['admin'::text, 'accountant'::text]))) WITH CHECK ((( SELECT test_finance_role(false) AS test_finance_role) = ANY (ARRAY['admin'::text, 'accountant'::text])));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_settlements" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_transport_jobs" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_transport_jobs" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));

ROLLBACK;
