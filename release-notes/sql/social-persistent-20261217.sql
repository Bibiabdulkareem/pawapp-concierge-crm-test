-- Reviewed release candidate. Apply only to approved project after isolated SQL tests.
-- Additive: no changes to existing customer, finance or credential records on install.
begin;
create schema pawapp_social_private;
revoke all on schema pawapp_social_private from public, anon, authenticated, service_role;
create table pawapp_social_private.snap_refresh_lease (
 singleton boolean primary key default true check(singleton),
 lease_id uuid not null,
 expires_at timestamptz not null,
 baseline_connected_at timestamptz not null
);
alter table pawapp_social_private.snap_refresh_lease enable row level security;
revoke all on pawapp_social_private.snap_refresh_lease from public, anon, authenticated, service_role;

create function public.pawapp_tiktok_reporting_token(p_account text) returns text
 language sql stable security definer set search_path = ''
 as $$
 select v.decrypted_secret from public.test_tiktok_connection c
 join vault.decrypted_secrets v on v.id=c.secret_id
 where c.singleton and p_account ~ '^[0-9]{5,32}$'
 and c.advertiser_ids=array[p_account]::text[]
 and length(v.decrypted_secret) between 1 and 4096
 $$;
revoke all on function public.pawapp_tiktok_reporting_token(text) from public,anon,authenticated,service_role;
grant execute on function public.pawapp_tiktok_reporting_token(text) to service_role;

create function public.pawapp_snap_refresh_acquire(p_lease_id uuid,p_expected_expiry timestamptz) returns jsonb
 language plpgsql security definer set search_path = ''
 as $$
 declare saved_at timestamptz; creds jsonb; expiry timestamptz;
 begin
  if p_lease_id is null or p_expected_expiry is null then return jsonb_build_object('status','invalid'); end if;
  -- Same transaction-scoped lock as the existing Snapchat callback store.
  perform pg_catalog.pg_advisory_xact_lock(106752964,4732061);
  select c.connected_at,v.decrypted_secret::jsonb into saved_at,creds
  from public.test_snap_connection c join vault.decrypted_secrets v on v.id=c.secret_id where c.singleton;
  if not found then return jsonb_build_object('status','missing'); end if;
  if jsonb_typeof(creds->'access_token') is distinct from 'string'
     or jsonb_typeof(creds->'refresh_token') is distinct from 'string'
     or coalesce(length(creds->>'access_token'),0)=0 or coalesce(length(creds->>'refresh_token'),0)=0
     then return jsonb_build_object('status','invalid'); end if;
  begin expiry:=(creds->>'expires_at')::timestamptz; exception when others then return jsonb_build_object('status','invalid'); end;
  if expiry is null then return jsonb_build_object('status','invalid'); end if;
  if expiry is distinct from p_expected_expiry and expiry>clock_timestamp()+interval '60 seconds'
     then return jsonb_build_object('status','fresh','credentials',creds); end if;
  if exists(select 1 from pawapp_social_private.snap_refresh_lease
    where singleton and expires_at>clock_timestamp() and baseline_connected_at=saved_at)
    then return jsonb_build_object('status','busy'); end if;
  insert into pawapp_social_private.snap_refresh_lease(singleton,lease_id,expires_at,baseline_connected_at)
  values(true,p_lease_id,clock_timestamp()+interval '90 seconds',saved_at)
  on conflict(singleton) do update set lease_id=excluded.lease_id,expires_at=excluded.expires_at,baseline_connected_at=excluded.baseline_connected_at;
  return jsonb_build_object('status','acquired','credentials',creds);
 end $$;
revoke all on function public.pawapp_snap_refresh_acquire(uuid,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.pawapp_snap_refresh_acquire(uuid,timestamptz) to service_role;

create function public.pawapp_snap_refresh_finish(p_lease_id uuid,p_credentials text) returns text
 language plpgsql security definer set search_path = ''
 as $$
 declare baseline timestamptz; saved_at timestamptz; creds jsonb; expiry timestamptz;
 begin
  perform pg_catalog.pg_advisory_xact_lock(106752964,4732061);
  select baseline_connected_at into baseline from pawapp_social_private.snap_refresh_lease where singleton and lease_id=p_lease_id;
  if not found then return 'superseded'; end if;
  select connected_at into saved_at from public.test_snap_connection where singleton;
  if saved_at is distinct from baseline then
    delete from pawapp_social_private.snap_refresh_lease where singleton and lease_id=p_lease_id;
    return 'superseded';
  end if;
  if p_credentials is null then
    delete from pawapp_social_private.snap_refresh_lease where singleton and lease_id=p_lease_id;
    return 'released';
  end if;
  if length(p_credentials)>16000 then raise exception 'Invalid refreshed credentials'; end if;
  creds:=p_credentials::jsonb;
  if jsonb_typeof(creds->'access_token') is distinct from 'string'
     or jsonb_typeof(creds->'refresh_token') is distinct from 'string'
     or coalesce(length(creds->>'access_token'),0)=0
     or coalesce(length(creds->>'refresh_token'),0)=0 then raise exception 'Invalid refreshed credentials'; end if;
  expiry:=(creds->>'expires_at')::timestamptz;
  if expiry is null or expiry<=clock_timestamp() then raise exception 'Invalid refreshed expiry'; end if;
  -- Existing service-side Vault write, protected by the same advisory lock.
  perform public.test_store_snap_connection(p_credentials);
  delete from pawapp_social_private.snap_refresh_lease where singleton and lease_id=p_lease_id;
  return 'stored';
 end $$;
revoke all on function public.pawapp_snap_refresh_finish(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.pawapp_snap_refresh_finish(uuid,text) to service_role;
commit;
