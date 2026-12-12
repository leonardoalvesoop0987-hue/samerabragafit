alter table public.user_preferences
  add column assessment_updates boolean not null default true;

create table public.assessment_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  version integer not null check (version > 0),
  fields jsonb not null check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) between 1 and 12),
  active boolean not null default true,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create unique index assessment_templates_workspace_name_version_idx
  on public.assessment_templates (workspace_id, lower(name), version);

create index assessment_templates_workspace_active_idx
  on public.assessment_templates (workspace_id, active, lower(name));

create table public.student_assessments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  student_id uuid not null,
  template_id uuid not null,
  template_name text not null,
  template_version integer not null,
  fields_snapshot jsonb not null check (jsonb_typeof(fields_snapshot) = 'array'),
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  status text not null default 'requested' check (status in ('requested', 'submitted', 'reviewed', 'cancelled')),
  requested_by uuid not null references public.profiles (id) on delete restrict,
  submitted_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  result_note text check (result_note is null or length(result_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, student_id) references public.students (workspace_id, id) on delete cascade,
  foreign key (workspace_id, template_id) references public.assessment_templates (workspace_id, id) on delete restrict,
  check ((status = 'requested' and submitted_at is null and reviewed_at is null)
    or (status = 'submitted' and submitted_at is not null and reviewed_at is null)
    or (status = 'reviewed' and submitted_at is not null and reviewed_at is not null)
    or status = 'cancelled')
);

create index student_assessments_student_created_idx on public.student_assessments (student_id, created_at desc);
create index student_assessments_workspace_status_idx on public.student_assessments (workspace_id, status, created_at desc);
create unique index student_assessments_one_open_template_idx
  on public.student_assessments (student_id, template_id)
  where status in ('requested', 'submitted');

create table public.workspace_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  student_id uuid not null,
  uploaded_by uuid not null references public.profiles (id) on delete restrict,
  category text not null check (category in ('document', 'assessment_attachment', 'progress_photo')),
  file_name text not null check (length(trim(file_name)) between 1 and 160),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  byte_size integer not null check (byte_size between 1 and 15728640),
  object_path text not null unique,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, student_id) references public.students (workspace_id, id) on delete cascade,
  check (object_path like workspace_id::text || '/' || student_id::text || '/%')
);

create index workspace_files_student_created_idx on public.workspace_files (student_id, created_at desc) where deleted_at is null;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  recipient_user_id uuid not null references public.profiles (id) on delete cascade,
  category text not null check (category in ('training', 'billing', 'assessment', 'account')),
  title text not null check (length(trim(title)) between 1 and 120),
  body text not null check (length(trim(body)) between 1 and 280),
  route text not null check (route in ('/(student)/training', '/student-invoices', '/assessments', '/(coach)/feedbacks', '/privacy')),
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (recipient_user_id, dedupe_key)
);

create index notifications_recipient_created_idx on public.notifications (recipient_user_id, created_at desc);

create function app_private.publish_assessment_template(target_workspace uuid, template_name text, target_fields jsonb)
returns public.assessment_templates
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  normalized_name text := trim(template_name);
  next_version integer;
  result public.assessment_templates;
  field_item jsonb;
  field_key text;
  keys text[] := '{}';
begin
  if actor is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(target_workspace, 'assessments.manage') then
    raise exception 'Assessment administration permission not found' using errcode = '42501';
  end if;
  if normalized_name is null or length(normalized_name) not between 1 and 120
    or target_fields is null or jsonb_typeof(target_fields) <> 'array' then
    raise exception 'Invalid assessment template' using errcode = '22023';
  end if;
  if jsonb_array_length(target_fields) not between 1 and 12 then
    raise exception 'Invalid assessment template' using errcode = '22023';
  end if;
  for field_item in select value from jsonb_array_elements(target_fields)
  loop
    field_key := field_item ->> 'key';
    if jsonb_typeof(field_item) <> 'object'
      or field_key is null or field_key !~ '^[a-z][a-z0-9_]{1,39}$'
      or length(coalesce(field_item ->> 'label', '')) not between 1 and 100
      or coalesce(field_item ->> 'required', 'false') not in ('true', 'false')
      or field_key = any(keys) then
      raise exception 'Invalid assessment field' using errcode = '22023';
    end if;
    keys := array_append(keys, field_key);
  end loop;
  select coalesce(max(version), 0) + 1 into next_version
  from public.assessment_templates
  where workspace_id = target_workspace and lower(name) = lower(normalized_name);
  update public.assessment_templates set active = false
  where workspace_id = target_workspace and lower(name) = lower(normalized_name) and active;
  insert into public.assessment_templates (workspace_id, name, version, fields, created_by)
  values (target_workspace, normalized_name, next_version, target_fields, actor)
  returning * into result;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, actor, 'assessment_template.published', 'assessment_template', result.id);
  return result;
