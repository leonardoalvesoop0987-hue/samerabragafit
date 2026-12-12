alter table public.workspace_files
  add column invoice_id uuid references public.invoices (id) on delete set null,
  add column upload_request_id uuid,
  add column upload_status text not null default 'ready' check (upload_status in ('pending', 'ready'));

create unique index workspace_files_upload_request_idx
  on public.workspace_files (uploaded_by, upload_request_id)
  where upload_request_id is not null;

create index workspace_files_invoice_idx
  on public.workspace_files (invoice_id, created_at desc)
  where invoice_id is not null and deleted_at is null and upload_status = 'ready';

create or replace function app_private.can_read_workspace_file(target_file uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.workspace_files f
    join public.students s on s.workspace_id = f.workspace_id and s.id = f.student_id
    where f.id = target_file and f.deleted_at is null and f.upload_status = 'ready'
      and ((s.profile_id = (select auth.uid()) and s.status = 'active')
        or public.has_workspace_permission(f.workspace_id, 'files.read')
        or public.has_workspace_permission(f.workspace_id, 'files.manage'))
  );
$$;

create function app_private.begin_workspace_file_upload(
  target_student uuid,
  target_file_name text,
  target_mime_type text,
  target_byte_size integer,
  target_category text,
  client_request_id uuid,
  target_invoice uuid
)
returns public.workspace_files
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  student_row public.students;
  invoice_row public.invoices;
  existing public.workspace_files;
  result public.workspace_files;
  safe_name text := left(regexp_replace(trim(target_file_name), '[^[:alnum:]_. -]', '_', 'g'), 160);
  file_ext text;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if client_request_id is null then raise exception 'Upload request ID required' using errcode = '22023'; end if;

  select * into existing from public.workspace_files
  where uploaded_by = actor and upload_request_id = client_request_id for update;
  if found then
    if existing.deleted_at is not null
      or existing.student_id <> target_student
      or existing.file_name <> safe_name
      or existing.mime_type <> target_mime_type
      or existing.byte_size <> target_byte_size
      or existing.category <> target_category
      or existing.invoice_id is distinct from target_invoice then
      raise exception 'Upload request does not match its original file' using errcode = '22023';
    end if;
    return existing;
  end if;

  select * into student_row from public.students where id = target_student;
  if not found or student_row.status <> 'active'
    or target_category is null or target_category not in ('document', 'assessment_attachment', 'progress_photo')
    or target_mime_type is null or target_mime_type not in ('application/pdf', 'image/jpeg', 'image/png')
    or target_byte_size is null or target_byte_size not between 1 and 15728640
    or safe_name is null or safe_name = '' then
    raise exception 'Invalid file metadata' using errcode = '22023';
  end if;

  if target_invoice is not null then
    select * into invoice_row from public.invoices
    where id = target_invoice and workspace_id = student_row.workspace_id and student_id = student_row.id;
    if not found or student_row.profile_id <> actor or target_category <> 'document' then
      raise exception 'Invoice or invoice proof permission not found' using errcode = '42501';
    end if;
  end if;

  if not (
    public.has_workspace_permission(student_row.workspace_id, 'files.manage')
    or student_row.profile_id = actor and target_category in ('assessment_attachment', 'progress_photo')
    or target_invoice is not null and student_row.profile_id = actor and target_category = 'document'
  ) then raise exception 'File upload permission not found' using errcode = '42501'; end if;
  if public.has_workspace_permission(student_row.workspace_id, 'files.manage')
    and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA verification required' using errcode = '42501';
  end if;

  file_ext := case target_mime_type when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg' else 'png' end;
  insert into public.workspace_files (
    workspace_id, student_id, uploaded_by, category, file_name, mime_type, byte_size,
    object_path, invoice_id, upload_request_id, upload_status
  ) values (
    student_row.workspace_id, student_row.id, actor, target_category, safe_name, target_mime_type, target_byte_size,
    student_row.workspace_id::text || '/' || student_row.id::text || '/' || gen_random_uuid()::text || '.' || file_ext,
    target_invoice, client_request_id, 'pending'
  ) returning * into result;

  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (student_row.workspace_id, actor, 'workspace_file.upload_started', 'workspace_file', result.id);
  return result;
end;
$$;

create function app_private.complete_workspace_file_upload(target_file uuid)
returns public.workspace_files
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  result public.workspace_files;
begin
  select * into result from public.workspace_files where id = target_file and deleted_at is null for update;
  if not found or result.uploaded_by <> auth.uid() then
    raise exception 'File or upload permission not found' using errcode = '42501';
  end if;
  if result.upload_status = 'ready' then return result; end if;
  if not (
    exists (select 1 from public.students s where s.id = result.student_id and s.status = 'active' and s.profile_id = auth.uid())
    or public.has_workspace_permission(result.workspace_id, 'files.manage')
  ) then raise exception 'File upload permission not found' using errcode = '42501'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'private-student-files' and o.name = result.object_path) then
    raise exception 'Uploaded object was not found' using errcode = '22023';
  end if;
  if public.has_workspace_permission(result.workspace_id, 'files.manage')
    and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA verification required' using errcode = '42501';
  end if;
  update public.workspace_files set upload_status = 'ready' where id = result.id returning * into result;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (result.workspace_id, auth.uid(), 'workspace_file.upload_completed', 'workspace_file', result.id);
  return result;
