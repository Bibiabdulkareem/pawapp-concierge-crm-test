-- Proposed additive TEST-only migration. Apply only after recovery gate.
begin;
create table public.test_google_oauth_states (
 state_hash text primary key check (state_hash ~ '^[a-f0-9]{64}$'),
 verifier text not null check (verifier ~ '^[A-Za-z0-9_-]{43,128}$'),
 admin_user_id uuid not null,
 admin_session_id uuid not null,
 platform text not null check (platform in ('googleAds','youtube')),
 expires_at timestamptz not null
);
create table public.test_google_connections (
 platform text primary key check (platform in ('googleAds','youtube')),
 secret_id uuid not null unique,
 connected_at timestamptz not null default now()
);
alter table public.test_google_oauth_states enable row level security;
alter table public.test_google_connections enable row level security;
revoke all on public.test_google_oauth_states,public.test_google_connections from public,anon,authenticated,service_role;
create function public.test_google_oauth_admin_active(p_user_id uuid,p_session_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
select exists (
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
$$;
create function public.test_google_oauth_begin(p_state_hash text,p_verifier text,p_user_id uuid,p_session_id uuid,p_platform text,p_expires_at timestamptz)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.test_google_oauth_admin_active(p_user_id,p_session_id)
 or p_expires_at is null or p_expires_at<=now() or p_expires_at>now()+interval '11 minutes'
 then raise exception 'Invalid authorization session'; end if;
 delete from public.test_google_oauth_states where expires_at<=now();
 insert into public.test_google_oauth_states values(p_state_hash,p_verifier,p_user_id,p_session_id,p_platform,p_expires_at);
end;
$$;
create function public.test_google_oauth_consume(p_state_hash text)
returns table(platform text,verifier text,admin_user_id uuid,admin_session_id uuid,expires_at timestamptz)
language sql security definer set search_path='' as $$
delete from public.test_google_oauth_states s where s.state_hash=p_state_hash
returning s.platform,s.verifier,s.admin_user_id,s.admin_session_id,s.expires_at;
$$;
create function public.test_google_connection_save(p_platform text,p_credentials text)
returns void language plpgsql security definer set search_path='' as $$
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
$$;
create function public.test_google_connection_get(p_platform text)
returns table(credentials text) language sql stable security definer set search_path='' as $$
select v.decrypted_secret from public.test_google_connections c join vault.decrypted_secrets v on v.id=c.secret_id where c.platform=p_platform;
$$;
revoke all on function public.test_google_oauth_admin_active(uuid,uuid),public.test_google_oauth_begin(text,text,uuid,uuid,text,timestamptz),public.test_google_oauth_consume(text),public.test_google_connection_save(text,text),public.test_google_connection_get(text) from public,anon,authenticated;
grant execute on function public.test_google_oauth_admin_active(uuid,uuid),public.test_google_oauth_begin(text,text,uuid,uuid,text,timestamptz),public.test_google_oauth_consume(text),public.test_google_connection_save(text,text),public.test_google_connection_get(text) to service_role;
commit;
