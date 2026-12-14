-- PROPOSED GUARDED RELEASE PACKAGE; NOT APPROVED FOR PRODUCTION EXECUTION.
-- Existing business rows must remain unchanged; do not copy any TEST data.
-- This file is not in supabase/migrations and is not automatically deployed.
-- Execute only after explicit scoped approval, recovery and end-to-end gates.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = public, pg_catalog;
DO $release_preflight$
DECLARE actual text[];
BEGIN
 IF current_setting('pawapp.release_authorization',true) IS DISTINCT FROM '20261214-system-only-v1' THEN
   RAISE EXCEPTION 'Explicit release execution gate is not set';
 END IF;
 SELECT array_agg(c.relname::text ORDER BY c.relname::text COLLATE "C") INTO actual
 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind IN ('r','p');
 IF actual IS DISTINCT FROM ARRAY['pet_information_appointment_sync_log','test_activity_log','test_case_attachments','test_case_cleanup_archive','test_cases','test_client_payments','test_data_backups','test_employee_access','test_employees','test_finance_events','test_followups','test_installment_schedule','test_pet_case_links','test_pet_registry','test_provider_period_settlements','test_providers','test_referral_import_review','test_services','test_settlements','test_transport_jobs','test_whatsapp_events']::text[] THEN
   RAISE EXCEPTION 'Original public table inventory differs; stop and review';
 END IF;
 IF to_regnamespace('paw_security') IS NOT NULL THEN
   RAISE EXCEPTION 'Unexpected auth schema already exists; stop and review';
 END IF;
END;
$release_preflight$;
-- Hold write-conflicting locks only for this bounded transaction.
LOCK TABLE public.pet_information_appointment_sync_log,
 public.test_activity_log,
 public.test_case_attachments,
 public.test_case_cleanup_archive,
 public.test_cases,
 public.test_client_payments,
 public.test_data_backups,
 public.test_employee_access,
 public.test_employees,
 public.test_finance_events,
 public.test_followups,
 public.test_installment_schedule,
 public.test_pet_case_links,
 public.test_pet_registry,
 public.test_provider_period_settlements,
 public.test_providers,
 public.test_referral_import_review,
 public.test_services,
 public.test_settlements,
 public.test_transport_jobs,
 public.test_whatsapp_events IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE pawapp_release_guard_before(
 table_name text PRIMARY KEY, row_count bigint NOT NULL, fingerprint text NOT NULL
) ON COMMIT DROP;
CREATE FUNCTION pg_temp.pawapp_release_fingerprint(p_table text)
RETURNS TABLE(row_count bigint,fingerprint text)
LANGUAGE plpgsql SET search_path TO pg_catalog AS $fingerprint$
BEGIN
 RETURN QUERY EXECUTE format(
  'SELECT count(*), encode(sha256(convert_to(coalesce(string_agg(row_hash, '''' ORDER BY row_hash COLLATE "C"), ''''), ''UTF8'')), ''hex'') FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text,''UTF8'')),''hex'') AS row_hash FROM public.%I t) d',
  p_table);
END;
$fingerprint$;
INSERT INTO pg_temp.pawapp_release_guard_before(table_name,row_count,fingerprint)
SELECT t.name, f.row_count, f.fingerprint
FROM unnest(ARRAY['pet_information_appointment_sync_log','test_activity_log','test_case_attachments','test_case_cleanup_archive','test_cases','test_client_payments','test_data_backups','test_employee_access','test_employees','test_finance_events','test_followups','test_installment_schedule','test_pet_case_links','test_pet_registry','test_provider_period_settlements','test_providers','test_referral_import_review','test_services','test_settlements','test_transport_jobs','test_whatsapp_events']::text[]) AS t(name)
CROSS JOIN LATERAL pg_temp.pawapp_release_fingerprint(t.name) f;

-- Source section: auth-roles (2136647bafa5b8308835bd5802defbc1b1a80368)
-- DRAFT: isolated rehearsal only. Never execute on LIVE.
-- No employee, auth policy, session or financial rows copied from TEST.
-- Existing administrators must have verified LIVE MFA enrollment or
-- a specifically authorized LIVE email-auth method before activation.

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

-- Source section: schema-only (8f336a99eb8f7d02ebb9940d2cedbf2025fffb87)
-- REVIEW / REHEARSAL ONLY; NEVER APPLY TO LIVE AS-IS.
-- Exact metadata-derived definitions for 14 missing application tables.
-- No TEST rows, OAuth state, provider credentials or fixtures.
-- Run only on an isolated database with existing LIVE-compatible schema and helper RPCs.
-- ROLLBACK is intentional; this is not a production migration.

SET LOCAL search_path = public, pg_catalog;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public."test_case_link_attribution" (
  "case_id" bigint NOT NULL,
  "channel" text NOT NULL,
  "campaign_type" text NOT NULL,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_case_link_attribution_campaign_type_check" CHECK (campaign_type = ANY (ARRAY['concierge'::text, 'pet_id'::text, 'other'::text])),
  CONSTRAINT "test_case_link_attribution_case_id_fkey" FOREIGN KEY (case_id) REFERENCES test_cases(id) ON DELETE CASCADE,
  CONSTRAINT "test_case_link_attribution_channel_check" CHECK (channel = ANY (ARRAY['instagram'::text, 'facebook'::text, 'snapchat'::text, 'tiktok'::text, 'youtube'::text, 'google'::text, 'whatsapp'::text, 'website'::text, 'app'::text])),
  CONSTRAINT "test_case_link_attribution_pkey" PRIMARY KEY (case_id)
);
ALTER TABLE public."test_case_link_attribution" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_case_link_attribution" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT ON TABLE public."test_case_link_attribution" TO "service_role";

CREATE TABLE public."test_case_marketing_attribution" (
  "case_id" bigint NOT NULL,
  "channel" text NOT NULL,
  "campaign_type" text,
  "revision" integer NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_by" uuid NOT NULL,
  CONSTRAINT "test_case_marketing_attribution_campaign_type_check" CHECK (campaign_type = ANY (ARRAY['concierge'::text, 'pet_id'::text, 'other'::text])),
  CONSTRAINT "test_case_marketing_attribution_case_id_fkey" FOREIGN KEY (case_id) REFERENCES test_cases(id) ON DELETE CASCADE,
  CONSTRAINT "test_case_marketing_attribution_channel_check" CHECK (channel = ANY (ARRAY['instagram'::text, 'facebook'::text, 'snapchat'::text, 'tiktok'::text, 'youtube'::text, 'google'::text, 'whatsapp'::text, 'phone'::text, 'referral'::text, 'existing'::text, 'website'::text, 'app'::text, 'other'::text, 'unknown'::text])),
  CONSTRAINT "test_case_marketing_attribution_pkey" PRIMARY KEY (case_id),
  CONSTRAINT "test_case_marketing_attribution_revision_check" CHECK (revision > 0)
);
ALTER TABLE public."test_case_marketing_attribution" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_case_marketing_attribution" FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public."test_employee_monthly_targets" (
  "employee_id" uuid NOT NULL,
  "month" date NOT NULL,
  "amount" numeric(12,3) NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_employee_monthly_targets_amount_check" CHECK (amount >= 0::numeric AND amount <= 999999999.999),
  CONSTRAINT "test_employee_monthly_targets_employee_id_fkey" FOREIGN KEY (employee_id) REFERENCES test_employees(id) ON DELETE CASCADE,
  CONSTRAINT "test_employee_monthly_targets_month_check" CHECK (EXTRACT(day FROM month) = 1::numeric),
  CONSTRAINT "test_employee_monthly_targets_pkey" PRIMARY KEY (employee_id, month)
);
ALTER TABLE public."test_employee_monthly_targets" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_employee_monthly_targets" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_employee_monthly_targets" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_employee_monthly_targets" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "test_employee_targets_insert" ON public."test_employee_monthly_targets" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text)));
CREATE POLICY "test_employee_targets_select" ON public."test_employee_monthly_targets" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text)));
CREATE POLICY "test_employee_targets_update" ON public."test_employee_monthly_targets" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text))) WITH CHECK (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text)));
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_employee_monthly_targets" TO "service_role";
GRANT INSERT, SELECT, UPDATE ON TABLE public."test_employee_monthly_targets" TO "authenticated";

CREATE TABLE public."test_google_connections" (
  "platform" text NOT NULL,
  "secret_id" uuid NOT NULL,
  "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_google_connections_pkey" PRIMARY KEY (platform),
  CONSTRAINT "test_google_connections_platform_check" CHECK (platform = ANY (ARRAY['googleAds'::text, 'youtube'::text])),
  CONSTRAINT "test_google_connections_secret_id_key" UNIQUE (secret_id)
);
ALTER TABLE public."test_google_connections" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_google_connections" FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public."test_google_oauth_states" (
  "state_hash" text NOT NULL,
  "verifier" text NOT NULL,
  "admin_user_id" uuid NOT NULL,
  "admin_session_id" uuid NOT NULL,
  "platform" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  CONSTRAINT "test_google_oauth_states_pkey" PRIMARY KEY (state_hash),
  CONSTRAINT "test_google_oauth_states_platform_check" CHECK (platform = ANY (ARRAY['googleAds'::text, 'youtube'::text])),
  CONSTRAINT "test_google_oauth_states_state_hash_check" CHECK (state_hash ~ '^[a-f0-9]{64}$'::text),
  CONSTRAINT "test_google_oauth_states_verifier_check" CHECK (verifier ~ '^[A-Za-z0-9_-]{43,128}$'::text)
);
ALTER TABLE public."test_google_oauth_states" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_google_oauth_states" FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public."test_meta_whatsapp_metric_events" (
  "message_hash" text NOT NULL,
  "event_type" text NOT NULL,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_meta_whatsapp_metric_events_event_type_check" CHECK (event_type = ANY (ARRAY['received'::text, 'sent'::text, 'delivered'::text, 'failed'::text])),
  CONSTRAINT "test_meta_whatsapp_metric_events_message_hash_check" CHECK (message_hash ~ '^[0-9a-f]{64}$'::text),
  CONSTRAINT "test_meta_whatsapp_metric_events_pkey" PRIMARY KEY (message_hash, event_type)
);
ALTER TABLE public."test_meta_whatsapp_metric_events" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_meta_whatsapp_metric_events" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_meta_whatsapp_metric_events" TO "service_role";