end;
$$;

create function public.begin_workspace_file_upload(
  target_student uuid,
  target_file_name text,
  target_mime_type text,
  target_byte_size integer,
  target_category text,
  client_request_id uuid,
  target_invoice uuid
)
returns public.workspace_files
language sql security invoker set search_path = public, pg_temp
as $$ select app_private.begin_workspace_file_upload($1, $2, $3, $4, $5, $6, $7); $$;

create function public.complete_workspace_file_upload(target_file uuid)
returns public.workspace_files
language sql security invoker set search_path = public, pg_temp
as $$ select app_private.complete_workspace_file_upload($1); $$;

revoke all on function app_private.begin_workspace_file_upload(uuid, text, text, integer, text, uuid, uuid) from public, anon;
revoke all on function app_private.complete_workspace_file_upload(uuid) from public, anon;
grant execute on function app_private.begin_workspace_file_upload(uuid, text, text, integer, text, uuid, uuid) to authenticated;
grant execute on function app_private.complete_workspace_file_upload(uuid) to authenticated;
revoke all on function public.begin_workspace_file_upload(uuid, text, text, integer, text, uuid, uuid) from public, anon;
revoke all on function public.complete_workspace_file_upload(uuid) from public, anon;
grant execute on function public.begin_workspace_file_upload(uuid, text, text, integer, text, uuid, uuid) to authenticated;
grant execute on function public.complete_workspace_file_upload(uuid) to authenticated;

drop policy if exists private_student_files_select on storage.objects;
create policy private_student_files_select on storage.objects for select to authenticated
using (bucket_id = 'private-student-files' and exists (
  select 1 from public.workspace_files f where f.object_path = name and f.deleted_at is null
    and (
      f.upload_status = 'ready' and app_private.can_read_workspace_file(f.id)
      or f.upload_status = 'pending' and f.uploaded_by = (select auth.uid())
    )
));

drop policy if exists private_student_files_insert on storage.objects;
create policy private_student_files_insert on storage.objects for insert to authenticated
with check (bucket_id = 'private-student-files' and exists (
  select 1 from public.workspace_files f where f.object_path = name and f.deleted_at is null
    and f.upload_status = 'pending' and f.uploaded_by = (select auth.uid())
));

drop policy if exists private_student_files_update on storage.objects;
create policy private_student_files_update on storage.objects for update to authenticated
using (bucket_id = 'private-student-files' and exists (
  select 1 from public.workspace_files f where f.object_path = name and f.deleted_at is null
    and f.upload_status = 'pending' and f.uploaded_by = (select auth.uid())
))
with check (bucket_id = 'private-student-files' and exists (
  select 1 from public.workspace_files f where f.object_path = name and f.deleted_at is null
    and f.upload_status = 'pending' and f.uploaded_by = (select auth.uid())
));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('private-profile-avatars', 'private-profile-avatars', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function app_private.can_read_profile_avatar(target_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select target_user = (select auth.uid()) or exists (
    select 1 from public.students s
    where s.profile_id = target_user and s.status = 'active'
      and public.has_workspace_permission(s.workspace_id, 'students.read')
  );
$$;

create function app_private.set_my_profile_avatar(target_path text)
returns text language plpgsql security definer set search_path = public, storage, pg_temp
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if target_path is not null and (
    target_path !~ ('^' || actor::text || '/[^/]+\.(jpg|png)$')
    or not exists (select 1 from storage.objects o where o.bucket_id = 'private-profile-avatars' and o.name = target_path)
  ) then raise exception 'Avatar path is invalid or missing' using errcode = '22023'; end if;
  update public.profiles set avatar_path = target_path, updated_at = now() where id = actor;
  if not found then raise exception 'Profile not found' using errcode = 'P0002'; end if;
  return target_path;
end;
$$;

create function public.set_my_profile_avatar(target_path text)
returns text language sql security invoker set search_path = public, pg_temp
as $$ select app_private.set_my_profile_avatar($1); $$;

revoke all on function app_private.can_read_profile_avatar(uuid) from public, anon;
revoke all on function app_private.set_my_profile_avatar(text) from public, anon;
grant execute on function app_private.can_read_profile_avatar(uuid) to authenticated;
grant execute on function app_private.set_my_profile_avatar(text) to authenticated;
revoke all on function public.set_my_profile_avatar(text) from public, anon;
grant execute on function public.set_my_profile_avatar(text) to authenticated;
revoke update on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

create policy private_profile_avatars_select on storage.objects for select to authenticated
using (bucket_id = 'private-profile-avatars' and app_private.can_read_profile_avatar(
  case when split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(name, '/', 1)::uuid else null end
));
create policy private_profile_avatars_insert on storage.objects for insert to authenticated
with check (bucket_id = 'private-profile-avatars' and split_part(name, '/', 1) = (select auth.uid())::text);
create policy private_profile_avatars_delete on storage.objects for delete to authenticated
using (bucket_id = 'private-profile-avatars' and split_part(name, '/', 1) = (select auth.uid())::text);
