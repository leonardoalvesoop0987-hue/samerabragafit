alter table public.workspace_files
  add column deletion_started_at timestamptz,
  add column deletion_started_by uuid references public.profiles (id) on delete set null;

-- Production has the staff invite RLS policy but no API read grant.
grant select (id, workspace_id, email, role, expires_at, accepted_at, revoked_at)
  on public.staff_invites to authenticated;

update public.workspace_files
set deletion_started_at = deleted_at
where deleted_at is not null and deletion_started_at is null;

create or replace function app_private.can_read_workspace_file(target_file uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.workspace_files f
    join public.students s on s.workspace_id = f.workspace_id and s.id = f.student_id
    where f.id = target_file and f.deleted_at is null and f.upload_status = 'ready'
      and (
        (
          f.deletion_started_at is not null
          and (
            (f.deletion_started_by = (select auth.uid()) and s.profile_id = (select auth.uid()) and s.status = 'active')
            or public.has_workspace_permission(f.workspace_id, 'files.manage')
              and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
          )
        )
        or (
          f.deletion_started_at is null
          and (
            (s.profile_id = (select auth.uid()) and s.status = 'active')
            or public.has_workspace_permission(f.workspace_id, 'files.read')
            or public.has_workspace_permission(f.workspace_id, 'files.manage')
            or (
              f.invoice_id is not null and f.category = 'document'
              and (
                public.has_workspace_permission(f.workspace_id, 'billing.read')
                or public.has_workspace_permission(f.workspace_id, 'billing.manage')
              )
              and exists (
                select 1 from public.invoices i
                where i.id = f.invoice_id and i.workspace_id = f.workspace_id and i.student_id = f.student_id
              )
            )
          )
        )
      )
  );
$$;

create function app_private.begin_workspace_file_delete(target_file uuid)
returns public.workspace_files
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  target public.workspace_files;
  can_manage boolean;
  is_active_uploader boolean;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into target from public.workspace_files where id = target_file for update;
  if not found then raise exception 'File or delete permission not found' using errcode = '42501'; end if;
  can_manage := public.has_workspace_permission(target.workspace_id, 'files.manage');
  if target.deleted_at is not null then
    if target.deletion_started_by is distinct from actor and not can_manage
      or can_manage and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
      raise exception 'File or delete permission not found' using errcode = '42501';
    end if;
    return target;
  end if;
  if target.upload_status <> 'ready' then raise exception 'Only completed files can be removed' using errcode = '22023'; end if;

  is_active_uploader := target.uploaded_by = actor and exists (
    select 1 from public.students s
    where s.workspace_id = target.workspace_id and s.id = target.student_id
      and s.profile_id = actor and s.status = 'active'
  );
  if not is_active_uploader and not can_manage then
    raise exception 'File or delete permission not found' using errcode = '42501';
  end if;
  if can_manage and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA verification required' using errcode = '42501';
  end if;

  if target.deletion_started_at is null then
    update public.workspace_files
    set deletion_started_at = now(), deletion_started_by = actor
    where id = target.id returning * into target;
    insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
    values (target.workspace_id, actor, 'workspace_file.removal_started', 'workspace_file', target.id);
  end if;
  return target;
end;
$$;

create function app_private.complete_workspace_file_delete(target_file uuid)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  target public.workspace_files;
  can_manage boolean;
  is_active_uploader boolean;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into target from public.workspace_files where id = target_file for update;
  if not found then raise exception 'File or delete permission not found' using errcode = '42501'; end if;
  can_manage := public.has_workspace_permission(target.workspace_id, 'files.manage');
  if target.deleted_at is not null then
    if target.deletion_started_by is distinct from actor and not can_manage
      or can_manage and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
      raise exception 'File or delete permission not found' using errcode = '42501';
    end if;
    return true;
  end if;
  if target.deletion_started_at is null then raise exception 'File removal was not started' using errcode = '22023'; end if;

  is_active_uploader := target.uploaded_by = actor and exists (
    select 1 from public.students s
    where s.workspace_id = target.workspace_id and s.id = target.student_id
      and s.profile_id = actor and s.status = 'active'
  );
  if (target.deletion_started_by is distinct from actor and not can_manage) or (can_manage and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2') then
    raise exception 'File or delete permission not found' using errcode = '42501';
  end if;
  if target.deletion_started_by = actor and not is_active_uploader and not can_manage then
    raise exception 'File or delete permission not found' using errcode = '42501';
  end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'private-student-files' and o.name = target.object_path) then
    raise exception 'File object is still present' using errcode = '22023';
  end if;

  update public.workspace_files set deleted_at = now() where id = target.id;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target.workspace_id, actor, 'workspace_file.deleted', 'workspace_file', target.id);
  return true;
end;
$$;

create function public.begin_workspace_file_delete(target_file uuid)
returns public.workspace_files language sql security invoker set search_path = public, pg_temp
as $$ select app_private.begin_workspace_file_delete($1); $$;

create function public.complete_workspace_file_delete(target_file uuid)
returns boolean language sql security invoker set search_path = public, pg_temp
as $$ select app_private.complete_workspace_file_delete($1); $$;