CREATE TABLE public."test_meta_whatsapp_referrals" (
  "message_id" text NOT NULL,
  "ad_id" text NOT NULL,
  "received_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_meta_whatsapp_referrals_ad_id_check" CHECK (ad_id ~ '^[0-9]{1,32}$'::text),
  CONSTRAINT "test_meta_whatsapp_referrals_message_id_check" CHECK (message_id ~ '^wamid\\.[A-Za-z0-9_+/=-]{1,249}$'::text),
  CONSTRAINT "test_meta_whatsapp_referrals_pkey" PRIMARY KEY (message_id)
);
ALTER TABLE public."test_meta_whatsapp_referrals" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_meta_whatsapp_referrals" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_meta_whatsapp_referrals" TO "service_role";

CREATE TABLE public."test_monthly_targets" (
  "month" date NOT NULL,
  "amount" numeric(12,3) NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_monthly_targets_amount_check" CHECK (amount > 0::numeric AND amount <= 999999999.999),
  CONSTRAINT "test_monthly_targets_month_check" CHECK (EXTRACT(day FROM month) = 1::numeric),
  CONSTRAINT "test_monthly_targets_pkey" PRIMARY KEY (month)
);
ALTER TABLE public."test_monthly_targets" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_monthly_targets" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_monthly_targets" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_monthly_targets" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "test_monthly_targets_insert" ON public."test_monthly_targets" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text)));
CREATE POLICY "test_monthly_targets_read" ON public."test_monthly_targets" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = ANY (ARRAY['admin'::text, 'operations'::text, 'accountant'::text, 'read_only'::text]))));
CREATE POLICY "test_monthly_targets_update" ON public."test_monthly_targets" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text))) WITH CHECK (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text)));
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_monthly_targets" TO "service_role";
GRANT INSERT, SELECT, UPDATE ON TABLE public."test_monthly_targets" TO "authenticated";

CREATE TABLE public."test_pawapp_pet_id_links" (
  "pet_id" uuid NOT NULL,
  "external_pet_id" text NOT NULL,
  "owner_phone" text NOT NULL,
  "linked_by" uuid NOT NULL,
  "linked_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_pawapp_pet_id_links_external_pet_id_check" CHECK (length(external_pet_id) >= 1 AND length(external_pet_id) <= 50),
  CONSTRAINT "test_pawapp_pet_id_links_external_pet_id_key" UNIQUE (external_pet_id),
  CONSTRAINT "test_pawapp_pet_id_links_owner_phone_check" CHECK (owner_phone ~ '^\+[1-9][0-9]{8,14}$'::text),
  CONSTRAINT "test_pawapp_pet_id_links_pet_id_fkey" FOREIGN KEY (pet_id) REFERENCES test_pet_registry(id) ON DELETE CASCADE,
  CONSTRAINT "test_pawapp_pet_id_links_pkey" PRIMARY KEY (pet_id)
);
ALTER TABLE public."test_pawapp_pet_id_links" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_pawapp_pet_id_links" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT, SELECT ON TABLE public."test_pawapp_pet_id_links" TO "service_role";

CREATE TABLE public."test_snap_connection" (
  "singleton" boolean DEFAULT true NOT NULL,
  "secret_id" uuid NOT NULL,
  "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_snap_connection_pkey" PRIMARY KEY (singleton),
  CONSTRAINT "test_snap_connection_singleton_check" CHECK (singleton)
);
ALTER TABLE public."test_snap_connection" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_snap_connection" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public."test_snap_connection" TO "service_role";

CREATE TABLE public."test_snap_oauth_states" (
  "nonce" uuid DEFAULT gen_random_uuid() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  CONSTRAINT "test_snap_oauth_states_pkey" PRIMARY KEY (nonce)
);
ALTER TABLE public."test_snap_oauth_states" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_snap_oauth_states" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public."test_snap_oauth_states" TO "service_role";

CREATE TABLE public."test_tiktok_connection" (
  "singleton" boolean DEFAULT true NOT NULL,
  "secret_id" uuid NOT NULL,
  "advertiser_ids" text[] NOT NULL,
  "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_tiktok_connection_advertiser_ids_check" CHECK (cardinality(advertiser_ids) > 0),
  CONSTRAINT "test_tiktok_connection_pkey" PRIMARY KEY (singleton),
  CONSTRAINT "test_tiktok_connection_singleton_check" CHECK (singleton)
);
ALTER TABLE public."test_tiktok_connection" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_tiktok_connection" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_tiktok_connection" TO "service_role";
GRANT SELECT ("advertiser_ids") ON TABLE public."test_tiktok_connection" TO "service_role";
GRANT SELECT ("connected_at") ON TABLE public."test_tiktok_connection" TO "service_role";

CREATE TABLE public."test_tiktok_invites" (
  "nonce" uuid DEFAULT gen_random_uuid() NOT NULL,
  "advertiser_id" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  CONSTRAINT "test_tiktok_invites_advertiser_id_check" CHECK (advertiser_id ~ '^[0-9]{5,32}$'::text),
  CONSTRAINT "test_tiktok_invites_pkey" PRIMARY KEY (nonce)
);
ALTER TABLE public."test_tiktok_invites" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_tiktok_invites" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public."test_tiktok_invites" TO "service_role";

