-- DRAFT / isolated schema rehearsal only. DO NOT APPLY TO LIVE.
-- Requires reviewed auth and 14-table rehearsal. No function calls or data import.
BEGIN;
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
ROLLBACK;
