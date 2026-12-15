create policy workspace_files_read_own_pending on public.workspace_files
for select to authenticated
using (
  upload_status = 'pending' and deleted_at is null
  and uploaded_by = (select auth.uid())
  and (
    exists (
      select 1 from public.students s
      where s.workspace_id = workspace_files.workspace_id and s.id = workspace_files.student_id
        and s.profile_id = (select auth.uid()) and s.status = 'active'
    )
    or (
      public.has_workspace_permission(workspace_id, 'files.manage')
      and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    )
  )
);

alter policy private_student_files_select on storage.objects
using (
  bucket_id = 'private-student-files' and exists (
    select 1 from public.workspace_files f
    where f.object_path = name and f.deleted_at is null and f.deletion_started_at is null
      and (
        (f.upload_status = 'ready' and app_private.can_read_workspace_file(f.id))
        or (f.upload_status = 'pending' and f.uploaded_by = (select auth.uid()))
      )
  )
);
