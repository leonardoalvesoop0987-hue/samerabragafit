alter table public.students
  add constraint students_workspace_id_id_key unique (workspace_id, id);

alter table public.student_invites
  drop constraint student_invites_student_id_fkey,
  drop constraint student_invites_check;

alter table public.student_invites
  add constraint student_invites_student_workspace_fkey
    foreign key (workspace_id, student_id)
    references public.students (workspace_id, id)
    on delete cascade,
  add constraint student_invites_acceptance_check
    check (accepted_at is null or revoked_at is null);

create or replace function public.has_workspace_permission(target_workspace uuid, target_permission text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select auth.jwt() ->> 'aal'), current_setting('request.jwt.claim.aal', true)) = 'aal2'
    and (
      exists (
        select 1 from public.workspaces w
        where w.id = target_workspace and w.owner_id = (select auth.uid())
      ) or exists (
        select 1 from public.staff_memberships m
        where m.workspace_id = target_workspace
          and m.user_id = (select auth.uid())
          and m.status = 'active'
          and target_permission = any(m.permissions)
      )
    );
$$;

create function public.get_my_account_area()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when exists (select 1 from public.workspaces w where w.owner_id = (select auth.uid()))
      or exists (select 1 from public.staff_memberships m where m.user_id = (select auth.uid()) and m.status = 'active')
      then 'coach'
    when exists (select 1 from public.students s where s.profile_id = (select auth.uid()) and s.status = 'active')
      then 'student'
    else null
  end;
$$;

create function public.create_student(target_workspace uuid, student_name text, student_email text, student_phone text default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_student_id uuid;
  normalized_email text := lower(trim(student_email));
begin
  if auth.uid() is null or not public.has_workspace_permission(target_workspace, 'students.manage') then
    raise exception 'Operation not permitted' using errcode = '42501';
  end if;
  if student_name is null or length(trim(student_name)) not between 1 and 160
    or normalized_email is null or position('@' in normalized_email) < 2 then
    raise exception 'Invalid student details' using errcode = '22023';
  end if;

  insert into public.students (workspace_id, full_name, email, phone, status, created_by)
  values (target_workspace, trim(student_name), normalized_email, nullif(trim(student_phone), ''), 'pending', auth.uid())
  returning id into new_student_id;

  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, auth.uid(), 'student.created', 'student', new_student_id);
  return new_student_id;
end;
$$;

create function public.create_student_invite(target_student uuid)
returns table(invite_id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  target record;
  raw_token text := encode(extensions.gen_random_bytes(32), 'hex');
  new_invite_id uuid;
  invite_expiry timestamptz := now() + interval '7 days';
begin
  if auth.uid() is null then
    raise exception 'Operation not permitted' using errcode = '42501';
  end if;

  select s.id, s.workspace_id, s.email, s.profile_id, s.status
  into target
  from public.students s
  where s.id = target_student
  for update;

  if not found or not public.has_workspace_permission(target.workspace_id, 'students.manage') then
    raise exception 'Operation not permitted' using errcode = '42501';
  end if;
  if target.status <> 'pending' or target.profile_id is not null or target.email is null then
    raise exception 'Student cannot be invited' using errcode = '22023';
  end if;

  update public.student_invites
  set revoked_at = now()
  where student_id = target.id and accepted_at is null and revoked_at is null;

  insert into public.student_invites (workspace_id, student_id, email, token_hash, expires_at, created_by)
  values (target.workspace_id, target.id, target.email, encode(extensions.digest(raw_token, 'sha256'), 'hex'), invite_expiry, auth.uid())
  returning id into new_invite_id;

  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target.workspace_id, auth.uid(), 'student_invite.created', 'student_invite', new_invite_id);

  return query select new_invite_id, raw_token, invite_expiry;
end;
$$;

create function public.revoke_student_invite(target_invite uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target record;
begin
  select i.workspace_id, i.accepted_at, i.revoked_at
  into target
  from public.student_invites i
  where i.id = target_invite
  for update;

  if not found or not public.has_workspace_permission(target.workspace_id, 'students.manage') then
    raise exception 'Invite is unavailable' using errcode = 'P0001';
  end if;
  if target.accepted_at is not null then
    raise exception 'Invite is unavailable' using errcode = 'P0001';
  end if;
  if target.revoked_at is null then
    update public.student_invites set revoked_at = now() where id = target_invite;
    insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
    values (target.workspace_id, auth.uid(), 'student_invite.revoked', 'student_invite', target_invite);
  end if;
  return true;
end;
$$;

create function public.accept_student_invite(invitation_token text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  target record;
  signed_in_email text := lower(trim(coalesce(auth.jwt() ->> 'email', current_setting('request.jwt.claim.email', true))));
  email_confirmed timestamptz;
  user_id uuid := auth.uid();
begin
  if user_id is null or invitation_token is null or length(invitation_token) < 32 then
    raise exception 'Invite is invalid or unavailable' using errcode = 'P0001';
  end if;

  select i.id, i.workspace_id, i.student_id, i.email, i.expires_at, i.accepted_at, i.revoked_at,
    s.profile_id, s.status as student_status, s.email as student_email
  into target
  from public.student_invites i
  join public.students s on s.id = i.student_id and s.workspace_id = i.workspace_id
  where i.token_hash = encode(extensions.digest(invitation_token, 'sha256'), 'hex')
  for update of i, s;

  if not found then
    raise exception 'Invite is invalid or unavailable' using errcode = 'P0001';
  end if;
  if target.accepted_at is not null or target.revoked_at is not null or target.expires_at <= now()
    or target.email <> signed_in_email or target.student_email <> target.email
    or target.student_status <> 'pending' or target.profile_id is not null then
    raise exception 'Invite is invalid or unavailable' using errcode = 'P0001';
  end if;

  select u.email_confirmed_at into email_confirmed from auth.users u where u.id = user_id;
  if email_confirmed is null then
    raise exception 'Invite is invalid or unavailable' using errcode = 'P0001';
  end if;

  update public.students
  set profile_id = user_id, status = 'active', updated_at = now()
  where id = target.student_id and workspace_id = target.workspace_id and status = 'pending' and profile_id is null;
  if not found then
    raise exception 'Invite is invalid or unavailable' using errcode = 'P0001';
  end if;

  update public.student_invites set accepted_by = user_id, accepted_at = now() where id = target.id;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target.workspace_id, user_id, 'student_invite.accepted', 'student_invite', target.id);
  return target.student_id;
end;
$$;

revoke all on function public.get_my_account_area() from public, anon;
revoke all on function public.create_student(uuid, text, text, text) from public, anon;
revoke all on function public.create_student_invite(uuid) from public, anon;
revoke all on function public.revoke_student_invite(uuid) from public, anon;
revoke all on function public.accept_student_invite(text) from public, anon;
grant execute on function public.get_my_account_area() to authenticated;
grant execute on function public.create_student(uuid, text, text, text) to authenticated;
grant execute on function public.create_student_invite(uuid) to authenticated;
grant execute on function public.revoke_student_invite(uuid) to authenticated;
grant execute on function public.accept_student_invite(text) to authenticated;

revoke insert, update, delete on public.students from authenticated;
grant select on public.students to authenticated;

drop policy students_select_scoped on public.students;
create policy students_select_scoped on public.students
for select to authenticated
using (
  (profile_id = (select auth.uid()) and status = 'active')
  or public.has_workspace_permission(workspace_id, 'students.read')
);