end;
$$;

create function app_private.request_student_assessment(target_student uuid, target_template uuid)
returns public.student_assessments
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  target record;
  template public.assessment_templates;
  result public.student_assessments;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select id, workspace_id, status into target from public.students where id = target_student;
  if not found or target.status <> 'active'
    or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(target.workspace_id, 'assessments.manage') then
    raise exception 'Student or assessment permission not found' using errcode = '42501';
  end if;
  select * into template from public.assessment_templates
  where id = target_template and workspace_id = target.workspace_id and active;
  if not found then raise exception 'Active assessment template not found' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_student::text || ':' || target_template::text, 0));
  select * into result from public.student_assessments
  where student_id = target.id and template_id = target_template and status in ('requested', 'submitted')
  order by created_at desc limit 1 for update;
  if found then return result; end if;
  insert into public.student_assessments (
    workspace_id, student_id, template_id, template_name, template_version, fields_snapshot, requested_by
  ) values (
    target.workspace_id, target.id, template.id, template.name, template.version, template.fields, actor
  ) returning * into result;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target.workspace_id, actor, 'assessment.requested', 'student_assessment', result.id);
  return result;
end;
$$;

create function app_private.submit_student_assessment(target_assessment uuid, target_answers jsonb)
returns public.student_assessments
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  assessment public.student_assessments;
  allowed_keys text[];
  field_item jsonb;
begin
  if actor is null or target_answers is null or jsonb_typeof(target_answers) <> 'object' or octet_length(target_answers::text) > 20000 then
    raise exception 'Invalid assessment answers' using errcode = '22023';
  end if;
  select a.* into assessment from public.student_assessments a
  join public.students s on s.workspace_id = a.workspace_id and s.id = a.student_id
  where a.id = target_assessment and s.profile_id = actor and s.status = 'active'
  for update of a;
  if not found then raise exception 'Assessment request not found' using errcode = '42501'; end if;
  if assessment.status = 'submitted' and assessment.answers = target_answers then return assessment; end if;
  if assessment.status <> 'requested' then raise exception 'Assessment cannot be submitted in this state' using errcode = '22023'; end if;
  select coalesce(array_agg(value ->> 'key'), '{}') into allowed_keys from jsonb_array_elements(assessment.fields_snapshot);
  if target_answers - allowed_keys <> '{}'::jsonb then raise exception 'Unknown assessment fields' using errcode = '22023'; end if;
  for field_item in select value from jsonb_array_elements(assessment.fields_snapshot)
  loop
    if coalesce((field_item ->> 'required')::boolean, false)
      and nullif(trim(target_answers ->> (field_item ->> 'key')), '') is null then
      raise exception 'Required assessment response is missing' using errcode = '22023';
    end if;
  end loop;
  update public.student_assessments set answers = target_answers, status = 'submitted', submitted_at = now()
  where id = target_assessment returning * into assessment;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (assessment.workspace_id, actor, 'assessment.submitted', 'student_assessment', assessment.id);
  return assessment;
end;
$$;

create function app_private.review_student_assessment(target_assessment uuid, review_note text)
returns public.student_assessments
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  assessment public.student_assessments;
begin
  if actor is null or review_note is null or length(trim(review_note)) not between 1 and 2000 then
    raise exception 'Invalid assessment review' using errcode = '22023';
  end if;
  select * into assessment from public.student_assessments where id = target_assessment for update;
  if not found or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(assessment.workspace_id, 'assessments.manage') then
    raise exception 'Assessment or review permission not found' using errcode = '42501';
  end if;
  if assessment.status = 'reviewed' and assessment.result_note = trim(review_note) then return assessment; end if;
  if assessment.status <> 'submitted' then raise exception 'Only submitted assessments can be reviewed' using errcode = '22023'; end if;
  update public.student_assessments set status = 'reviewed', result_note = trim(review_note), reviewed_by = actor, reviewed_at = now()
  where id = target_assessment returning * into assessment;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (assessment.workspace_id, actor, 'assessment.reviewed', 'student_assessment', assessment.id);
  return assessment;
end;
$$;

