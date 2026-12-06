create table public.staff_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email text not null check (email = lower(trim(email)) and length(email) <= 254),
  role text not null check (role in ('coach', 'assistant')),
  permissions text[] not null default '{}',
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  check (accepted_at is null or revoked_at is null)
);

create unique index staff_invites_one_open_per_email
  on public.staff_invites (workspace_id, email)
  where accepted_at is null and revoked_at is null;
create index staff_invites_workspace_created_idx
  on public.staff_invites (workspace_id, created_at desc);

create policy profiles_select_workspace_team on public.profiles
for select to authenticated
using (exists (
  select 1 from public.staff_memberships m
  where m.user_id = id and m.status = 'active'
    and public.has_workspace_permission(m.workspace_id, 'team.read')
));

alter table public.staff_invites enable row level security;
revoke all on public.staff_invites from anon, authenticated;
grant select (id, workspace_id, email, role, permissions, expires_at, created_by, created_at, accepted_by, accepted_at, revoked_at)
  on public.staff_invites to authenticated;
grant all on public.staff_invites to service_role;

create policy staff_invites_read_team on public.staff_invites
for select to authenticated
using (public.has_workspace_permission(workspace_id, 'team.read'));

create function app_private.create_staff_invite(
  target_workspace uuid,
  target_email text,
  target_role text,
  target_permissions text[],
  raw_token text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  normalized_email text := lower(trim(target_email));
  invite_id uuid;
  clean_permissions text[] := coalesce(target_permissions, '{}');
begin
  if actor is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(target_workspace, 'workspace.manage') then
    raise exception 'Workspace administration permission not found' using errcode = '42501';
  end if;
  if normalized_email is null or length(normalized_email) > 254
    or normalized_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or target_role is null or target_role not in ('coach', 'assistant')
    or raw_token is null or length(raw_token) < 32 or length(raw_token) > 200
    or not clean_permissions <@ array[
      'workspace.read', 'team.read', 'students.read', 'students.manage',
      'exercises.read', 'exercises.manage', 'routines.manage', 'sessions.read',
      'sessions.manage', 'billing.read', 'billing.manage', 'privacy.manage', 'audit.read',
      'assessments.read', 'assessments.manage', 'files.read', 'files.manage'
    ]::text[] then
    raise exception 'Invalid staff invitation' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.staff_memberships m
    join auth.users u on u.id = m.user_id
    where m.workspace_id = target_workspace and m.status = 'active'
      and lower(coalesce(u.email, '')) = normalized_email
  ) then
    raise exception 'Staff member is already active' using errcode = '23505';
  end if;

  update public.staff_invites set revoked_at = now()
  where workspace_id = target_workspace and email = normalized_email
    and accepted_at is null and revoked_at is null;

  insert into public.staff_invites (workspace_id, email, role, permissions, token_hash, expires_at, created_by)
  values (
    target_workspace, normalized_email, target_role, clean_permissions,
    encode(extensions.digest(raw_token, 'sha256'), 'hex'), now() + interval '7 days', actor
  ) returning id into invite_id;

  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, actor, 'staff_invite.created', 'staff_invite', invite_id);
  return invite_id;
end;
$$;

create function app_private.accept_staff_invite(invitation_token text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  actor_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  target public.staff_invites;
begin
  if actor is null or actor_email = '' then
    raise exception 'Sign in with the invited email to accept this invitation' using errcode = '42501';
  end if;
  select * into target from public.staff_invites
  where token_hash = encode(extensions.digest(invitation_token, 'sha256'), 'hex')
  for update;
  if not found or target.accepted_at is not null or target.revoked_at is not null
    or target.expires_at <= now() or target.email <> actor_email then
    raise exception 'Invitation is unavailable or belongs to another email' using errcode = 'P0001';
  end if;
  insert into public.staff_memberships (workspace_id, user_id, role, permissions, status, revoked_at)
  values (target.workspace_id, actor, target.role, target.permissions, 'active', null)
  on conflict (workspace_id, user_id) do update
    set role = excluded.role, permissions = excluded.permissions, status = 'active', revoked_at = null;

  update public.staff_invites set accepted_by = actor, accepted_at = now()
  where id = target.id;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target.workspace_id, actor, 'staff_invite.accepted', 'staff_invite', target.id);
  return target.workspace_id;
end;
$$;

