-- Manual review candidate only. No account activation.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $release$
DECLARE f record;
BEGIN
 IF current_setting('pawapp.release_stage',true) IS DISTINCT FROM 'website-role-auth-v1' THEN RAISE EXCEPTION 'Explicit release stage required';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('public.test_employee_access') AND relrowsecurity) THEN RAISE EXCEPTION 'Employee RLS missing';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.test_employee_access'::regclass AND conname='test_employee_access_role_check' AND pg_get_constraintdef(oid)=$c$CHECK ((role = ANY (ARRAY['admin'::text, 'operations'::text, 'accountant'::text, 'read_only'::text, 'marketing_manager'::text])))$c$) THEN RAISE EXCEPTION 'Role baseline differs';END IF;
 FOR f IN SELECT * FROM (VALUES ('paw_security.email_admin_session_active(uuid,uuid)','4026c4c6c9ed0774e686a634d2d1224a'),('public.is_test_admin()','02797e7a8e2b6bb747f77aae83034772'),('public.test_finance_role(boolean)','3d6d1484a914eb559237bb38f745389f'),('public.link_test_employee_access_user()','af11e451994416a1ea128bc295800405'),('public.paw_test_email_stepup_finish(uuid)','cc9817a7f0ad71b8c9a576148061cca7'),('public.paw_test_email_stepup_start()','1bfef4767809815be678071b761bbfb8'),('public.paw_test_email_stepup_status()','56447b604ea7445677bb06059e11d5fe')) AS p(signature,hash) LOOP
 IF to_regprocedure(f.signature) IS NULL OR md5(pg_get_functiondef(to_regprocedure(f.signature))) IS DISTINCT FROM f.hash THEN RAISE EXCEPTION 'Authorization baseline differs: %',f.signature;END IF;
 END LOOP;
END $release$;
CREATE TEMP TABLE paw_auth_release_acl ON COMMIT DROP AS SELECT oid,proowner,proacl FROM pg_proc WHERE oid IN ('public.link_test_employee_access_user()'::regprocedure,'public.paw_test_email_stepup_finish(uuid)'::regprocedure,'public.paw_test_email_stepup_start()'::regprocedure,'public.paw_test_email_stepup_status()'::regprocedure);
ALTER TABLE public.test_employee_access DROP CONSTRAINT test_employee_access_role_check;
ALTER TABLE public.test_employee_access ADD CONSTRAINT test_employee_access_role_check CHECK(role=ANY(ARRAY['admin','operations','accountant','read_only','marketing_manager','qa_tester']::text[]));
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
    AND role IN ('operations','accountant','read_only','marketing_manager','qa_tester')
    AND (auth_user_id IS NULL OR auth_user_id=NEW.id);
  RETURN NEW;
END;
$function$;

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
 where a.auth_user_id=uid and a.is_active and (a.role in ('operations','accountant','read_only','marketing_manager','qa_tester') OR (a.role='admin' AND EXISTS(SELECT 1 FROM paw_security.admin_auth_policy p WHERE p.user_id=a.auth_user_id AND p.method='email'))) and lower(a.email)=lower(u.email) and coalesce(u.phone,'')='' and u.email_confirmed_at is not null;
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
 if not exists(select 1 from public.test_employee_access a join auth.users u on u.id=a.auth_user_id where a.auth_user_id=uid and a.is_active and (a.role in ('operations','accountant','read_only','marketing_manager','qa_tester') OR (a.role='admin' AND EXISTS(SELECT 1 FROM paw_security.admin_auth_policy p WHERE p.user_id=a.auth_user_id AND p.method='email'))) and lower(a.email)=c.email and lower(u.email)=c.email and coalesce(u.phone,'')='' and u.email_confirmed_at is not null) then return false;end if;
 if not exists(select 1 from auth.sessions s join auth.mfa_amr_claims m on m.session_id=s.id where s.id=sid and s.user_id=uid and s.created_at>=c.requested_at and (s.not_after is null or s.not_after>now()) and m.authentication_method='otp' and m.created_at>=c.requested_at) then return false;end if;
 if not exists(select 1 from auth.sessions s join auth.mfa_amr_claims m on m.session_id=s.id where s.id=c.password_session and s.user_id=uid and (s.not_after is null or s.not_after>now()) and m.authentication_method='password') then return false;end if;
 update paw_security.email_stepup set verified_at=clock_timestamp(),otp_session=sid where challenge_id=c.challenge_id;
 return true;
 exception when unique_violation then return false;
end $function$;

CREATE OR REPLACE FUNCTION public.paw_test_email_stepup_status()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select paw_security.email_admin_session_active(auth.uid(),nullif(auth.jwt()->>'session_id','')::uuid) OR exists(select 1 from paw_security.email_stepup c join auth.sessions s on s.id=c.password_session and s.user_id=c.user_id join public.test_employee_access a on a.auth_user_id=c.user_id join auth.users u on u.id=c.user_id
 where c.user_id=auth.uid() and c.password_session=nullif(auth.jwt()->>'session_id','')::uuid
 and c.verified_at>now()-interval '12 hours' and c.otp_session is not null and (s.not_after is null or s.not_after>now()) and a.is_active and a.role in ('operations','accountant','read_only','marketing_manager','qa_tester') and lower(a.email)=c.email and lower(u.email)=c.email)
$function$;
DO $release$
DECLARE f record;
BEGIN
 IF EXISTS(SELECT 1 FROM pg_temp.paw_auth_release_acl a LEFT JOIN pg_proc p ON p.oid=a.oid WHERE p.oid IS NULL OR p.proowner IS DISTINCT FROM a.proowner OR p.proacl IS DISTINCT FROM a.proacl) THEN RAISE EXCEPTION 'Existing ACL changed';END IF;
 FOR f IN SELECT * FROM (VALUES ('paw_security.email_admin_session_active(uuid,uuid)','4026c4c6c9ed0774e686a634d2d1224a'),('public.is_test_admin()','02797e7a8e2b6bb747f77aae83034772'),('public.test_finance_role(boolean)','3d6d1484a914eb559237bb38f745389f')) AS p(signature,hash) LOOP
 IF to_regprocedure(f.signature) IS NULL OR md5(pg_get_functiondef(to_regprocedure(f.signature))) IS DISTINCT FROM f.hash THEN RAISE EXCEPTION 'Authorization baseline differs: %',f.signature;END IF;
 END LOOP;
END $release$;
COMMIT;