create function app_private.can_read_workspace_file(target_file uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.workspace_files f
    join public.students s on s.workspace_id = f.workspace_id and s.id = f.student_id
    where f.id = target_file and f.deleted_at is null
      and ((s.profile_id = (select auth.uid()) and s.status = 'active')
        or public.has_workspace_permission(f.workspace_id, 'files.read')
        or public.has_workspace_permission(f.workspace_id, 'files.manage'))
  );
$$;

create function app_private.register_workspace_file(
  target_student uuid, target_file_name text, target_mime_type text, target_byte_size integer, target_category text
)
returns public.workspace_files
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  target record;
  safe_name text := left(regexp_replace(trim(target_file_name), '[^[:alnum:]_. -]', '_', 'g'), 160);
  file_ext text;
  result public.workspace_files;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select id, workspace_id, profile_id, status into target from public.students where id = target_student;
  if not found or target.status <> 'active'
    or target_category is null or target_category not in ('document', 'assessment_attachment', 'progress_photo')
    or target_mime_type is null or target_mime_type not in ('application/pdf', 'image/jpeg', 'image/png')
    or target_byte_size is null or target_byte_size not between 1 and 15728640
    or safe_name is null or safe_name = '' then
    raise exception 'Invalid file metadata' using errcode = '22023';
  end if;
  if not (
    public.has_workspace_permission(target.workspace_id, 'files.manage')
    or target.profile_id = actor and target_category in ('assessment_attachment', 'progress_photo')
  ) then raise exception 'File upload permission not found' using errcode = '42501'; end if;
  if public.has_workspace_permission(target.workspace_id, 'files.manage')
    and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA verification required' using errcode = '42501';
  end if;
  file_ext := case target_mime_type when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg' else 'png' end;
  insert into public.workspace_files (workspace_id, student_id, uploaded_by, category, file_name, mime_type, byte_size, object_path)
  values (
    target.workspace_id, target.id, actor, target_category, safe_name, target_mime_type, target_byte_size,
    target.workspace_id::text || '/' || target.id::text || '/' || gen_random_uuid()::text || '.' || file_ext
  ) returning * into result;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target.workspace_id, actor, 'workspace_file.registered', 'workspace_file', result.id);
  return result;
end;
$$;

create function app_private.mark_workspace_file_deleted(target_file uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  target public.workspace_files;
begin
  select * into target from public.workspace_files where id = target_file and deleted_at is null for update;
  if not found or not (
    target.uploaded_by = auth.uid()
    or public.has_workspace_permission(target.workspace_id, 'files.manage')
  ) then raise exception 'File or delete permission not found' using errcode = '42501'; end if;
  if target.uploaded_by <> auth.uid() and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'MFA verification required' using errcode = '42501';
  end if;
  update public.workspace_files set deleted_at = now() where id = target.id;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target.workspace_id, auth.uid(), 'workspace_file.deleted', 'workspace_file', target.id);
  return true;
end;
$$;

create function public.publish_assessment_template(target_workspace uuid, template_name text, target_fields jsonb)
returns public.assessment_templates language sql security invoker set search_path = public, pg_temp
as $$ select app_private.publish_assessment_template($1, $2, $3); $$;
create function public.request_student_assessment(target_student uuid, target_template uuid)
returns public.student_assessments language sql security invoker set search_path = public, pg_temp
as $$ select app_private.request_student_assessment($1, $2); $$;
create function public.submit_student_assessment(target_assessment uuid, target_answers jsonb)
returns public.student_assessments language sql security invoker set search_path = public, pg_temp
as $$ select app_private.submit_student_assessment($1, $2); $$;
create function public.review_student_assessment(target_assessment uuid, review_note text)
returns public.student_assessments language sql security invoker set search_path = public, pg_temp
as $$ select app_private.review_student_assessment($1, $2); $$;
create function public.register_workspace_file(target_student uuid, target_file_name text, target_mime_type text, target_byte_size integer, target_category text)
returns public.workspace_files language sql security invoker set search_path = public, pg_temp
as $$ select app_private.register_workspace_file($1, $2, $3, $4, $5); $$;
create function public.mark_workspace_file_deleted(target_file uuid)
returns boolean language sql security invoker set search_path = public, pg_temp
as $$ select app_private.mark_workspace_file_deleted($1); $$;