CREATE TABLE public."test_tiktok_oauth_states" (
  "admin_id" uuid NOT NULL,
  "nonce" uuid NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "session_id" uuid,
  CONSTRAINT "test_tiktok_oauth_states_admin_id_fkey" FOREIGN KEY (admin_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT "test_tiktok_oauth_states_nonce_key" UNIQUE (nonce),
  CONSTRAINT "test_tiktok_oauth_states_pkey" PRIMARY KEY (admin_id)
);
ALTER TABLE public."test_tiktok_oauth_states" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_tiktok_oauth_states" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_tiktok_oauth_states" TO "service_role";

-- No durable writes during a rehearsal.

-- Source section: finance (2cb8ddf1cdbe3049f8fa1504f9135146b3dbf339)
-- DRAFT / isolated schema rehearsal only. DO NOT APPLY TO LIVE.
-- Requires reviewed auth and 14-table rehearsal. No function calls or data import.

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = public, pg_catalog;

CREATE OR REPLACE FUNCTION public.test_finance_action(p_case_id bigint, p_component text, p_action text, p_request_id uuid, p_data jsonb DEFAULT '{}'::jsonb, p_revision integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c public.test_cases%rowtype;prev public.test_finance_events%rowtype;total numeric;paw numeric;vendor numeric;paid numeric;transferred numeric;received numeric;flag boolean;route text;a numeric;paid_date date;entry jsonb;
BEGIN
IF p_action IN ('provider_paid','commission_received') THEN
       IF public.test_finance_role(false) NOT IN ('admin','operations','accountant') THEN
         RAISE EXCEPTION 'Only authorized staff may record settlement' USING ERRCODE='42501';
       END IF;
     ELSE
       PERFORM public.test_finance_role(true);
     END IF;
IF p_request_id IS NULL OR p_component NOT IN ('main','transport') OR p_action NOT IN ('client_paid','provider_paid','commission_received','confirm_transport_unpaid') THEN RAISE EXCEPTION 'Invalid finance action';END IF;
IF p_action IN ('provider_paid','commission_received') THEN
     IF nullif(trim(coalesce(p_data->>'method','')) ,'') IS NULL
       OR nullif(trim(coalesce(p_data->>'reference','')),'') IS NULL
       OR nullif(trim(coalesce(p_data->>'date','')),'') IS NULL THEN
       RAISE EXCEPTION 'Actual transfer date, method and receipt reference required';
     END IF;
     IF (p_data->>'date')::date > (now() at time zone 'Asia/Kuwait')::date THEN
       RAISE EXCEPTION 'Future transfer date not allowed';
     END IF;
   END IF;
   SELECT * INTO c FROM public.test_cases WHERE id=p_case_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Case not found';END IF;
entry:=jsonb_build_object('data',p_data,'component',p_component,'action',p_action,'case_id',p_case_id);SELECT * INTO prev FROM public.test_finance_events WHERE request_id=p_request_id;
IF FOUND THEN IF prev.payload<>entry THEN RAISE EXCEPTION 'Request ID already used for a different operation';END IF;RETURN jsonb_build_object('case_id',c.id,'revision',c.finance_revision,'duplicate',true);END IF;
IF p_revision IS NOT NULL AND c.finance_revision<>p_revision THEN RAISE EXCEPTION 'Case changed. Refresh and review before saving';END IF;
IF c.workflow_status='cancelled' THEN RAISE EXCEPTION 'Cancelled case requires financial review';END IF;
IF p_component='main' THEN total:=c.total_amount;paw:=c.pawapp_amount;vendor:=c.provider_amount;flag:=c.client_paid;route:=c.client_paid_to;received:=c.pawapp_received_from_provider;
ELSE total:=c.transport_total_amount;paw:=c.transport_pawapp_amount;vendor:=c.transport_provider_amount;flag:=c.transport_client_paid;route:=c.transport_client_paid_to;received:=c.transport_pawapp_received_from_provider;IF c.transport_provider_id IS NULL OR total<=0 THEN RAISE EXCEPTION 'Transport provider and price are required';END IF;END IF;
SELECT coalesce(sum(amount),0) INTO paid FROM public.test_client_payments WHERE case_id=c.id AND component=p_component;SELECT coalesce(sum(amount),0) INTO transferred FROM public.test_settlements WHERE case_id=c.id AND component=p_component;
paid_date:=coalesce(nullif(p_data->>'date','')::date,current_date);
IF p_action='confirm_transport_unpaid' THEN IF p_component<>'transport' OR paid>0 OR flag=true THEN RAISE EXCEPTION 'Cannot mark received money unpaid';END IF;UPDATE public.test_cases SET transport_client_paid=false,transport_client_paid_to=NULL WHERE id=c.id;a:=0;
ELSIF p_action='client_paid' THEN
 IF total<=0 THEN RAISE EXCEPTION 'Set the service price first';END IF;
 IF coalesce(p_data->>'recipient','') NOT IN ('pawapp','provider') THEN RAISE EXCEPTION 'Choose who received the client payment';END IF;
 IF paid>total THEN RAISE EXCEPTION 'Recorded payments exceed total; review required';END IF;
 IF route IS NOT NULL AND route<>(p_data->>'recipient') AND (paid>0 OR flag=true OR transferred>0 OR received>0) THEN RAISE EXCEPTION 'Cannot change a paid transaction recipient';END IF;
 IF (p_data->>'recipient')='provider' AND transferred>0 THEN RAISE EXCEPTION 'Provider already received a payout; review payment route';END IF;
 IF paid_date>(now() at time zone 'Asia/Kuwait')::date THEN RAISE EXCEPTION 'Future payment date not allowed';END IF;
 IF p_component='main' THEN
   IF flag IS TRUE AND paid=0 THEN
     IF nullif(p_data->>'amount','') IS NOT NULL THEN RAISE EXCEPTION 'Historical paid status requires review; do not record another receipt';END IF;
     a:=0; -- Confirm recipient only, never invent a historic receipt.
     UPDATE public.test_cases SET client_paid_to=p_data->>'recipient',client_due_date=NULL WHERE id=c.id;
   ELSE
     a:=greatest(total-paid,0);
     IF nullif(p_data->>'amount','') IS NOT NULL THEN
       a:=(p_data->>'amount')::numeric;
       IF a::text IN ('NaN','Infinity','-Infinity') OR a<>round(a,3) OR a<=0 OR a>total-paid THEN RAISE EXCEPTION 'Invalid client payment amount';END IF;
     END IF;
     IF a>0 AND nullif(trim(coalesce(p_data->>'method','')),'') IS NULL AND p_data ? 'amount' THEN RAISE EXCEPTION 'Payment method required';END IF;
     IF paid+a<total THEN
       IF nullif(p_data->>'next_due_date','') IS NULL THEN RAISE EXCEPTION 'Next payment date required';END IF;
       IF (p_data->>'next_due_date')::date<(now() at time zone 'Asia/Kuwait')::date THEN RAISE EXCEPTION 'Next payment date cannot be in the past';END IF;
     END IF;
     IF a>0 THEN INSERT INTO public.test_client_payments(case_id,component,amount,paid_at,method,note) VALUES(c.id,p_component,a,paid_date,p_data->>'method','LIVE finance receipt '||p_request_id||coalesce(' | '||nullif(trim(p_data->>'reference'),''),''));END IF;
     UPDATE public.test_cases SET client_paid=(paid+a>=total),client_paid_to=p_data->>'recipient',
       client_due_date=CASE WHEN paid+a>=total THEN NULL ELSE (p_data->>'next_due_date')::date END,
       payment_method=coalesce(nullif(p_data->>'method',''),payment_method) WHERE id=c.id;
   END IF;
 ELSE
   IF nullif(p_data->>'amount','') IS NOT NULL OR nullif(p_data->>'next_due_date','') IS NOT NULL THEN RAISE EXCEPTION 'Partial payments are available for the main service only';END IF;
   a:=greatest(total-paid,0);
   IF a>0 THEN INSERT INTO public.test_client_payments(case_id,component,amount,paid_at,method,note) VALUES(c.id,p_component,a,paid_date,p_data->>'method','LIVE finance receipt '||p_request_id);END IF;
   UPDATE public.test_cases SET transport_client_paid=true,transport_client_paid_to=p_data->>'recipient' WHERE id=c.id;
 END IF;
ELSIF p_action='provider_paid' THEN IF NOT coalesce(flag,false) OR route IS DISTINCT FROM 'pawapp' THEN RAISE EXCEPTION 'Client must have paid PawApp before provider payout';END IF;a:=round(coalesce(nullif(p_data->>'amount','')::numeric,vendor-transferred),3);IF a::text IN ('NaN','Infinity','-Infinity') OR a<=0 OR a>vendor-transferred THEN RAISE EXCEPTION 'Invalid amount or provider already settled';END IF;INSERT INTO public.test_settlements(case_id,component,amount,paid_at,method,reference) VALUES(c.id,p_component,a,paid_date,p_data->>'method',coalesce(p_data->>'reference',p_request_id::text));UPDATE public.test_cases SET finance_revision=finance_revision WHERE id=c.id;
ELSE IF NOT coalesce(flag,false) OR route IS DISTINCT FROM 'provider' OR transferred>0 THEN RAISE EXCEPTION 'Confirm direct provider receipt first; conflicting payout needs review';END IF;a:=round(coalesce(nullif(p_data->>'amount','')::numeric,paw-received),3);IF a::text IN ('NaN','Infinity','-Infinity') OR a<=0 OR a>paw-received THEN RAISE EXCEPTION 'Invalid commission amount or already received';END IF;IF p_component='main' THEN UPDATE public.test_cases SET pawapp_received_from_provider=received+a WHERE id=c.id;ELSE UPDATE public.test_cases SET transport_pawapp_received_from_provider=received+a WHERE id=c.id;END IF;END IF;
INSERT INTO public.test_finance_events(request_id,case_id,component,action,amount,actor_id,payload) VALUES(p_request_id,c.id,p_component,p_action,a,auth.uid(),entry);RETURN jsonb_build_object('case_id',c.id,'revision',(SELECT finance_revision FROM public.test_cases WHERE id=c.id),'duplicate',false);
END $function$
;
REVOKE ALL ON FUNCTION public.test_finance_action(p_case_id bigint, p_component text, p_action text, p_request_id uuid, p_data jsonb, p_revision integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_finance_action(p_case_id bigint, p_component text, p_action text, p_request_id uuid, p_data jsonb, p_revision integer) TO "authenticated";
GRANT EXECUTE ON FUNCTION public.test_finance_action(p_case_id bigint, p_component text, p_action text, p_request_id uuid, p_data jsonb, p_revision integer) TO "service_role";

CREATE OR REPLACE FUNCTION public.test_finance_sync_workflow()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c public.test_cases%rowtype;mp numeric;tp numeric;ms numeric;ts numeric;ok_main boolean;ok_transport boolean;target text;
BEGIN
 IF pg_trigger_depth()>1 THEN RETURN new; END IF;
 IF TG_OP='UPDATE' AND new.workflow_status IS DISTINCT FROM old.workflow_status AND new.workflow_status='cancelled' THEN
   IF coalesce(old.client_paid,false) OR coalesce(old.transport_client_paid,false) OR coalesce(old.pawapp_received_from_provider,0)>0 OR coalesce(old.transport_pawapp_received_from_provider,0)>0 OR EXISTS (SELECT 1 FROM public.test_client_payments WHERE case_id=new.id AND amount>0) OR EXISTS (SELECT 1 FROM public.test_settlements WHERE case_id=new.id AND amount>0) THEN
     RAISE EXCEPTION 'Cannot cancel a booking with recorded payments or settlements; financial review required';
   END IF;
   RETURN new;
 END IF;
 IF new.workflow_status NOT IN ('appointment_completed','payment_completed','closed') THEN RETURN new; END IF;
 IF new.workflow_status='closed' THEN
   IF TG_OP='INSERT' THEN RETURN new; END IF;
   IF old.workflow_status='closed' THEN RETURN new; END IF;
 END IF;
 SELECT * INTO c FROM public.test_cases WHERE id=new.id;
 SELECT coalesce(sum(amount) FILTER(WHERE component='main'),0),coalesce(sum(amount) FILTER(WHERE component='transport'),0) INTO mp,tp FROM public.test_client_payments WHERE case_id=c.id;
 SELECT coalesce(sum(amount) FILTER(WHERE component='main'),0),coalesce(sum(amount) FILTER(WHERE component='transport'),0) INTO ms,ts FROM public.test_settlements WHERE case_id=c.id;
 ok_main:=c.total_amount>0 AND c.client_paid AND (mp=0 OR mp=c.total_amount) AND ((c.client_paid_to='pawapp' AND ms=c.provider_amount AND c.pawapp_received_from_provider=0) OR (c.client_paid_to='provider' AND ms=0 AND c.pawapp_received_from_provider=c.pawapp_amount));
 ok_transport:=c.transport_total_amount=0 OR (c.transport_provider_id IS NOT NULL AND c.transport_client_paid=true AND (tp=0 OR tp=c.transport_total_amount) AND ((c.transport_client_paid_to='pawapp' AND ts=c.transport_provider_amount AND c.transport_pawapp_received_from_provider=0) OR (c.transport_client_paid_to='provider' AND ts=0 AND c.transport_pawapp_received_from_provider=c.transport_pawapp_amount)));
 IF new.workflow_status='closed' THEN
   IF old.workflow_status IS DISTINCT FROM 'payment_completed' OR NOT (coalesce(ok_main,false) AND coalesce(ok_transport,false)) THEN
     RAISE EXCEPTION 'Complete service and all payments and settlements before closing the booking';
   END IF;
   RETURN new;
 END IF;
 target:=CASE WHEN coalesce(ok_main,false) AND coalesce(ok_transport,false) THEN 'payment_completed' ELSE 'appointment_completed' END;
 IF c.workflow_status<>target THEN UPDATE public.test_cases SET workflow_status=target WHERE id=c.id;END IF;
 RETURN new;
END $function$
;
REVOKE ALL ON FUNCTION public.test_finance_sync_workflow() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_finance_sync_workflow() TO "service_role";

CREATE OR REPLACE FUNCTION public.test_confirm_provider_period_settlement(p_provider uuid, p_from date, p_to date, p_direction text, p_method text, p_reference text, p_paid_at date, p_expected numeric)
 RETURNS test_provider_period_settlements
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare role_name text; c record; amount_due numeric(14,3):=0; component_due numeric(14,3); ids bigint[]:='{}'; outrow public.test_provider_period_settlements; recipient text; a numeric; received numeric; paid numeric; already numeric;
begin
 role_name:=public.test_finance_role(false);
 if role_name not in ('admin','operations','accountant') then raise exception 'Accounting or admin required';end if;
 if p_provider is null or p_from is null or p_to is null or p_to<p_from or p_direction not in ('pawapp_to_provider','provider_to_pawapp') or coalesce(trim(p_method),'')='' or nullif(trim(coalesce(p_reference,'')),'') is null or p_paid_at is null or p_paid_at>(now() at time zone 'Asia/Kuwait')::date or p_expected is null or p_expected<=0 then raise exception 'Invalid settlement details';end if;
 if exists(select 1 from public.test_provider_period_settlements s where s.provider_id=p_provider and s.direction=p_direction and daterange(s.period_from,s.period_to,'[]') && daterange(p_from,p_to,'[]')) then raise exception 'Overlapping approved period';end if;
 recipient:=case when p_direction='pawapp_to_provider' then 'pawapp' else 'provider' end;
 for c in select * from public.test_cases where (provider_id=p_provider or transport_provider_id=p_provider) and service_date between p_from and p_to order by id for update loop
   if c.workflow_status='cancelled' then raise exception 'Cancelled case needs review: %',c.id;end if;
   if c.provider_id=p_provider and c.client_paid=true and coalesce(c.client_paid_to,'') not in ('pawapp','provider') then raise exception 'Missing recipient on case %',c.id;end if;
   if c.transport_provider_id=p_provider and c.transport_client_paid=true and coalesce(c.transport_client_paid_to,'') not in ('pawapp','provider') then raise exception 'Missing transport recipient on case %',c.id;end if;
   if c.provider_id=p_provider and c.client_paid=true and c.client_paid_to=recipient then
     if p_direction='pawapp_to_provider' then
       select coalesce(sum(amount),0) into already from public.test_settlements where case_id=c.id and component='main';
       component_due:=greatest(0,coalesce(c.provider_amount,0)-already);
     else component_due:=greatest(0,coalesce(c.pawapp_amount,0)-coalesce(c.pawapp_received_from_provider,0));end if;
     if component_due>0 then amount_due:=amount_due+component_due;ids:=array_append(ids,c.id);end if;
   end if;
   if c.transport_provider_id=p_provider and c.transport_client_paid=true and c.transport_client_paid_to=recipient then
     if p_direction='pawapp_to_provider' then
       select coalesce(sum(amount),0) into already from public.test_settlements where case_id=c.id and component='transport';
       component_due:=greatest(0,coalesce(c.transport_provider_amount,0)-already);
     else component_due:=greatest(0,coalesce(c.transport_pawapp_amount,0)-coalesce(c.transport_pawapp_received_from_provider,0));end if;
     if component_due>0 then amount_due:=amount_due+component_due;ids:=array_append(ids,c.id);end if;
   end if;
 end loop;
 if amount_due<>p_expected then raise exception 'Expected % but outstanding is %. Refresh first',p_expected,amount_due;end if;
 insert into public.test_provider_period_settlements(provider_id,period_from,period_to,direction,amount,case_ids,method,reference,paid_at,approved_by)
 values(p_provider,p_from,p_to,p_direction,amount_due,ids,p_method,p_reference,p_paid_at,auth.uid()) returning * into outrow;
 for c in select * from public.test_cases where (provider_id=p_provider or transport_provider_id=p_provider) and service_date between p_from and p_to order by id for update loop
   if c.provider_id=p_provider and c.client_paid=true and c.client_paid_to=recipient then
     if p_direction='pawapp_to_provider' then
       select coalesce(sum(amount),0) into already from public.test_settlements where case_id=c.id and component='main';
       a:=greatest(0,coalesce(c.provider_amount,0)-already);
       if a>0 then insert into public.test_settlements(case_id,component,amount,paid_at,method,reference) values(c.id,'main',a,p_paid_at,p_method,coalesce(p_reference,outrow.id::text));end if;
     else a:=greatest(0,coalesce(c.pawapp_amount,0)-coalesce(c.pawapp_received_from_provider,0));
       if a>0 then update public.test_cases set pawapp_received_from_provider=coalesce(pawapp_received_from_provider,0)+a where id=c.id;end if;
     end if;
     if a>0 then insert into public.test_finance_events(request_id,case_id,component,action,amount,actor_id,payload) values(gen_random_uuid(),c.id,'main',case when p_direction='pawapp_to_provider' then 'provider_paid' else 'commission_received' end,a,auth.uid(),jsonb_build_object('period_settlement_id',outrow.id,'direction',p_direction,'date',p_paid_at,'method',p_method,'reference',p_reference));end if;
   end if;
   if c.transport_provider_id=p_provider and c.transport_client_paid=true and c.transport_client_paid_to=recipient then
     if p_direction='pawapp_to_provider' then
       select coalesce(sum(amount),0) into already from public.test_settlements where case_id=c.id and component='transport';
       a:=greatest(0,coalesce(c.transport_provider_amount,0)-already);
       if a>0 then insert into public.test_settlements(case_id,component,amount,paid_at,method,reference) values(c.id,'transport',a,p_paid_at,p_method,coalesce(p_reference,outrow.id::text));end if;
     else a:=greatest(0,coalesce(c.transport_pawapp_amount,0)-coalesce(c.transport_pawapp_received_from_provider,0));
       if a>0 then update public.test_cases set transport_pawapp_received_from_provider=coalesce(transport_pawapp_received_from_provider,0)+a where id=c.id;end if;
     end if;
     if a>0 then insert into public.test_finance_events(request_id,case_id,component,action,amount,actor_id,payload) values(gen_random_uuid(),c.id,'transport',case when p_direction='pawapp_to_provider' then 'provider_paid' else 'commission_received' end,a,auth.uid(),jsonb_build_object('period_settlement_id',outrow.id,'direction',p_direction,'date',p_paid_at,'method',p_method,'reference',p_reference));end if;
   end if;
 end loop;
 -- Individual payouts refresh the case; period payouts must do the same
 -- after all main and transport settlement rows have been recorded.
 if p_direction='pawapp_to_provider' then
   update public.test_cases
      set finance_revision=finance_revision
    where id=any(ids)
      and workflow_status in ('appointment_completed','payment_completed');
 end if;
 return outrow;
end $function$
;
REVOKE ALL ON FUNCTION public.test_confirm_provider_period_settlement(p_provider uuid, p_from date, p_to date, p_direction text, p_method text, p_reference text, p_paid_at date, p_expected numeric) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_confirm_provider_period_settlement(p_provider uuid, p_from date, p_to date, p_direction text, p_method text, p_reference text, p_paid_at date, p_expected numeric) TO "authenticated";
GRANT EXECUTE ON FUNCTION public.test_confirm_provider_period_settlement(p_provider uuid, p_from date, p_to date, p_direction text, p_method text, p_reference text, p_paid_at date, p_expected numeric) TO "service_role";

-- Intentionally no persistent changes.

-- Source section: reporting (ca2ac6578d184b9b4366bbd2bd0f821134c44f69)
-- DRAFT / isolated schema rehearsal only. DO NOT APPLY TO LIVE.
-- Requires reviewed auth and 14-table rehearsal. No function calls or data import.

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = public, pg_catalog;

CREATE OR REPLACE FUNCTION public.test_marketing_summary(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_grouped boolean DEFAULT false, p_source text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
IF NOT public.can_test_manage_marketing() THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE='42501'; END IF;
IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>p_to THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='22023'; END IF;
IF p_source IS NOT NULL AND p_source NOT IN ('','social','internal','manual','excel','tiktok','instagram','facebook','snapchat','youtube','whatsapp','phone','form','google','referral','existing','unknown') THEN RAISE EXCEPTION 'Invalid source' USING ERRCODE='22023'; END IF;
WITH src AS (
SELECT c.id,c.workflow_status,
CASE regexp_replace(lower(trim(coalesce(c.source,''))),'[\s_-]+','','g')
WHEN 'tiktok' THEN 'tiktok' WHEN 'تيكتوك' THEN 'tiktok'
WHEN 'instagram' THEN 'instagram' WHEN 'انستقرام' THEN 'instagram' WHEN 'إنستغرام' THEN 'instagram' WHEN 'إنستقرام' THEN 'instagram'
WHEN 'facebook' THEN 'facebook' WHEN 'فيسبوك' THEN 'facebook'
WHEN 'snapchat' THEN 'snapchat' WHEN 'سنابشات' THEN 'snapchat'
WHEN 'youtube' THEN 'youtube' WHEN 'يوتيوب' THEN 'youtube'
WHEN 'whatsapp' THEN 'whatsapp' WHEN 'whatsappquick' THEN 'whatsapp' WHEN 'واتساب' THEN 'whatsapp' WHEN 'واتسآب' THEN 'whatsapp'
WHEN 'phonecall' THEN 'phone' WHEN 'استشارههاتفيه' THEN 'phone' WHEN 'استشارةهاتفية' THEN 'phone'
WHEN 'manualtest' THEN 'manual' WHEN 'manual' THEN 'manual' WHEN 'historicalexcel' THEN 'excel'
WHEN 'referral' THEN 'referral' WHEN 'توصية' THEN 'referral' WHEN 'existingcustomer' THEN 'existing'
WHEN 'google' THEN 'google' WHEN 'googleads' THEN 'google' WHEN 'bookingform' THEN 'form' WHEN 'bookingformtest' THEN 'form' WHEN 'petinfo' THEN 'form' WHEN 'petinformationform' THEN 'form' WHEN 'template' THEN 'form' ELSE 'unknown' END AS channel,
regexp_replace(regexp_replace(regexp_replace(translate(normalize(coalesce(c.client_phone,''),NFKC),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'[^0-9+]','','g'),'^\+',''),'^00','') AS phone0,
c.total_amount,c.pawapp_amount,c.client_paid,c.client_paid_to,c.pawapp_received_from_provider,
c.transport_total_amount,c.transport_pawapp_amount,c.transport_client_paid,c.transport_client_paid_to,c.transport_pawapp_received_from_provider,c.transport_provider_id
FROM public.test_cases c
WHERE c.workflow_status IS DISTINCT FROM 'cancelled' AND (p_from IS NULL OR c.service_date>=p_from) AND (p_to IS NULL OR c.service_date<=p_to)
), normalized AS (
SELECT s.*,CASE WHEN p_grouped AND channel IN ('tiktok','instagram','facebook','snapchat','youtube') THEN 'social' WHEN p_grouped AND channel IN ('manual','excel') THEN 'internal' ELSE channel END AS bucket FROM src s
), chosen AS (
SELECT n.*,CASE WHEN phone0~'^[0-9]{8}$' THEN '965'||phone0 WHEN phone0~'^[0-9]{9,15}$' THEN phone0 ELSE NULL END AS phone
FROM normalized n WHERE coalesce(p_source,'')='' OR bucket=p_source
), amounts AS (
SELECT c.id,c.bucket,c.phone,c.workflow_status,
sum(round(coalesce(x.total,0)*1000)) AS total,
sum(round(coalesce(x.fee,0)*1000)) AS fee,
sum(CASE WHEN ((coalesce(x.total,0)>0 AND (CASE WHEN coalesce(x.recorded,0)>0 THEN x.recorded WHEN x.paid_flag IS TRUE THEN x.total ELSE 0 END)>=x.total) OR (x.total IS NULL AND x.paid_flag IS TRUE)) THEN CASE WHEN x.route='pawapp' THEN round(coalesce(x.fee,0)*1000) WHEN x.route='provider' THEN round(coalesce(x.received,0)*1000) ELSE 0 END ELSE 0 END) AS collected
FROM chosen c CROSS JOIN LATERAL (
SELECT c.total_amount AS total,c.pawapp_amount AS fee,c.client_paid AS paid_flag,c.client_paid_to AS route,c.pawapp_received_from_provider AS received,(SELECT sum(round(p.amount*1000))/1000 FROM public.test_client_payments p WHERE p.case_id=c.id AND p.component='main') AS recorded
UNION ALL
SELECT c.transport_total_amount,c.transport_pawapp_amount,c.transport_client_paid,c.transport_client_paid_to,c.transport_pawapp_received_from_provider,(SELECT sum(round(p.amount*1000))/1000 FROM public.test_client_payments p WHERE p.case_id=c.id AND p.component='transport') WHERE coalesce(c.transport_total_amount,0)>0 OR c.transport_provider_id IS NOT NULL
) x GROUP BY c.id,c.bucket,c.phone,c.workflow_status
), groups AS (
SELECT bucket, grouping(bucket) AS all_group,count(*) AS cases,count(*) FILTER(WHERE workflow_status IN ('appointment_completed','payment_completed','closed')) AS completed,count(DISTINCT phone) AS phones,coalesce(sum(total),0) AS total,coalesce(sum(fee),0) AS fee,coalesce(sum(collected),0) AS collected FROM amounts GROUP BY GROUPING SETS ((bucket),())
)
SELECT jsonb_build_object('cases',g.cases,'completed',g.completed,'phones',g.phones,'total',g.total::text,'fee',g.fee::text,'collected',g.collected::text,'groups',coalesce((SELECT jsonb_agg(jsonb_build_object('key',x.bucket,'cases',x.cases,'completed',x.completed,'phones',x.phones,'total',x.total::text,'fee',x.fee::text,'collected',x.collected::text) ORDER BY x.cases DESC,x.bucket) FROM groups x WHERE x.all_group=0),'[]'::jsonb)) INTO result FROM groups g WHERE g.all_group=1;
RETURN result;
END $function$
;
REVOKE ALL ON FUNCTION public.test_marketing_summary(p_from date, p_to date, p_grouped boolean, p_source text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_marketing_summary(p_from date, p_to date, p_grouped boolean, p_source text) TO "authenticated";
GRANT EXECUTE ON FUNCTION public.test_marketing_summary(p_from date, p_to date, p_grouped boolean, p_source text) TO "service_role";

CREATE OR REPLACE FUNCTION public.test_campaign_summary(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
IF public.can_test_manage_marketing() IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE='42501'; END IF;
IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>p_to THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='22023'; END IF;
WITH src AS (SELECT c.id,c.workflow_status,coalesce(a.channel,CASE regexp_replace(lower(trim(normalize(coalesce(c.source,''),NFKC))),'[[:space:]_-]+','','g') WHEN 'instagram' THEN 'instagram' WHEN 'انستقرام' THEN 'instagram' WHEN 'إنستغرام' THEN 'instagram' WHEN 'إنستقرام' THEN 'instagram' WHEN 'انستغرام' THEN 'instagram' WHEN 'facebook' THEN 'facebook' WHEN 'فيسبوك' THEN 'facebook' WHEN 'snapchat' THEN 'snapchat' WHEN 'سنابشات' THEN 'snapchat' WHEN 'tiktok' THEN 'tiktok' WHEN 'تيكتوك' THEN 'tiktok' WHEN 'youtube' THEN 'youtube' WHEN 'يوتيوب' THEN 'youtube' WHEN 'google' THEN 'google' WHEN 'googleads' THEN 'google' WHEN 'whatsapp' THEN 'whatsapp' WHEN 'whatsappquick' THEN 'whatsapp' WHEN 'واتساب' THEN 'whatsapp' WHEN 'واتسآب' THEN 'whatsapp' WHEN 'phonecall' THEN 'phone' WHEN 'استشارههاتفيه' THEN 'phone' WHEN 'استشارةهاتفية' THEN 'phone' WHEN 'referral' THEN 'referral' WHEN 'توصية' THEN 'referral' WHEN 'existingcustomer' THEN 'existing' WHEN 'website' THEN 'website' WHEN 'app' THEN 'app' ELSE 'unknown' END) AS channel,coalesce(a.campaign_type,'unassigned') AS campaign,(a.case_id IS NOT NULL) AS manual_recorded,translate(normalize(coalesce(c.client_phone,''),NFKC),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') AS phone0 FROM public.test_cases c LEFT JOIN public.test_case_marketing_attribution a ON a.case_id=c.id WHERE c.workflow_status IS DISTINCT FROM 'cancelled' AND (p_from IS NULL OR c.service_date>=p_from) AND (p_to IS NULL OR c.service_date<=p_to)), clean AS (SELECT s.*,CASE WHEN phone0~'^[+0-9[:space:]().-]+$' THEN regexp_replace(regexp_replace(regexp_replace(phone0,'[[:space:]().-]','','g'),'^\+',''),'^00','') ELSE '' END AS p FROM src s), normalized AS (SELECT id,workflow_status,channel,campaign,manual_recorded,CASE WHEN p~'^[0-9]{8}$' THEN '965'||p WHEN p~'^[0-9]{9,15}$' THEN p ELSE NULL END AS phone FROM clean), grouped AS (SELECT campaign,channel,grouping(campaign,channel) AS kind,count(*) AS bookings,count(*) FILTER(WHERE workflow_status IN ('appointment_completed','payment_completed','closed')) AS completed,count(DISTINCT phone) AS phones,count(*) FILTER(WHERE manual_recorded) AS manual_count,count(*) FILTER(WHERE campaign<>'unassigned') AS assigned,count(*) FILTER(WHERE channel='unknown') AS unknown_channel FROM normalized GROUP BY GROUPING SETS ((),(campaign),(channel),(campaign,channel))) SELECT jsonb_build_object('bookings',g.bookings,'completed',g.completed,'phones',g.phones,'manualCount',g.manual_count,'assigned',g.assigned,'unknownChannel',g.unknown_channel,'campaigns',coalesce((SELECT jsonb_agg(jsonb_build_object('key',x.campaign,'bookings',x.bookings,'completed',x.completed,'phones',x.phones) ORDER BY x.campaign) FROM grouped x WHERE x.kind=1),'[]'::jsonb),'channels',coalesce((SELECT jsonb_agg(jsonb_build_object('key',x.channel,'bookings',x.bookings,'completed',x.completed,'phones',x.phones) ORDER BY x.bookings DESC,x.channel) FROM grouped x WHERE x.kind=2),'[]'::jsonb),'breakdown',coalesce((SELECT jsonb_agg(jsonb_build_object('campaign',x.campaign,'channel',x.channel,'bookings',x.bookings,'completed',x.completed,'phones',x.phones) ORDER BY x.campaign,x.channel) FROM grouped x WHERE x.kind=0),'[]'::jsonb)) INTO result FROM grouped g WHERE g.kind=3;
RETURN result;
END;
$function$
;
REVOKE ALL ON FUNCTION public.test_campaign_summary(p_from date, p_to date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_campaign_summary(p_from date, p_to date) TO "authenticated";

CREATE OR REPLACE FUNCTION public.test_campaign_summary_v2(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
IF public.can_test_manage_marketing() IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE='42501'; END IF;
IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>p_to THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='22023'; END IF;
WITH src AS (SELECT c.id,c.workflow_status,coalesce(a.channel,b.channel,CASE regexp_replace(lower(trim(normalize(coalesce(c.source,''),NFKC))),'[[:space:]_-]+','','g') WHEN 'instagram' THEN 'instagram' WHEN 'انستقرام' THEN 'instagram' WHEN 'إنستغرام' THEN 'instagram' WHEN 'إنستقرام' THEN 'instagram' WHEN 'انستغرام' THEN 'instagram' WHEN 'facebook' THEN 'facebook' WHEN 'فيسبوك' THEN 'facebook' WHEN 'snapchat' THEN 'snapchat' WHEN 'سنابشات' THEN 'snapchat' WHEN 'tiktok' THEN 'tiktok' WHEN 'تيكتوك' THEN 'tiktok' WHEN 'youtube' THEN 'youtube' WHEN 'يوتيوب' THEN 'youtube' WHEN 'google' THEN 'google' WHEN 'googleads' THEN 'google' WHEN 'whatsapp' THEN 'whatsapp' WHEN 'whatsappquick' THEN 'whatsapp' WHEN 'واتساب' THEN 'whatsapp' WHEN 'واتسآب' THEN 'whatsapp' WHEN 'phonecall' THEN 'phone' WHEN 'استشارههاتفيه' THEN 'phone' WHEN 'استشارةهاتفية' THEN 'phone' WHEN 'referral' THEN 'referral' WHEN 'توصية' THEN 'referral' WHEN 'existingcustomer' THEN 'existing' WHEN 'website' THEN 'website' WHEN 'app' THEN 'app' ELSE 'unknown' END) AS channel,coalesce(CASE WHEN a.case_id IS NOT NULL THEN a.campaign_type ELSE b.campaign_type END,'unassigned') AS campaign,(a.case_id IS NOT NULL) AS manual_recorded,(a.case_id IS NULL AND b.case_id IS NOT NULL) AS link_recorded,translate(normalize(coalesce(c.client_phone,''),NFKC),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') AS phone0 FROM public.test_cases c LEFT JOIN public.test_case_marketing_attribution a ON a.case_id=c.id LEFT JOIN public.test_case_link_attribution b ON b.case_id=c.id WHERE c.workflow_status IS DISTINCT FROM 'cancelled' AND (p_from IS NULL OR c.service_date>=p_from) AND (p_to IS NULL OR c.service_date<=p_to)), clean AS (SELECT s.*,CASE WHEN phone0~'^[+0-9[:space:]().-]+$' THEN regexp_replace(regexp_replace(regexp_replace(phone0,'[[:space:]().-]','','g'),'^\+',''),'^00','') ELSE '' END AS p FROM src s), normalized AS (SELECT id,workflow_status,channel,campaign,manual_recorded,link_recorded,CASE WHEN p~'^[0-9]{8}$' THEN '965'||p WHEN p~'^[0-9]{9,15}$' THEN p ELSE NULL END AS phone FROM clean), grouped AS (SELECT campaign,channel,grouping(campaign,channel) AS kind,count(*) AS bookings,count(*) FILTER(WHERE workflow_status IN ('appointment_completed','payment_completed','closed')) AS completed,count(DISTINCT phone) AS phones,count(*) FILTER(WHERE manual_recorded) AS manual_count,count(*) FILTER(WHERE link_recorded) AS link_count,count(*) FILTER(WHERE campaign<>'unassigned') AS assigned,count(*) FILTER(WHERE channel='unknown') AS unknown_channel FROM normalized GROUP BY GROUPING SETS ((),(campaign),(channel),(campaign,channel))) SELECT jsonb_build_object('bookings',g.bookings,'completed',g.completed,'phones',g.phones,'manualCount',g.manual_count,'linkRecordedCount',g.link_count,'recordedCount',g.manual_count+g.link_count,'assigned',g.assigned,'unknownChannel',g.unknown_channel,'campaigns',coalesce((SELECT jsonb_agg(jsonb_build_object('key',x.campaign,'bookings',x.bookings,'completed',x.completed,'phones',x.phones) ORDER BY x.campaign) FROM grouped x WHERE x.kind=1),'[]'::jsonb),'channels',coalesce((SELECT jsonb_agg(jsonb_build_object('key',x.channel,'bookings',x.bookings,'completed',x.completed,'phones',x.phones) ORDER BY x.bookings DESC,x.channel) FROM grouped x WHERE x.kind=2),'[]'::jsonb),'breakdown',coalesce((SELECT jsonb_agg(jsonb_build_object('campaign',x.campaign,'channel',x.channel,'bookings',x.bookings,'completed',x.completed,'phones',x.phones) ORDER BY x.campaign,x.channel) FROM grouped x WHERE x.kind=0),'[]'::jsonb)) INTO result FROM grouped g WHERE g.kind=3;
RETURN result;
END;
$function$
;
REVOKE ALL ON FUNCTION public.test_campaign_summary_v2(p_from date, p_to date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_campaign_summary_v2(p_from date, p_to date) TO "authenticated";

CREATE OR REPLACE FUNCTION public.test_campaign_outcomes(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
IF public.can_test_manage_marketing() IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE='42501'; END IF;
IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>p_to THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='22023'; END IF;
WITH chosen AS (
 SELECT c.*,coalesce(a.campaign_type,'unassigned') AS campaign,
 translate(normalize(coalesce(c.client_phone,''),NFKC),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') AS phone0
 FROM public.test_cases c LEFT JOIN public.test_case_marketing_attribution a ON a.case_id=c.id
 WHERE c.workflow_status IS DISTINCT FROM 'cancelled' AND (p_from IS NULL OR c.service_date>=p_from) AND (p_to IS NULL OR c.service_date<=p_to)
), cleaned AS (
 SELECT c.*,CASE WHEN phone0~'^[+0-9[:space:]().-]+$' THEN regexp_replace(regexp_replace(regexp_replace(phone0,'[[:space:]().-]','','g'),'^\+',''),'^00','') ELSE '' END AS p FROM chosen c
), paid AS (SELECT case_id,component,sum(round(amount*1000))/1000 AS recorded FROM public.test_client_payments GROUP BY case_id,component),
 components AS (
 SELECT c.id,c.campaign,c.workflow_status,CASE WHEN c.p~'^[0-9]{8}$' THEN '965'||c.p WHEN c.p~'^[0-9]{9,15}$' THEN c.p ELSE NULL END AS phone,
 x.total,x.fee,x.route,x.received,
 ((coalesce(x.total,0)>0 AND (CASE WHEN coalesce(p.recorded,0)>0 THEN p.recorded WHEN x.paid_flag IS TRUE THEN x.total ELSE 0 END)>=x.total) OR (x.total IS NULL AND x.paid_flag IS TRUE)) AS settled
 FROM cleaned c CROSS JOIN LATERAL (
 SELECT 'main' AS component,c.total_amount AS total,c.pawapp_amount AS fee,c.client_paid AS paid_flag,c.client_paid_to AS route,c.pawapp_received_from_provider AS received
 UNION ALL SELECT 'transport',c.transport_total_amount,c.transport_pawapp_amount,c.transport_client_paid,c.transport_client_paid_to,c.transport_pawapp_received_from_provider WHERE coalesce(c.transport_total_amount,0)>0 OR c.transport_provider_id IS NOT NULL
 ) x LEFT JOIN paid p ON p.case_id=c.id AND p.component=x.component
), amounts AS (
 SELECT id,campaign,workflow_status,phone,
 bool_or(coalesce(total,0)>0) AND bool_and(CASE WHEN coalesce(total,0)>0 THEN settled IS TRUE WHEN total IS NULL THEN false ELSE total=0 END) AS fully_paid,
 sum(round(coalesce(fee,0)*1000)) AS fee,
 sum(CASE WHEN settled THEN CASE WHEN route='pawapp' THEN round(coalesce(fee,0)*1000) WHEN route='provider' THEN round(coalesce(received,0)*1000) ELSE 0 END ELSE 0 END) AS collected
 FROM components GROUP BY id,campaign,workflow_status,phone
), groups AS (
 SELECT campaign,count(*) AS bookings,count(*) FILTER(WHERE workflow_status IN ('appointment_completed','payment_completed','closed')) AS completed,count(DISTINCT phone) AS phones,count(*) FILTER(WHERE fully_paid) AS paid_bookings,count(DISTINCT phone) FILTER(WHERE fully_paid) AS paid_phones,coalesce(sum(fee),0) AS fee,coalesce(sum(collected),0) AS collected FROM amounts GROUP BY campaign
) SELECT coalesce(jsonb_agg(jsonb_build_object('key',campaign,'bookings',bookings,'completed',completed,'phones',phones,'paidBookings',paid_bookings,'paidPhones',paid_phones,'feeFils',fee::text,'collectedFils',collected::text) ORDER BY campaign),'[]'::jsonb) INTO result FROM groups;
RETURN result;
END;
$function$
;
REVOKE ALL ON FUNCTION public.test_campaign_outcomes(p_from date, p_to date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_campaign_outcomes(p_from date, p_to date) TO "authenticated";

CREATE OR REPLACE FUNCTION public.test_campaign_outcomes_v2(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
IF public.can_test_manage_marketing() IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE='42501'; END IF;
IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>p_to THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='22023'; END IF;
WITH chosen AS (
 SELECT c.*,coalesce(CASE WHEN a.case_id IS NOT NULL THEN a.campaign_type ELSE b.campaign_type END,'unassigned') AS campaign,
 translate(normalize(coalesce(c.client_phone,''),NFKC),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') AS phone0
 FROM public.test_cases c LEFT JOIN public.test_case_marketing_attribution a ON a.case_id=c.id LEFT JOIN public.test_case_link_attribution b ON b.case_id=c.id
 WHERE c.workflow_status IS DISTINCT FROM 'cancelled' AND (p_from IS NULL OR c.service_date>=p_from) AND (p_to IS NULL OR c.service_date<=p_to)
), cleaned AS (
 SELECT c.*,CASE WHEN phone0~'^[+0-9[:space:]().-]+$' THEN regexp_replace(regexp_replace(regexp_replace(phone0,'[[:space:]().-]','','g'),'^\+',''),'^00','') ELSE '' END AS p FROM chosen c
), paid AS (SELECT case_id,component,sum(round(amount*1000))/1000 AS recorded FROM public.test_client_payments GROUP BY case_id,component),
 components AS (
 SELECT c.id,c.campaign,c.workflow_status,CASE WHEN c.p~'^[0-9]{8}$' THEN '965'||c.p WHEN c.p~'^[0-9]{9,15}$' THEN c.p ELSE NULL END AS phone,
 x.total,x.fee,x.route,x.received,
 ((coalesce(x.total,0)>0 AND (CASE WHEN coalesce(p.recorded,0)>0 THEN p.recorded WHEN x.paid_flag IS TRUE THEN x.total ELSE 0 END)>=x.total) OR (x.total IS NULL AND x.paid_flag IS TRUE)) AS settled
 FROM cleaned c CROSS JOIN LATERAL (
 SELECT 'main' AS component,c.total_amount AS total,c.pawapp_amount AS fee,c.client_paid AS paid_flag,c.client_paid_to AS route,c.pawapp_received_from_provider AS received
 UNION ALL SELECT 'transport',c.transport_total_amount,c.transport_pawapp_amount,c.transport_client_paid,c.transport_client_paid_to,c.transport_pawapp_received_from_provider WHERE coalesce(c.transport_total_amount,0)>0 OR c.transport_provider_id IS NOT NULL
 ) x LEFT JOIN paid p ON p.case_id=c.id AND p.component=x.component
), amounts AS (
 SELECT id,campaign,workflow_status,phone,
 bool_or(coalesce(total,0)>0) AND bool_and(CASE WHEN coalesce(total,0)>0 THEN settled IS TRUE WHEN total IS NULL THEN false ELSE total=0 END) AS fully_paid,
 sum(round(coalesce(fee,0)*1000)) AS fee,
 sum(CASE WHEN settled THEN CASE WHEN route='pawapp' THEN round(coalesce(fee,0)*1000) WHEN route='provider' THEN round(coalesce(received,0)*1000) ELSE 0 END ELSE 0 END) AS collected
 FROM components GROUP BY id,campaign,workflow_status,phone
), groups AS (
 SELECT campaign,count(*) AS bookings,count(*) FILTER(WHERE workflow_status IN ('appointment_completed','payment_completed','closed')) AS completed,count(DISTINCT phone) AS phones,count(*) FILTER(WHERE fully_paid) AS paid_bookings,count(DISTINCT phone) FILTER(WHERE fully_paid) AS paid_phones,coalesce(sum(fee),0) AS fee,coalesce(sum(collected),0) AS collected FROM amounts GROUP BY campaign
) SELECT coalesce(jsonb_agg(jsonb_build_object('key',campaign,'bookings',bookings,'completed',completed,'phones',phones,'paidBookings',paid_bookings,'paidPhones',paid_phones,'feeFils',fee::text,'collectedFils',collected::text) ORDER BY campaign),'[]'::jsonb) INTO result FROM groups;
RETURN result;
END;
$function$
;
REVOKE ALL ON FUNCTION public.test_campaign_outcomes_v2(p_from date, p_to date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_campaign_outcomes_v2(p_from date, p_to date) TO "authenticated";

CREATE OR REPLACE FUNCTION public.test_get_case_marketing_attribution(p_case_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 PERFORM paw_security.test_case_attribution_role();
 IF p_case_id IS NULL OR p_case_id<1 OR NOT EXISTS(SELECT 1 FROM public.test_cases c WHERE c.id=p_case_id) THEN
  RAISE EXCEPTION 'Invalid booking' USING ERRCODE='22023';
 END IF;
 SELECT jsonb_build_object('channel',a.channel,'campaign_type',a.campaign_type,'revision',a.revision)
 INTO result FROM public.test_case_marketing_attribution a WHERE a.case_id=p_case_id;
 RETURN result;
END;
$function$
;
REVOKE ALL ON FUNCTION public.test_get_case_marketing_attribution(p_case_id bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_get_case_marketing_attribution(p_case_id bigint) TO "authenticated";

CREATE OR REPLACE FUNCTION public.test_get_case_marketing_attribution_v2(p_case_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 PERFORM paw_security.test_case_attribution_role();
 IF p_case_id IS NULL OR p_case_id<1 OR NOT EXISTS(SELECT 1 FROM public.test_cases c WHERE c.id=p_case_id) THEN
  RAISE EXCEPTION 'Invalid booking' USING ERRCODE='22023';
 END IF;
 SELECT jsonb_build_object('channel',a.channel,'campaign_type',a.campaign_type,'revision',a.revision,'evidence','manual_recorded')
 INTO result FROM public.test_case_marketing_attribution a WHERE a.case_id=p_case_id;
 IF result IS NOT NULL THEN RETURN result; END IF;
 SELECT jsonb_build_object('channel',b.channel,'campaign_type',b.campaign_type,'revision',0,'evidence','tracked_link') INTO result FROM public.test_case_link_attribution b WHERE b.case_id=p_case_id;
 RETURN result;
END;
$function$
;
REVOKE ALL ON FUNCTION public.test_get_case_marketing_attribution_v2(p_case_id bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_get_case_marketing_attribution_v2(p_case_id bigint) TO "authenticated";

CREATE OR REPLACE FUNCTION public.test_save_case_marketing_attribution(p_case_id bigint, p_channel text, p_campaign_type text, p_expected_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE role_value text; result jsonb;
BEGIN
 role_value:=paw_security.test_case_attribution_role();
 IF role_value NOT IN ('admin','operations') THEN
  RAISE EXCEPTION 'Attribution write access required' USING ERRCODE='42501';
 END IF;
 IF p_case_id IS NULL OR p_case_id<1 OR p_expected_revision IS NULL OR p_expected_revision<0 OR p_expected_revision>=2147483647 OR p_channel IS NULL OR p_channel NOT IN ('instagram','facebook','snapchat','tiktok','youtube','google','whatsapp','phone','referral','existing','website','app','other','unknown') OR (p_campaign_type IS NOT NULL AND p_campaign_type NOT IN ('concierge','pet_id','other')) THEN
  RAISE EXCEPTION 'Invalid attribution values' USING ERRCODE='22023';
 END IF;
 PERFORM 1 FROM public.test_cases c WHERE c.id=p_case_id FOR KEY SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invalid booking' USING ERRCODE='22023'; END IF;
 IF p_expected_revision = 0 THEN
  INSERT INTO public.test_case_marketing_attribution AS a(case_id,channel,campaign_type,revision,updated_by)
  VALUES(p_case_id,p_channel,p_campaign_type,1,auth.uid()) ON CONFLICT (case_id) DO NOTHING
  RETURNING jsonb_build_object('channel',a.channel,'campaign_type',a.campaign_type,'revision',a.revision) INTO result;
 ELSE
  UPDATE public.test_case_marketing_attribution a SET channel=p_channel,campaign_type=p_campaign_type,revision=a.revision+1,updated_at=now(),updated_by=auth.uid()
  WHERE a.case_id=p_case_id AND a.revision = p_expected_revision
  RETURNING jsonb_build_object('channel',a.channel,'campaign_type',a.campaign_type,'revision',a.revision) INTO result;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Attribution revision conflict' USING ERRCODE='40001'; END IF;
 RETURN result;
END;
$function$
;
REVOKE ALL ON FUNCTION public.test_save_case_marketing_attribution(p_case_id bigint, p_channel text, p_campaign_type text, p_expected_revision integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_save_case_marketing_attribution(p_case_id bigint, p_channel text, p_campaign_type text, p_expected_revision integer) TO "authenticated";

CREATE OR REPLACE FUNCTION public.test_meta_whatsapp_metrics()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with messages as (
    select
      bool_or(event_type = 'received') as received,
      bool_or(event_type = 'sent') as sent,
      bool_or(event_type = 'delivered') as delivered,
      bool_or(event_type = 'failed') as failed,
      max(recorded_at) as last_event
    from public.test_meta_whatsapp_metric_events
    group by message_hash
  )
  select jsonb_build_object(
    'received', count(*) filter (where received),
    'awaitingDelivery', count(*) filter (where sent and not delivered and not failed),
    'delivered', count(*) filter (where delivered),
    'failed', count(*) filter (where failed and not delivered),
    'lastEventAt', max(last_event)
  )
  from messages;
$function$
;
REVOKE ALL ON FUNCTION public.test_meta_whatsapp_metrics() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_meta_whatsapp_metrics() TO "service_role";

-- Intentionally no persistent changes.

-- Source section: connection-rpcs (7dfd03f621b416feec04369c388ba46f39bd330e)
-- DRAFT / isolated schema rehearsal only. DO NOT APPLY TO LIVE.
-- Requires reviewed auth and 14-table rehearsal. No function calls or data import.

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = public, pg_catalog;

CREATE OR REPLACE FUNCTION public.test_google_connection_get(p_platform text)
 RETURNS TABLE(credentials text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select v.decrypted_secret from public.test_google_connections c join vault.decrypted_secrets v on v.id=c.secret_id where c.platform=p_platform;
$function$
;
REVOKE ALL ON FUNCTION public.test_google_connection_get(p_platform text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_google_connection_get(p_platform text) TO "service_role";

CREATE OR REPLACE FUNCTION public.test_google_connection_save(p_platform text, p_credentials text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sid uuid; v jsonb;
begin
 if p_platform not in ('googleAds','youtube') or p_credentials is null or length(p_credentials)>16000 then raise exception 'Invalid Google authorization'; end if;
 v:=p_credentials::jsonb;
 if jsonb_typeof(v->'refreshToken') is distinct from 'string' or length(v->>'refreshToken')<1 or jsonb_typeof(v->'scopes') is distinct from 'array' then raise exception 'Invalid Google authorization'; end if;
 perform pg_catalog.pg_advisory_xact_lock(12061206,case when p_platform='youtube' then 1 else 2 end);
 select c.secret_id into sid from public.test_google_connections c where c.platform=p_platform;
 if found then
  perform vault.update_secret(sid,p_credentials);
  update public.test_google_connections c set connected_at=now() where c.platform=p_platform;
 else
  sid:=vault.create_secret(p_credentials);
  insert into public.test_google_connections(platform,secret_id) values(p_platform,sid);
 end if;
end;
$function$
;
REVOKE ALL ON FUNCTION public.test_google_connection_save(p_platform text, p_credentials text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_google_connection_save(p_platform text, p_credentials text) TO "service_role";

CREATE OR REPLACE FUNCTION public.test_google_oauth_begin(p_state_hash text, p_verifier text, p_user_id uuid, p_session_id uuid, p_platform text, p_expires_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not paw_security.test_marketing_session_active(p_user_id,p_session_id)
 or p_expires_at is null or p_expires_at<=now() or p_expires_at>now()+interval '11 minutes'
 then raise exception 'Invalid authorization session'; end if;
 delete from public.test_google_oauth_states where expires_at<=now();
 insert into public.test_google_oauth_states values(p_state_hash,p_verifier,p_user_id,p_session_id,p_platform,p_expires_at);
end;
$function$
;
REVOKE ALL ON FUNCTION public.test_google_oauth_begin(p_state_hash text, p_verifier text, p_user_id uuid, p_session_id uuid, p_platform text, p_expires_at timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_google_oauth_begin(p_state_hash text, p_verifier text, p_user_id uuid, p_session_id uuid, p_platform text, p_expires_at timestamp with time zone) TO "service_role";

CREATE OR REPLACE FUNCTION public.test_google_oauth_consume(p_state_hash text)
 RETURNS TABLE(platform text, verifier text, admin_user_id uuid, admin_session_id uuid, expires_at timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
delete from public.test_google_oauth_states s where s.state_hash=p_state_hash
returning s.platform,s.verifier,s.admin_user_id,s.admin_session_id,s.expires_at;
$function$
;
REVOKE ALL ON FUNCTION public.test_google_oauth_consume(p_state_hash text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_google_oauth_consume(p_state_hash text) TO "service_role";

CREATE OR REPLACE FUNCTION public.test_read_snap_credentials()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select v.decrypted_secret::jsonb
  from public.test_snap_connection c
  join vault.decrypted_secrets v on v.id = c.secret_id
  where c.singleton
$function$
;
REVOKE ALL ON FUNCTION public.test_read_snap_credentials() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_read_snap_credentials() TO "service_role";

CREATE OR REPLACE FUNCTION public.test_store_snap_connection(credentials text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  saved_id uuid;
begin
  if credentials is null or length(credentials) not between 1 and 16000 then
    raise exception 'Invalid Snapchat credentials';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(106752964, 4732061);
  select secret_id into saved_id from public.test_snap_connection where singleton;
  if found then
    perform vault.update_secret(saved_id, credentials);
    update public.test_snap_connection set connected_at = now() where singleton;
  else
    saved_id := vault.create_secret(credentials);
    insert into public.test_snap_connection (secret_id) values (saved_id);
  end if;
end;
$function$
;
REVOKE ALL ON FUNCTION public.test_store_snap_connection(credentials text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_store_snap_connection(credentials text) TO "service_role";

CREATE OR REPLACE FUNCTION public.test_store_tiktok_connection(token text, advertisers text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  token_secret_id uuid;
begin
  if token is null or length(token) not between 1 and 4096 or advertisers is null
     or cardinality(advertisers) not between 1 and 1000 then
    raise exception 'Invalid TikTok authorization';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(7712760245782839303);
  select secret_id into token_secret_id from public.test_tiktok_connection where singleton;
  if found then
    perform vault.update_secret(token_secret_id, token);
    update public.test_tiktok_connection
    set advertiser_ids = advertisers, connected_at = now()
    where singleton;
  else
    token_secret_id := vault.create_secret(token);
    insert into public.test_tiktok_connection (secret_id, advertiser_ids)
    values (token_secret_id, advertisers);
  end if;
end;
$function$
;
REVOKE ALL ON FUNCTION public.test_store_tiktok_connection(token text, advertisers text[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_store_tiktok_connection(token text, advertisers text[]) TO "service_role";

-- Intentionally no persistent changes.

-- PAWAPP_RELEASE_INVARIANT_CHECK
DO $release_invariants$
DECLARE r record; a record; n bigint; actual text[];
BEGIN
 FOR r IN SELECT * FROM pg_temp.pawapp_release_guard_before ORDER BY table_name LOOP
   SELECT * INTO STRICT a FROM pg_temp.pawapp_release_fingerprint(r.table_name);
   IF a.row_count IS DISTINCT FROM r.row_count OR a.fingerprint IS DISTINCT FROM r.fingerprint THEN
     RAISE EXCEPTION 'Protected LIVE table changed: %',r.table_name;
   END IF;
 END LOOP;
 SELECT array_agg(c.relname::text ORDER BY c.relname::text COLLATE "C") INTO actual
 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace s ON s.oid=c.relnamespace
 WHERE s.nspname='public' AND c.relkind IN ('r','p');
 IF actual IS DISTINCT FROM ARRAY['pet_information_appointment_sync_log','test_activity_log','test_case_attachments','test_case_cleanup_archive','test_case_link_attribution','test_case_marketing_attribution','test_cases','test_client_payments','test_data_backups','test_employee_access','test_employee_monthly_targets','test_employees','test_finance_events','test_followups','test_google_connections','test_google_oauth_states','test_installment_schedule','test_meta_whatsapp_metric_events','test_meta_whatsapp_referrals','test_monthly_targets','test_pawapp_pet_id_links','test_pet_case_links','test_pet_registry','test_provider_period_settlements','test_providers','test_referral_import_review','test_services','test_settlements','test_snap_connection','test_snap_oauth_states','test_tiktok_connection','test_tiktok_invites','test_tiktok_oauth_states','test_transport_jobs','test_whatsapp_events']::text[] THEN
   RAISE EXCEPTION 'Post-update table inventory differs';
 END IF;
 FOR r IN SELECT unnest(ARRAY['test_case_link_attribution','test_case_marketing_attribution','test_employee_monthly_targets','test_google_connections','test_google_oauth_states','test_meta_whatsapp_metric_events','test_meta_whatsapp_referrals','test_monthly_targets','test_pawapp_pet_id_links','test_snap_connection','test_snap_oauth_states','test_tiktok_connection','test_tiktok_invites','test_tiktok_oauth_states']::text[]) AS name LOOP
   IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace s ON s.oid=c.relnamespace
       WHERE s.nspname='public' AND c.relname=r.name AND c.relrowsecurity) THEN
     RAISE EXCEPTION 'New table missing RLS: %',r.name;
   END IF;
   EXECUTE format('SELECT count(*) FROM public.%I',r.name) INTO n;
   IF n<>0 THEN RAISE EXCEPTION 'New table contains imported rows: %',r.name; END IF;
 END LOOP;
 IF EXISTS (SELECT 1 FROM paw_security.email_stepup) THEN
   RAISE EXCEPTION 'Authentication sessions must not be imported';
 END IF;
 IF EXISTS (SELECT 1 FROM paw_security.admin_auth_policy p LEFT JOIN public.test_employee_access staff
       ON staff.auth_user_id=p.user_id AND staff.is_active AND staff.role='admin'
       WHERE staff.auth_user_id IS NULL) THEN
   RAISE EXCEPTION 'Admin policy is not derived from existing active account';
 END IF;
 IF has_function_privilege('anon','public.test_google_connection_get(text)','EXECUTE')
     OR has_function_privilege('authenticated','public.test_google_connection_get(text)','EXECUTE') THEN
   RAISE EXCEPTION 'Credential reader is exposed';
 END IF;
END;
$release_invariants$;
DROP FUNCTION pg_temp.pawapp_release_fingerprint(text);
-- Only success after all original data checks permits commit.
COMMIT;
