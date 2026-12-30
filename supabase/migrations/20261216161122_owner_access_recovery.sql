create table public.owner_access_recovery (
  token_hash text primary key check (length(token_hash) = 64),
  owner_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);

alter table public.owner_access_recovery enable row level security;
revoke all on public.owner_access_recovery from public, anon, authenticated;
grant select, insert, update, delete on public.owner_access_recovery to service_role;