revoke all on function app_private.publish_assessment_template(uuid, text, jsonb) from public, anon;
revoke all on function app_private.request_student_assessment(uuid, uuid) from public, anon;
revoke all on function app_private.submit_student_assessment(uuid, jsonb) from public, anon;
revoke all on function app_private.review_student_assessment(uuid, text) from public, anon;
revoke all on function app_private.can_read_workspace_file(uuid) from public, anon;
revoke all on function app_private.register_workspace_file(uuid, text, text, integer, text) from public, anon;
revoke all on function app_private.mark_workspace_file_deleted(uuid) from public, anon;
grant execute on function app_private.publish_assessment_template(uuid, text, jsonb) to authenticated;
grant execute on function app_private.request_student_assessment(uuid, uuid) to authenticated;
grant execute on function app_private.submit_student_assessment(uuid, jsonb) to authenticated;
grant execute on function app_private.review_student_assessment(uuid, text) to authenticated;
grant execute on function app_private.can_read_workspace_file(uuid) to authenticated;
grant execute on function app_private.register_workspace_file(uuid, text, text, integer, text) to authenticated;
grant execute on function app_private.mark_workspace_file_deleted(uuid) to authenticated;

revoke all on function public.publish_assessment_template(uuid, text, jsonb) from public, anon;
revoke all on function public.request_student_assessment(uuid, uuid) from public, anon;
revoke all on function public.submit_student_assessment(uuid, jsonb) from public, anon;
revoke all on function public.review_student_assessment(uuid, text) from public, anon;
revoke all on function public.register_workspace_file(uuid, text, text, integer, text) from public, anon;
revoke all on function public.mark_workspace_file_deleted(uuid) from public, anon;
grant execute on function public.publish_assessment_template(uuid, text, jsonb) to authenticated;
grant execute on function public.request_student_assessment(uuid, uuid) to authenticated;
grant execute on function public.submit_student_assessment(uuid, jsonb) to authenticated;
grant execute on function public.review_student_assessment(uuid, text) to authenticated;
grant execute on function public.register_workspace_file(uuid, text, text, integer, text) to authenticated;
grant execute on function public.mark_workspace_file_deleted(uuid) to authenticated;

alter table public.assessment_templates enable row level security;
alter table public.student_assessments enable row level security;
alter table public.workspace_files enable row level security;
alter table public.notifications enable row level security;
revoke all on public.assessment_templates, public.student_assessments, public.workspace_files, public.notifications from anon, authenticated;
grant select on public.assessment_templates, public.student_assessments, public.workspace_files, public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.assessment_templates, public.student_assessments, public.workspace_files, public.notifications to service_role;

create policy assessment_templates_read_scoped on public.assessment_templates for select to authenticated
using (public.has_workspace_permission(workspace_id, 'assessments.read')
  or public.has_workspace_permission(workspace_id, 'assessments.manage') or public.is_workspace_student(workspace_id));
