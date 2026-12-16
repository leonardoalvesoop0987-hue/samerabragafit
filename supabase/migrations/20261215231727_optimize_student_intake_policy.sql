drop policy if exists student_intake_read on public.student_intake_profiles;
create policy student_intake_read on public.student_intake_profiles for select to authenticated using (
  exists (select 1 from public.students s where s.id = student_id and s.workspace_id = student_intake_profiles.workspace_id
    and s.status = 'active' and (s.profile_id = (select auth.uid()) or exists (
      select 1 from public.workspaces w where w.id = s.workspace_id and w.owner_id = (select auth.uid())
        and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
    )))
);
