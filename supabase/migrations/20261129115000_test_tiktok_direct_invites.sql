create table public.test_tiktok_invites (
  nonce uuid primary key default gen_random_uuid(),
  advertiser_id text not null check (advertiser_id ~ '^[0-9]{5,32}$'),
  expires_at timestamptz not null
);
alter table public.test_tiktok_invites enable row level security;
revoke all on public.test_tiktok_invites from public, anon, authenticated;
revoke all on public.test_tiktok_invites from service_role;
grant select, delete on public.test_tiktok_invites to service_role;