create policy student_assessments_read_scoped on public.student_assessments for select to authenticated
using (
  exists (select 1 from public.students s where s.workspace_id = student_assessments.workspace_id
    and s.id = student_assessments.student_id and s.profile_id = (select auth.uid()) and s.status = 'active')
  or public.has_workspace_permission(workspace_id, 'assessments.read')
  or public.has_workspace_permission(workspace_id, 'assessments.manage')
);
create policy workspace_files_read_scoped on public.workspace_files for select to authenticated
using (app_private.can_read_workspace_file(id));
create policy notifications_read_own on public.notifications for select to authenticated
using (recipient_user_id = (select auth.uid()));
create policy notifications_update_read_own on public.notifications for update to authenticated
using (recipient_user_id = (select auth.uid())) with check (recipient_user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('private-student-files', 'private-student-files', false, 15728640, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy private_student_files_select on storage.objects for select to authenticated
using (bucket_id = 'private-student-files' and exists (
  select 1 from public.workspace_files f where f.object_path = name and f.deleted_at is null
    and app_private.can_read_workspace_file(f.id)
));
create policy private_student_files_insert on storage.objects for insert to authenticated
with check (bucket_id = 'private-student-files' and exists (
  select 1 from public.workspace_files f where f.object_path = name and f.deleted_at is null
    and f.uploaded_by = (select auth.uid()) and app_private.can_read_workspace_file(f.id)
));
create policy private_student_files_delete on storage.objects for delete to authenticated
using (bucket_id = 'private-student-files' and exists (
  select 1 from public.workspace_files f where f.object_path = name and f.deleted_at is null
    and (f.uploaded_by = (select auth.uid()) or public.has_workspace_permission(f.workspace_id, 'files.manage'))
));

create function app_private.notify_account_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  recipient uuid;
  workspace_owner uuid;
  category_value text;
  title_value text;
  body_value text;
  route_value text;
  dedupe_value text;
  enabled boolean := true;
begin
  if tg_table_name = 'invoices' then
    select s.profile_id into recipient from public.students s where s.id = new.student_id;
    if recipient is null then return new; end if;
    category_value := 'billing';
    route_value := '/student-invoices';
    if tg_op = 'INSERT' then
      title_value := 'Nova fatura'; body_value := 'A consultoria registrou uma fatura para sua conta.';
      dedupe_value := 'invoice:' || new.id::text || ':issued';
    elsif new.status is distinct from old.status and new.status = 'paid' then
      title_value := 'Pagamento registrado'; body_value := 'A consultoria registrou a baixa de uma fatura.';
      dedupe_value := 'invoice:' || new.id::text || ':paid';
    else return new;
    end if;
    select coalesce((select p.billing_updates from public.user_preferences p where p.user_id = recipient), true) into enabled;
  elsif tg_table_name = 'student_assessments' then
    if tg_op = 'INSERT' then
      select s.profile_id into recipient from public.students s where s.id = new.student_id;
      if recipient is null then return new; end if;
      category_value := 'assessment'; title_value := 'Avaliação solicitada';
      body_value := 'A consultoria enviou uma avaliação para você responder.';
      route_value := '/assessments'; dedupe_value := 'assessment:' || new.id::text || ':requested';
      select coalesce((select p.assessment_updates from public.user_preferences p where p.user_id = recipient), true) into enabled;
    elsif new.status is distinct from old.status and new.status = 'submitted' then
      select w.owner_id into recipient from public.workspaces w where w.id = new.workspace_id;
      if recipient is null then return new; end if;
      category_value := 'assessment'; title_value := 'Avaliação respondida';
      body_value := 'Um aluno enviou respostas para revisão.';
      route_value := '/assessments'; dedupe_value := 'assessment:' || new.id::text || ':submitted';
      select coalesce((select p.assessment_updates from public.user_preferences p where p.user_id = recipient), true) into enabled;
    elsif new.status is distinct from old.status and new.status = 'reviewed' then
      select s.profile_id into recipient from public.students s where s.id = new.student_id;
      if recipient is null then return new; end if;
      category_value := 'assessment'; title_value := 'Resultado disponível';
      body_value := 'A consultoria revisou sua avaliação.';
      route_value := '/assessments'; dedupe_value := 'assessment:' || new.id::text || ':reviewed';
      select coalesce((select p.assessment_updates from public.user_preferences p where p.user_id = recipient), true) into enabled;
    else return new;
    end if;
  else
    return new;
  end if;
  if enabled then
    insert into public.notifications (workspace_id, recipient_user_id, category, title, body, route, dedupe_key)
    values (new.workspace_id, recipient, category_value, title_value, body_value, route_value, dedupe_value)
    on conflict (recipient_user_id, dedupe_key) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function app_private.notify_account_event() from public, anon, authenticated;
create trigger invoice_notifications after insert or update of status on public.invoices
for each row execute function app_private.notify_account_event();
create trigger assessment_notifications after insert or update of status on public.student_assessments
for each row execute function app_private.notify_account_event();

create function app_private.notify_training_session()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  recipient uuid;
  enabled boolean;
begin
  select w.owner_id into recipient from public.workspaces w where w.id = new.workspace_id;
  if recipient is null then return new; end if;
  select coalesce((select p.training_updates from public.user_preferences p where p.user_id = recipient), true) into enabled;
  if enabled then
    insert into public.notifications (workspace_id, recipient_user_id, category, title, body, route, dedupe_key)
    values (
      new.workspace_id, recipient, 'training', 'Treino sincronizado',
      'Um aluno concluiu uma sessão de treino.', '/(coach)/feedbacks', 'training-session:' || new.id::text
    ) on conflict (recipient_user_id, dedupe_key) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function app_private.notify_training_session() from public, anon, authenticated;
create trigger training_session_notifications after insert on public.training_sessions
for each row execute function app_private.notify_training_session();

create trigger assessment_templates_touch before update on public.assessment_templates
for each row execute function app_private.touch_account_record();
create trigger student_assessments_touch before update on public.student_assessments
for each row execute function app_private.touch_account_record();

comment on table public.student_assessments is 'Avaliações privadas com modelo e versão congelados no envio; respostas e resultados só são visíveis ao aluno e à equipe autorizada.';
comment on table public.workspace_files is 'Metadados para objetos privados no bucket private-student-files; caminhos são sempre ligados ao espaço e ao aluno.';
comment on table public.notifications is 'Central de avisos no app com eventos deduplicados; push depende da configuração do dispositivo e do serviço de entrega.';
