create table public.test_tiktok_oauth_states (
  admin_id uuid primary key references auth.users(id) on delete cascade,
  nonce uuid unique not null,
  expires_at timestamptz not null
);

create table public.test_tiktok_connection (
  singleton boolean primary key default true check (singleton),
  secret_id uuid not null,
  advertiser_ids text[] not null check (cardinality(advertiser_ids) > 0),
  connected_at timestamptz not null default now()
);

alter table public.test_tiktok_oauth_states enable row level security;
alter table public.test_tiktok_connection enable row level security;
revoke all on public.test_tiktok_oauth_states, public.test_tiktok_connection from public, anon, authenticated;
grant select, insert, update, delete on public.test_tiktok_oauth_states to service_role;
grant select (advertiser_ids, connected_at) on public.test_tiktok_connection to service_role;
revoke select on public.test_tiktok_connection from service_role;

create function public.test_store_tiktok_connection(token text, advertisers text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

revoke all on function public.test_store_tiktok_connection(text, text[]) from public, anon, authenticated;
grant execute on function public.test_store_tiktok_connection(text, text[]) to service_role;