create function app_private.revoke_staff_membership(target_workspace uuid, target_member uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(target_workspace, 'workspace.manage') then
    raise exception 'Workspace administration permission not found' using errcode = '42501';
  end if;
  if target_member = auth.uid() or exists (
    select 1 from public.workspaces w where w.id = target_workspace and w.owner_id = target_member
  ) then
    raise exception 'The owner cannot be revoked as a staff member' using errcode = '22023';
  end if;
  update public.staff_memberships set status = 'revoked', revoked_at = coalesce(revoked_at, now())
  where workspace_id = target_workspace and user_id = target_member and status = 'active';
  if not found then return false; end if;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, auth.uid(), 'staff_membership.revoked', 'staff_membership', target_member);
  return true;
end;
$$;

create function app_private.update_staff_membership(
  target_workspace uuid,
  target_member uuid,
  target_role text,
  target_permissions text[]
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  clean_permissions text[] := coalesce(target_permissions, '{}');
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(target_workspace, 'workspace.manage') then
    raise exception 'Workspace administration permission not found' using errcode = '42501';
  end if;
  if target_member = auth.uid()
    or target_role is null or target_role not in ('coach', 'assistant')
    or not clean_permissions <@ array[
      'workspace.read', 'team.read', 'students.read', 'students.manage',
      'exercises.read', 'exercises.manage', 'routines.manage', 'sessions.read',
      'sessions.manage', 'billing.read', 'billing.manage', 'privacy.manage', 'audit.read',
      'assessments.read', 'assessments.manage', 'files.read', 'files.manage'
    ]::text[] then
    raise exception 'Invalid staff permissions' using errcode = '22023';
  end if;
  update public.staff_memberships set role = target_role, permissions = clean_permissions
  where workspace_id = target_workspace and user_id = target_member and status = 'active'
    and not exists (select 1 from public.workspaces w where w.id = target_workspace and w.owner_id = target_member);
  if not found then return false; end if;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, auth.uid(), 'staff_membership.updated', 'staff_membership', target_member);
  return true;
end;
$$;

create function public.create_staff_invite(
  target_workspace uuid, target_email text, target_role text, target_permissions text[], raw_token text
)
returns uuid language sql security invoker set search_path = public, pg_temp
as $$ select app_private.create_staff_invite($1, $2, $3, $4, $5); $$;

create function public.accept_staff_invite(invitation_token text)
returns uuid language sql security invoker set search_path = public, pg_temp
as $$ select app_private.accept_staff_invite($1); $$;

create function public.revoke_staff_membership(target_workspace uuid, target_member uuid)
returns boolean language sql security invoker set search_path = public, pg_temp
as $$ select app_private.revoke_staff_membership($1, $2); $$;

create function public.update_staff_membership(
  target_workspace uuid, target_member uuid, target_role text, target_permissions text[]
)
returns boolean language sql security invoker set search_path = public, pg_temp
as $$ select app_private.update_staff_membership($1, $2, $3, $4); $$;

revoke all on function app_private.create_staff_invite(uuid, text, text, text[], text) from public, anon;
revoke all on function app_private.accept_staff_invite(text) from public, anon;
revoke all on function app_private.revoke_staff_membership(uuid, uuid) from public, anon;
revoke all on function app_private.update_staff_membership(uuid, uuid, text, text[]) from public, anon;
grant execute on function app_private.create_staff_invite(uuid, text, text, text[], text) to authenticated;
grant execute on function app_private.accept_staff_invite(text) to authenticated;
grant execute on function app_private.revoke_staff_membership(uuid, uuid) to authenticated;
grant execute on function app_private.update_staff_membership(uuid, uuid, text, text[]) to authenticated;

revoke all on function public.create_staff_invite(uuid, text, text, text[], text) from public, anon;
revoke all on function public.accept_staff_invite(text) from public, anon;
revoke all on function public.revoke_staff_membership(uuid, uuid) from public, anon;
revoke all on function public.update_staff_membership(uuid, uuid, text, text[]) from public, anon;
grant execute on function public.create_staff_invite(uuid, text, text, text[], text) to authenticated;
grant execute on function public.accept_staff_invite(text) to authenticated;
grant execute on function public.revoke_staff_membership(uuid, uuid) to authenticated;
grant execute on function public.update_staff_membership(uuid, uuid, text, text[]) to authenticated;
