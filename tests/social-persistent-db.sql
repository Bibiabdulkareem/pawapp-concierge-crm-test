\set ON_ERROR_STOP on
-- Disposable runner database only. All credentials are synthetic fixtures.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema vault;
create table vault.decrypted_secrets(id uuid primary key,decrypted_secret text not null);
create table public.test_tiktok_connection(singleton boolean primary key default true check(singleton),secret_id uuid not null references vault.decrypted_secrets,advertiser_ids text[] not null,connected_at timestamptz not null default now());
create table public.test_snap_connection(singleton boolean primary key default true check(singleton),secret_id uuid not null references vault.decrypted_secrets,connected_at timestamptz not null default now());
create function public.test_store_snap_connection(credentials text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(106752964,4732061);
 update vault.decrypted_secrets set decrypted_secret=credentials where id=(select secret_id from public.test_snap_connection where singleton);
 update public.test_snap_connection set connected_at=clock_timestamp() where singleton;
end $$;
revoke all on function public.test_store_snap_connection(text) from public,anon,authenticated;
grant execute on function public.test_store_snap_connection(text) to service_role;
insert into vault.decrypted_secrets values
('11111111-1111-4111-8111-111111111111','synthetic-tiktok-token'),
('22222222-2222-4222-8222-222222222222','{"access_token":"synthetic-old","refresh_token":"synthetic-refresh","expires_at":"2020-01-01T00:00:00Z"}');
insert into public.test_tiktok_connection(secret_id,advertiser_ids) values('11111111-1111-4111-8111-111111111111',array['12345']);
insert into public.test_snap_connection(secret_id) values('22222222-2222-4222-8222-222222222222');
\ir ../release-notes/sql/social-persistent-20261217.sql
do $$
begin
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('pawapp_tiktok_reporting_token','pawapp_snap_refresh_acquire','pawapp_snap_refresh_finish') and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute') or not has_function_privilege('service_role',p.oid,'execute'))) then raise exception 'Incorrect RPC grants'; end if;
 if has_schema_privilege('service_role','pawapp_social_private','USAGE') or has_schema_privilege('anon','pawapp_social_private','USAGE') then raise exception 'Private lease schema accessible'; end if;
end $$;
set role service_role;
do $$
declare a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; b uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; old timestamptz:='2020-01-01T00:00:00Z'; newer text; fresh_exp timestamptz;
begin
 if public.pawapp_tiktok_reporting_token('12345') is distinct from 'synthetic-tiktok-token' then raise exception 'Approved TikTok token inaccessible'; end if;
 if public.pawapp_tiktok_reporting_token('54321') is not null then raise exception 'Cross-account token leak'; end if;
 if public.pawapp_snap_refresh_acquire(a,old)->>'status' is distinct from 'acquired' then raise exception 'First lease not acquired'; end if;
 if public.pawapp_snap_refresh_acquire(b,old)->>'status' is distinct from 'busy' then raise exception 'Duplicate refresh allowed'; end if;
 if public.pawapp_snap_refresh_finish(b,null) is distinct from 'superseded' then raise exception 'Wrong lease could release'; end if;
 fresh_exp:=clock_timestamp()+interval '1 hour';
 newer:=jsonb_build_object('access_token','synthetic-new','refresh_token','synthetic-rotated','expires_at',fresh_exp)::text;
 if public.pawapp_snap_refresh_finish(a,newer) is distinct from 'stored' then raise exception 'New credentials not saved'; end if;
 if public.pawapp_snap_refresh_acquire(b,old)->>'status' is distinct from 'fresh' then raise exception 'Old worker did not reuse new credentials'; end if;
 if public.pawapp_snap_refresh_acquire(a,fresh_exp)->>'status' is distinct from 'acquired' then raise exception 'Forced renewal not acquired'; end if;
 perform public.test_store_snap_connection(jsonb_build_object('access_token','synthetic-manual','refresh_token','synthetic-manual-refresh','expires_at',clock_timestamp()+interval '2 hours')::text);
 if public.pawapp_snap_refresh_finish(a,newer) is distinct from 'superseded' then raise exception 'Concurrent manual authorization overwritten'; end if;
end $$;
reset role;
set role authenticated;
do $$ begin
 begin
  perform public.pawapp_tiktok_reporting_token('12345');
  raise exception 'Authenticated caller reached protected token reader';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pawapp_snap_refresh_acquire('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2020-01-01');
  raise exception 'Authenticated caller reached refresh lease';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 if (select decrypted_secret::jsonb->>'access_token' from vault.decrypted_secrets where id='22222222-2222-4222-8222-222222222222') is distinct from 'synthetic-manual' then raise exception 'Manual credential not preserved'; end if;
 if (select count(*) from public.test_tiktok_connection)<>1 or (select count(*) from public.test_snap_connection)<>1 then raise exception 'Connection records changed'; end if;
end $$;
\echo PASS PostgreSQL service-only grants, account isolation, durable refresh lease, rotated credentials and concurrent authorization protection