revoke all on function app_private.begin_workspace_file_delete(uuid) from public, anon;
revoke all on function app_private.complete_workspace_file_delete(uuid) from public, anon;
grant execute on function app_private.begin_workspace_file_delete(uuid) to authenticated;
grant execute on function app_private.complete_workspace_file_delete(uuid) to authenticated;
revoke all on function public.begin_workspace_file_delete(uuid) from public, anon;
revoke all on function public.complete_workspace_file_delete(uuid) from public, anon;
grant execute on function public.begin_workspace_file_delete(uuid) to authenticated;
grant execute on function public.complete_workspace_file_delete(uuid) to authenticated;
-- Keep cached clients and the previous deployment compatible during rollout.
-- Completion still requires the Storage object to be absent.
create or replace function app_private.mark_workspace_file_deleted(target_file uuid)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  perform app_private.begin_workspace_file_delete(target_file);
  return app_private.complete_workspace_file_delete(target_file);
end;
$$;

drop policy if exists private_student_files_select on storage.objects;
create policy private_student_files_select on storage.objects for select to authenticated
using (bucket_id = 'private-student-files' and exists (
  select 1 from public.workspace_files f
  where f.object_path = name and f.deleted_at is null and f.deletion_started_at is null
    and f.upload_status = 'ready' and app_private.can_read_workspace_file(f.id)
));

drop policy if exists private_student_files_delete on storage.objects;
create policy private_student_files_delete on storage.objects for delete to authenticated
using (bucket_id = 'private-student-files' and exists (
  select 1 from public.workspace_files f
  where f.object_path = name and f.deleted_at is null and f.deletion_started_at is null and f.upload_status = 'ready'
    and (
      (f.uploaded_by = (select auth.uid()) and
        exists (
          select 1 from public.students s
          where s.workspace_id = f.workspace_id and s.id = f.student_id
            and s.profile_id = (select auth.uid()) and s.status = 'active'
        ))
      or public.has_workspace_permission(f.workspace_id, 'files.manage')
        and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    )
));

create function app_private.reissue_staff_invite(target_invite uuid, raw_token text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  target public.staff_invites;
  replacement_id uuid;
begin
  if actor is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Workspace administration permission not found' using errcode = '42501';
  end if;
  select * into target from public.staff_invites where id = target_invite for update;
  if not found or not public.has_workspace_permission(target.workspace_id, 'workspace.manage') then
    raise exception 'Workspace administration permission not found' using errcode = '42501';
  end if;
  if target.accepted_at is not null or target.revoked_at is not null
    or raw_token is null or length(raw_token) < 32 or length(raw_token) > 200 then
    raise exception 'Invalid staff invitation' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.staff_memberships m
    join auth.users u on u.id = m.user_id
    where m.workspace_id = target.workspace_id and m.status = 'active'
      and lower(coalesce(u.email, '')) = target.email
  ) then
    raise exception 'Staff member is already active' using errcode = '23505';
  end if;

  update public.staff_invites set revoked_at = now() where id = target.id;
  insert into public.staff_invites (workspace_id, email, role, permissions, token_hash, expires_at, created_by)
  values (
    target.workspace_id, target.email, target.role, target.permissions,
    encode(extensions.digest(raw_token, 'sha256'), 'hex'), now() + interval '7 days', actor
  ) returning id into replacement_id;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values
    (target.workspace_id, actor, 'staff_invite.reissued', 'staff_invite', target.id),
    (target.workspace_id, actor, 'staff_invite.created', 'staff_invite', replacement_id);
  return replacement_id;
end;
$$;

create function app_private.revoke_staff_invite(target_invite uuid)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  target public.staff_invites;
begin
  if actor is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Workspace administration permission not found' using errcode = '42501';
  end if;
  select * into target from public.staff_invites where id = target_invite for update;
  if not found or not public.has_workspace_permission(target.workspace_id, 'workspace.manage') then
    raise exception 'Workspace administration permission not found' using errcode = '42501';
  end if;
  if target.accepted_at is not null then raise exception 'Invitation is already accepted' using errcode = '22023'; end if;
  if target.revoked_at is not null then return false; end if;
  update public.staff_invites set revoked_at = now() where id = target.id;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target.workspace_id, actor, 'staff_invite.revoked', 'staff_invite', target.id);
  return true;
end;
$$;

create function public.reissue_staff_invite(target_invite uuid, raw_token text)
returns uuid language sql security invoker set search_path = public, pg_temp
as $$ select app_private.reissue_staff_invite($1, $2); $$;

create function public.revoke_staff_invite(target_invite uuid)
returns boolean language sql security invoker set search_path = public, pg_temp
as $$ select app_private.revoke_staff_invite($1); $$;

revoke all on function app_private.reissue_staff_invite(uuid, text) from public, anon;
revoke all on function app_private.revoke_staff_invite(uuid) from public, anon;
grant execute on function app_private.reissue_staff_invite(uuid, text) to authenticated;
grant execute on function app_private.revoke_staff_invite(uuid) to authenticated;
revoke all on function public.reissue_staff_invite(uuid, text) from public, anon;
revoke all on function public.revoke_staff_invite(uuid) from public, anon;
grant execute on function public.reissue_staff_invite(uuid, text) to authenticated;
grant execute on function public.revoke_staff_invite(uuid) to authenticated;
