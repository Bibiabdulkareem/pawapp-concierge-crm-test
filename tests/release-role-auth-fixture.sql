\set ON_ERROR_STOP on
-- Offline auth-model fixtures. Auth schema and claims below are test doubles only.
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Offline fixture only'; END IF; END $$;
CREATE SCHEMA auth;
CREATE SCHEMA paw_security;
REVOKE ALL ON SCHEMA auth,paw_security FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,phone text DEFAULT '',email_confirmed_at timestamptz);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL,created_at timestamptz DEFAULT clock_timestamp(),not_after timestamptz,aal text,factor_id uuid);
CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid,factor_type text,status text);
CREATE TABLE auth.mfa_amr_claims(session_id uuid,authentication_method text,created_at timestamptz DEFAULT clock_timestamp());
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.uid',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('session_id',current_setting('fixture.sid',true),'aal','aal1') $$;
CREATE TABLE public.test_employee_access(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),auth_user_id uuid UNIQUE,email text UNIQUE NOT NULL,role text NOT NULL DEFAULT 'operations',is_active boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT now(),CONSTRAINT test_employee_access_role_check CHECK(role=ANY(ARRAY['admin','operations','accountant','read_only','marketing_manager']::text[])));
ALTER TABLE public.test_employee_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.test_employee_access FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE paw_security.admin_auth_policy(user_id uuid PRIMARY KEY,method text NOT NULL,enabled_at timestamptz DEFAULT clock_timestamp());
CREATE TABLE paw_security.email_stepup(challenge_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,password_session uuid NOT NULL UNIQUE,email text NOT NULL,requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '5 minutes',verified_at timestamptz,otp_session uuid UNIQUE);
REVOKE ALL ON ALL TABLES IN SCHEMA auth,paw_security FROM PUBLIC,anon,authenticated,service_role;
-- Actual read-only extracted LIVE functions; no credentials or production rows.
CREATE OR REPLACE FUNCTION paw_security.email_admin_session_active(p_user_id uuid, p_session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT EXISTS(SELECT 1 FROM paw_security.admin_auth_policy p JOIN public.test_employee_access a ON a.auth_user_id=p.user_id JOIN auth.users u ON u.id=p.user_id JOIN auth.sessions s ON s.user_id=p.user_id AND s.id=p_session_id JOIN paw_security.email_stepup c ON c.user_id=p.user_id AND c.password_session=s.id WHERE p.user_id=p_user_id AND p.method='email' AND a.role='admin' AND a.is_active AND u.email_confirmed_at IS NOT NULL AND coalesce(u.phone,'')='' AND lower(u.email)=lower(a.email) AND c.email=lower(a.email) AND c.verified_at>=p.enabled_at AND c.verified_at>now()-interval '12 hours' AND c.otp_session IS NOT NULL AND (s.not_after IS NULL OR s.not_after>now()) AND EXISTS(SELECT 1 FROM auth.mfa_amr_claims m WHERE m.session_id=s.id AND m.authentication_method='password'));
$function$;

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
$function$;

CREATE OR REPLACE FUNCTION public.paw_test_email_stepup_status()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select paw_security.email_admin_session_active(auth.uid(),nullif(auth.jwt()->>'session_id','')::uuid) OR exists(select 1 from paw_security.email_stepup c join auth.sessions s on s.id=c.password_session and s.user_id=c.user_id join public.test_employee_access a on a.auth_user_id=c.user_id join auth.users u on u.id=c.user_id
 where c.user_id=auth.uid() and c.password_session=nullif(auth.jwt()->>'session_id','')::uuid
 and c.verified_at>now()-interval '12 hours' and c.otp_session is not null and (s.not_after is null or s.not_after>now()) and a.is_active and a.role in ('operations','accountant','read_only','marketing_manager') and lower(a.email)=c.email and lower(u.email)=c.email)
$function$;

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
$function$;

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
end $function$;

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
end $function$;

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
$function$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA auth,paw_security FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.link_test_employee_access_user(),public.is_test_admin(),public.paw_test_email_stepup_start(),public.paw_test_email_stepup_finish(uuid),public.paw_test_email_stepup_status(),public.test_finance_role(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.is_test_admin(),public.paw_test_email_stepup_start(),public.paw_test_email_stepup_finish(uuid),public.paw_test_email_stepup_status(),public.test_finance_role(boolean) TO authenticated;
CREATE TRIGGER fixture_link_employee AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.link_test_employee_access_user();
