create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.staff_memberships (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('coach', 'assistant')),
  permissions text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (workspace_id, user_id),
  check ((status = 'active' and revoked_at is null) or (status = 'revoked' and revoked_at is not null))
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  profile_id uuid unique references public.profiles (id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 1 and 160),
  email text,
  phone text,
  status text not null default 'pending' check (status in ('pending', 'active', 'inactive', 'deleted')),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email is null or email = lower(trim(email)))
);

create index students_workspace_status_idx on public.students (workspace_id, status);
create index students_workspace_name_idx on public.students (workspace_id, lower(full_name));

create table public.student_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  email text not null check (email = lower(trim(email))),
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  check ((accepted_at is null) or (accepted_by is not null and revoked_at is null)),
  check (expires_at > created_at)
);

create index student_invites_open_idx on public.student_invites (workspace_id, email)
  where accepted_at is null and revoked_at is null;

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (length(trim(action)) between 1 and 100),
  entity_type text not null check (length(trim(entity_type)) between 1 and 80),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index audit_events_workspace_created_idx on public.audit_events (workspace_id, created_at desc);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger workspaces_set_updated_at before update on public.workspaces
for each row execute function public.set_updated_at();
create trigger students_set_updated_at before update on public.students
for each row execute function public.set_updated_at();

create function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_auth_user();

create function public.has_workspace_permission(target_workspace uuid, target_permission text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = target_workspace and w.owner_id = (select auth.uid())
  ) or exists (
    select 1 from public.staff_memberships m
    where m.workspace_id = target_workspace
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and target_permission = any(m.permissions)
  );
$$;

create function public.is_workspace_student(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.students s
    where s.workspace_id = target_workspace
      and s.profile_id = (select auth.uid())
      and s.status = 'active'
  );
$$;

create function public.can_read_student_profile(target_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.students s
    where s.profile_id = target_profile
      and public.has_workspace_permission(s.workspace_id, 'students.read')
  );
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.has_workspace_permission(uuid, text) from public, anon;
revoke all on function public.is_workspace_student(uuid) from public, anon;
revoke all on function public.can_read_student_profile(uuid) from public, anon;
grant execute on function public.has_workspace_permission(uuid, text) to authenticated;
grant execute on function public.is_workspace_student(uuid) to authenticated;
grant execute on function public.can_read_student_profile(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.staff_memberships enable row level security;
alter table public.students enable row level security;
alter table public.student_invites enable row level security;
alter table public.audit_events enable row level security;

revoke all on public.profiles, public.workspaces, public.staff_memberships,
  public.students, public.student_invites, public.audit_events from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.workspaces, public.staff_memberships, public.audit_events to authenticated;
grant select, insert, update, delete on public.students to authenticated;
grant all on public.profiles, public.workspaces, public.staff_memberships,
  public.students, public.student_invites, public.audit_events to service_role;

create policy profiles_select_self_or_assigned_workspace on public.profiles
for select to authenticated
using (id = (select auth.uid()) or public.can_read_student_profile(id));

create policy profiles_update_self on public.profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy workspaces_select_members on public.workspaces
for select to authenticated
using (
  public.has_workspace_permission(id, 'workspace.read')
  or public.is_workspace_student(id)
);

create policy staff_memberships_select_scoped on public.staff_memberships
for select to authenticated
using (
  user_id = (select auth.uid())
  or public.has_workspace_permission(workspace_id, 'team.read')
);

create policy students_select_scoped on public.students
for select to authenticated
using (
  profile_id = (select auth.uid())
  or public.has_workspace_permission(workspace_id, 'students.read')
);

create policy students_insert_scoped on public.students
for insert to authenticated
with check (public.has_workspace_permission(workspace_id, 'students.manage'));

create policy students_update_scoped on public.students
for update to authenticated
using (public.has_workspace_permission(workspace_id, 'students.manage'))
with check (public.has_workspace_permission(workspace_id, 'students.manage'));

create policy students_delete_scoped on public.students
for delete to authenticated
using (public.has_workspace_permission(workspace_id, 'students.manage'));

create policy audit_events_select_scoped on public.audit_events
for select to authenticated
using (public.has_workspace_permission(workspace_id, 'audit.read'));

comment on table public.student_invites is 'Tokens persistidos somente como hash. Convite, consumo e revogação são feitos por função de servidor.';
comment on table public.audit_events is 'Eventos administrativos sem conteúdo livre de feedback, dados de saúde ou segredos.';
