-- Availability belongs to the published version. Existing prescriptions have no scheduled days.
alter table public.training_routines add column archived_at timestamptz;
alter table public.training_routine_versions
  add column available_from timestamptz,
  add column available_until timestamptz,
  add column weekdays integer[] not null default '{}'
    check (weekdays <@ array[1,2,3,4,5,6,7] and cardinality(weekdays) <= 7);
alter table public.training_routine_items add column student_observation text not null default ''
  check (length(student_observation) <= 1000);
alter table public.training_routine_items add column demonstration_kind text
  check (demonstration_kind in ('gif','none','media'));

update public.training_routines set archived_at = updated_at where status = 'archived';
with intervals as (
  select v.id, v.published_at, lead(v.published_at) over (partition by v.routine_id order by v.version_number) as next_at
  from public.training_routine_versions v
)
update public.training_routine_versions v set available_from = i.published_at,
  available_until = coalesce(i.next_at, case when r.status = 'archived' then r.archived_at end)
from intervals i, public.training_routines r where v.id = i.id and r.id = v.routine_id;

create function public.track_training_availability() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if old.current_version_id is distinct from new.current_version_id or
     (old.status = 'published' and new.status = 'archived') then
    update public.training_routine_versions set available_until = now()
    where id = old.current_version_id and available_until is null;
  end if;
  if new.status = 'archived' and old.status <> 'archived' then new.archived_at := now(); end if;
  if new.status = 'published' then new.archived_at := null; end if;
  return new;
end; $$;
create trigger training_availability before update on public.training_routines
for each row execute function public.track_training_availability();

alter table public.training_routine_versions alter column available_from set default now();
alter table public.training_routine_versions alter column available_from set not null;

create table public.training_routine_drafts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  student_id uuid not null,
  routine_id uuid,
  base_version_id uuid,
  editor_data jsonb not null check (jsonb_typeof(editor_data) = 'object'),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, student_id) references public.students(workspace_id,id) on delete cascade,
  foreign key (workspace_id, routine_id) references public.training_routines(workspace_id,id) on delete cascade,
  foreign key (workspace_id, base_version_id) references public.training_routine_versions(workspace_id,id)
);
create unique index training_draft_routine_unique on public.training_routine_drafts(routine_id) where routine_id is not null;
alter table public.training_routine_drafts enable row level security;
revoke all on public.training_routine_drafts from anon, authenticated;
grant select on public.training_routine_drafts to authenticated;
create policy training_drafts_coach on public.training_routine_drafts for select to authenticated
using (public.has_workspace_permission(workspace_id, 'routines.manage'));

create table public.training_publication_receipts (
  request_id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  request_data jsonb not null,
  routine_id uuid not null references public.training_routines(id) on delete cascade,
  version_id uuid not null references public.training_routine_versions(id) on delete cascade
);
alter table public.training_publication_receipts enable row level security;
revoke all on public.training_publication_receipts from anon, authenticated;

create function public.save_training_draft(target_student uuid, target_routine uuid, base_version uuid,
  editor jsonb, draft_id uuid, expected_revision integer) returns public.training_routine_drafts
language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid; current_version uuid; result public.training_routine_drafts;
begin
  select workspace_id into ws from public.students where id = target_student and status = 'active' for update;
  if ws is null or not public.has_workspace_permission(ws, 'routines.manage') then
    raise exception 'Student unavailable' using errcode = '42501'; end if;
  if target_routine is not null then
    select current_version_id into current_version from public.training_routines
    where id = target_routine and workspace_id = ws and student_id = target_student for update;
    if not found or base_version is distinct from current_version then
      raise exception 'A ficha mudou. Reabra a versão atual e revise o rascunho.' using errcode = '40001'; end if;
  elsif base_version is not null then raise exception 'Invalid base version' using errcode = '22023'; end if;
  if editor is null or jsonb_typeof(editor) <> 'object' or octet_length(editor::text) > 500000 then
    raise exception 'Invalid draft' using errcode = '22023'; end if;
  if draft_id is null then
    insert into public.training_routine_drafts(workspace_id,student_id,routine_id,base_version_id,editor_data)
    values(ws,target_student,target_routine,base_version,editor) returning * into result;
  else
    update public.training_routine_drafts set editor_data = editor, revision = revision + 1, updated_at = now()
    where id = draft_id and workspace_id = ws and student_id = target_student
      and routine_id is not distinct from target_routine and base_version_id is not distinct from base_version
      and revision = expected_revision returning * into result;
    if not found then raise exception 'O rascunho mudou. Reabra antes de salvar.' using errcode = '40001'; end if;
  end if;
  return result;
end; $$;

create function public.discard_training_draft(draft_id uuid, expected_revision integer) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.training_routine_drafts d where d.id = draft_id and d.revision = expected_revision
    and public.has_workspace_permission(d.workspace_id, 'routines.manage');
  if not found then raise exception 'Draft unavailable or changed' using errcode = '42501'; end if;
  return true;
end; $$;

create function public.archive_training_routine(target_routine uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid;
begin
  select workspace_id into ws from public.training_routines where id = target_routine for update;
  if ws is null or not public.has_workspace_permission(ws, 'routines.manage') then
    raise exception 'Routine unavailable' using errcode = '42501'; end if;
  update public.training_routines set status = 'archived' where id = target_routine and status = 'published';
  if found then insert into public.audit_events(workspace_id,actor_id,action,entity_type,entity_id)
    values(ws,auth.uid(),'training_routine.archived','training_routine',target_routine); end if;
  return true;
end; $$;

create function public.publish_training_routine_v2(target_student uuid, target_routine uuid, base_version uuid,
  routine_title text, routine_notes text, routine_items jsonb, selected_days integer[],
  request_id uuid, draft_id uuid default null, expected_revision integer default null)
returns table(routine_id uuid, version_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid; current_version uuid; receipt public.training_publication_receipts;
  request_body jsonb; result record; entry jsonb; pos integer := 0; source_item public.training_routine_items;
begin
  select workspace_id into ws from public.students where id = target_student and status = 'active' for update;
  if ws is null or not public.has_workspace_permission(ws, 'routines.manage') then
    raise exception 'Student unavailable' using errcode = '42501'; end if;
  if request_id is null or selected_days is null or not selected_days <@ array[1,2,3,4,5,6,7]
    or cardinality(selected_days) <> (select count(distinct d) from unnest(selected_days) d)
    or array_position(selected_days,null) is not null then
    raise exception 'Invalid publication request' using errcode = '22023'; end if;
  request_body := jsonb_build_object('student',target_student,'routine',target_routine,'base',base_version,
    'title',routine_title,'notes',routine_notes,'items',routine_items,'days',selected_days,
    'draft',draft_id,'revision',expected_revision);
  perform pg_advisory_xact_lock(hashtextextended(request_id::text, 0));
  select * into receipt from public.training_publication_receipts r where r.request_id = publish_training_routine_v2.request_id;
  if found then
    if receipt.workspace_id <> ws or receipt.request_data <> request_body then
      raise exception 'Publication request changed' using errcode = '40001'; end if;
    return query select receipt.routine_id, receipt.version_id; return;
  end if;
  if target_routine is not null then
    select current_version_id into current_version from public.training_routines
    where id = target_routine and workspace_id = ws and student_id = target_student for update;
    if not found or current_version is distinct from base_version then
      raise exception 'A ficha mudou. Reabra a versão atual.' using errcode = '40001'; end if;
  elsif base_version is not null then raise exception 'Invalid base version' using errcode = '22023'; end if;
  if draft_id is not null then
    perform 1 from public.training_routine_drafts d where d.id = draft_id and d.workspace_id = ws
      and d.student_id = target_student and d.routine_id is not distinct from target_routine
      and d.base_version_id is not distinct from base_version and d.revision = expected_revision for update;
    if not found then raise exception 'O rascunho mudou. Reabra antes de publicar.' using errcode = '40001'; end if;
  end if;
  select * into result from public.publish_training_routine(target_student,target_routine,routine_title,routine_notes,routine_items);
  update public.training_routine_versions set weekdays = array(select d from unnest(selected_days) d order by d)
    where id = result.version_id;
  for entry in select value from jsonb_array_elements(routine_items) loop
    pos := pos + 1;
    if length(coalesce(entry->>'observation','')) > 1000 then raise exception 'Observation too long' using errcode = '22023'; end if;
    if nullif(entry->>'sourceItemId','') is not null then
      select * into source_item from public.training_routine_items i where i.id = (entry->>'sourceItemId')::uuid
        and i.workspace_id = ws and i.exercise_id = (entry->>'exerciseId')::uuid;
      if not found then raise exception 'Source item unavailable' using errcode = '42501'; end if;
      update public.training_routine_items set exercise_name = source_item.exercise_name, instructions = source_item.instructions
        where routine_version_id = result.version_id and position = pos;
    end if;
    if entry->>'demonstrationKind' is not null and entry->>'demonstrationKind' not in ('gif','none','media') then
      raise exception 'Invalid demonstration' using errcode = '22023'; end if;
    update public.training_routine_items set student_observation = coalesce(entry->>'observation',''),
      demonstration_kind = entry->>'demonstrationKind'
      where routine_version_id = result.version_id and position = pos;
  end loop;
  if draft_id is not null then delete from public.training_routine_drafts where id = draft_id; end if;
  insert into public.training_publication_receipts values(request_id,ws,target_student,request_body,result.routine_id,result.version_id);
  return query select result.routine_id::uuid, result.version_id::uuid;
end; $$;

create function public.get_my_training_plan_v2() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.value || jsonb_build_object(
    'days', v.weekdays, 'timezone', coalesce(settings.timezone,'America/Sao_Paulo'),
      'items', (select coalesce(jsonb_agg(e.value || jsonb_build_object('observation',i.student_observation,
        'demonstrationKind',i.demonstration_kind)
      order by (e.value->>'position')::integer),'[]'::jsonb)
      from jsonb_array_elements(x.value->'items') e join public.training_routine_items i
        on i.id = (e.value->>'id')::uuid and i.routine_version_id = v.id)
  )), '[]'::jsonb)
  from jsonb_array_elements(public.get_my_training_plan()) x
  join public.training_routine_versions v on v.id = (x.value->>'versionId')::uuid
  left join public.workspace_settings settings on settings.workspace_id = v.workspace_id;
$$;

create function public.update_training_exercise(target_exercise uuid, exercise_name text, exercise_instructions text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid;
begin
  select workspace_id into ws from public.training_exercises where id = target_exercise and archived_at is null for update;
  if ws is null or not public.has_workspace_permission(ws,'exercises.manage') then
    raise exception 'Exercise unavailable' using errcode = '42501'; end if;
  if length(trim(exercise_name)) not between 1 and 160 or length(coalesce(exercise_instructions,'')) > 4000 then
    raise exception 'Invalid exercise' using errcode = '22023'; end if;
  update public.training_exercises set name = trim(exercise_name), instructions = coalesce(trim(exercise_instructions),'')
    where id = target_exercise;
  insert into public.audit_events(workspace_id,actor_id,action,entity_type,entity_id)
    values(ws,auth.uid(),'training_exercise.updated','training_exercise',target_exercise);
  return true;
end; $$;

create or replace function app_private.publish_training_routine(
  target_student uuid,
  target_routine uuid,
  routine_title text,
  routine_notes text,
  routine_items jsonb
)
returns table(routine_id uuid, version_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_workspace uuid;
  target_student_status text;
  active_routine_id uuid;
  next_version_number integer;
  new_version_id uuid;
  entry jsonb;
  entry_position integer := 0;
  exercise_id_value uuid;
  media_id_value uuid;
  exercise_row record;
  media_provider_value text;
  media_url_value text;
  media_video_id_value text;
  sets_value integer;
  rest_value integer;
  reps_value text;
  load_value text;
begin
  if auth.uid() is null then
    raise exception 'Operation not permitted' using errcode = '42501';
  end if;
  select s.workspace_id, s.status into target_workspace, target_student_status
  from public.students s where s.id = target_student for update;
  if not found or target_student_status <> 'active'
    or not public.has_workspace_permission(target_workspace, 'routines.manage') then
    raise exception 'Student is unavailable' using errcode = '42501';
  end if;
  if routine_title is null or length(trim(routine_title)) not between 1 and 160
    or length(coalesce(routine_notes, '')) > 4000
    or routine_items is null
    or jsonb_typeof(routine_items) <> 'array'
    or jsonb_array_length(routine_items) not between 1 and 30 then
    raise exception 'Invalid routine details' using errcode = '22023';
  end if;

  if target_routine is null then
    insert into public.training_routines (workspace_id, student_id, title, created_by)
    values (target_workspace, target_student, trim(routine_title), auth.uid())
    returning id into active_routine_id;
    next_version_number := 1;
  else
    select r.id, r.latest_version_number + 1
    into active_routine_id, next_version_number
    from public.training_routines r
    where r.id = target_routine and r.workspace_id = target_workspace
      and r.student_id = target_student
    for update;
    if not found then
      raise exception 'Routine is unavailable' using errcode = '42501';
    end if;
    update public.training_routines set title = trim(routine_title) where id = active_routine_id;
  end if;

  insert into public.training_routine_versions (
    workspace_id, routine_id, version_number, title, notes, created_by
  ) values (
    target_workspace, active_routine_id, next_version_number, trim(routine_title), coalesce(trim(routine_notes), ''), auth.uid()
  ) returning id into new_version_id;

  for entry in select value from jsonb_array_elements(routine_items)
  loop
    entry_position := entry_position + 1;
    begin
      exercise_id_value := (entry ->> 'exerciseId')::uuid;
      sets_value := (entry ->> 'sets')::integer;
      rest_value := coalesce(nullif(entry ->> 'restSeconds', '')::integer, 60);
    exception when others then
      raise exception 'Invalid routine exercise at position %', entry_position using errcode = '22023';
    end;
    reps_value := nullif(trim(entry ->> 'reps'), '');
    load_value := coalesce(trim(entry ->> 'load'), '');
    if sets_value not between 1 and 30 or rest_value not between 0 and 1800
      or reps_value is null or length(reps_value) > 60 or length(load_value) > 80 then
      raise exception 'Invalid routine exercise at position %', entry_position using errcode = '22023';
    end if;

    select e.name, e.instructions into exercise_row
    from public.training_exercises e
    where e.id = exercise_id_value and e.workspace_id = target_workspace and e.archived_at is null;
    if not found then
      raise exception 'Exercise is unavailable at position %', entry_position using errcode = '22023';
    end if;

    media_id_value := nullif(entry ->> 'mediaId', '')::uuid;
    media_provider_value := null;
    media_url_value := null;
    media_video_id_value := null;
    if media_id_value is not null then
      select m.provider, m.source_url, m.video_id
      into media_provider_value, media_url_value, media_video_id_value
      from public.training_exercise_media m
      where m.id = media_id_value and m.exercise_id = exercise_id_value
        and m.workspace_id = target_workspace and m.approval_status = 'approved';
      if not found then
        raise exception 'Approved exercise media is unavailable at position %', entry_position using errcode = '22023';
      end if;
    end if;

    insert into public.training_routine_items (
      workspace_id, routine_version_id, position, exercise_id, exercise_name, instructions,
      sets, reps, load, rest_seconds, media_id, media_provider, media_url, media_video_id
    ) values (
      target_workspace, new_version_id, entry_position, exercise_id_value, exercise_row.name, exercise_row.instructions,
      sets_value, reps_value, load_value, rest_value, media_id_value,
      media_provider_value, media_url_value, media_video_id_value
    );
  end loop;

  update public.training_routines
  set status = 'published', current_version_id = new_version_id,
      latest_version_number = next_version_number,
      published_at = now()
  where id = active_routine_id;

  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id,
    metadata)
  values (target_workspace, auth.uid(), 'training_routine.published', 'training_routine', active_routine_id,
    jsonb_build_object('version', next_version_number, 'student_id', target_student));

  return query select active_routine_id, new_version_id;
end;
$$;

create or replace function app_private.sync_training_session(
  client_session_id uuid,
  client_idempotency_key uuid,
  session_payload jsonb,
  expected_server_hash text default null
)
returns table(
  sync_status text,
  session_id uuid,
  server_payload_hash text,
  accepted_at timestamptz,
  server_snapshot jsonb
)
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  target_student_id uuid;
  target_workspace_id uuid;
  target_routine_id uuid;
  target_version_id uuid;
  target_title text;
  version_title text;
  target_status text;
  target_started_at timestamptz;
  target_ended_at timestamptz;
  target_duration integer;
  target_paused integer;
  target_rest integer;
  target_effort smallint;
  target_note text;
  target_sets jsonb;
  current_entry jsonb;
  existing_session public.training_sessions%rowtype;
  new_payload_hash text;
  inserted_count integer;
  expected_set_count integer;
  incomplete_sets integer := 0;
  set_id_value uuid;
  item_id_value uuid;
  set_number_value integer;
  actual_reps_value text;
  actual_load_value text;
  is_completed_value boolean;
  actual_rest_value integer;
  position_value integer;
  exercise_name_value text;
  prescribed_reps_value text;
  prescribed_load_value text;
  prescribed_rest_value integer;
  item_row record;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select s.id, s.workspace_id into target_student_id, target_workspace_id
  from public.students s
  where s.profile_id = (select auth.uid()) and s.status = 'active';
  if not found then
    raise exception 'Active student profile required' using errcode = '42501';
  end if;
  if client_session_id is null or client_idempotency_key is null
    or session_payload is null or jsonb_typeof(session_payload) <> 'object' then
    raise exception 'Invalid training session' using errcode = '22023';
  end if;

  begin
    target_routine_id := (session_payload ->> 'routineId')::uuid;
    target_version_id := (session_payload ->> 'routineVersionId')::uuid;
    target_started_at := (session_payload ->> 'startedAt')::timestamptz;
    target_ended_at := (session_payload ->> 'endedAt')::timestamptz;
    target_duration := (session_payload ->> 'durationSeconds')::integer;
    target_paused := coalesce((session_payload ->> 'pausedSeconds')::integer, 0);
    target_rest := coalesce((session_payload ->> 'restSeconds')::integer, 0);
    target_status := session_payload ->> 'status';
    target_title := session_payload ->> 'title';
    target_note := coalesce(session_payload ->> 'studentNote', '');
    target_sets := session_payload -> 'sets';
    target_effort := nullif(session_payload ->> 'effortScore', 'null')::smallint;
  exception when others then
    raise exception 'Invalid training session fields' using errcode = '22023';
  end;

  if target_status is null or target_status not in ('completed', 'partial')
    or target_title is null or length(trim(target_title)) not between 1 and 160
    or target_started_at is null or target_ended_at is null or target_ended_at < target_started_at
    or target_ended_at > now() + interval '5 minutes'
    or target_duration is null
    or target_duration not between 0 and 86400
    or target_paused not between 0 and 86400
    or target_rest not between 0 and 86400
    or target_effort is not null and target_effort not between 1 and 8
    or length(target_note) > 2000
    or coalesce(jsonb_typeof(target_sets), '') <> 'array' then
    raise exception 'Invalid training session fields' using errcode = '22023';
  end if;
  if jsonb_array_length(target_sets) not between 1 and 900 then
    raise exception 'Invalid training session fields' using errcode = '22023';
  end if;
  select coalesce(sum(i.sets), 0)::integer into expected_set_count
  from public.training_routine_items i
  where i.workspace_id = target_workspace_id and i.routine_version_id = target_version_id;
  if jsonb_array_length(target_sets) <> expected_set_count then
    raise exception 'Session sets do not match the prescription' using errcode = '22023';
  end if;

  select v.title into version_title
  from public.training_routines r
  join public.training_routine_versions v
    on v.workspace_id = r.workspace_id and v.routine_id = r.id
  where r.id = target_routine_id
    and r.workspace_id = target_workspace_id
    and r.student_id = target_student_id
    and v.id = target_version_id
    and ((target_started_at >= v.available_from and
      (v.available_until is null or target_started_at < v.available_until))
      or exists (select 1 from public.training_sessions s where s.id = client_session_id
        and s.student_id = target_student_id and s.routine_version_id = target_version_id));
  if not found then
    raise exception 'Training version is unavailable' using errcode = '42501';
  end if;
  if target_title <> version_title then
    raise exception 'Training title does not match its published version' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.training_routines r
    join public.training_routine_versions v
      on v.workspace_id = r.workspace_id and v.routine_id = r.id
    where r.id = target_routine_id
      and r.workspace_id = target_workspace_id
      and r.student_id = target_student_id
        and v.id = target_version_id
  ) then
    raise exception 'Training version is unavailable' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target_student_id::text || ':' || client_idempotency_key::text, 0));
  new_payload_hash := encode(extensions.digest(jsonb_build_object(
    'sessionId', client_session_id,
    'idempotencyKey', client_idempotency_key,
    'payload', session_payload
  )::text, 'sha256'), 'hex');

  select * into existing_session
  from public.training_sessions s
  where s.id = client_session_id
  for update;
  if found and existing_session.student_id <> target_student_id then
    raise exception 'Training session is unavailable' using errcode = '42501';
  end if;
  if not found then
    select * into existing_session
    from public.training_sessions s
    where s.student_id = target_student_id and s.idempotency_key = client_idempotency_key
    for update;
  end if;

  if found then
    if existing_session.student_id <> target_student_id then
      raise exception 'Training session is unavailable' using errcode = '42501';
    end if;
    if existing_session.id <> client_session_id
      or existing_session.idempotency_key <> client_idempotency_key
      or existing_session.routine_id <> target_routine_id
      or existing_session.routine_version_id <> target_version_id then
      return query select 'conflict', existing_session.id, existing_session.payload_hash,
        existing_session.accepted_at, existing_session.payload;
      return;
    end if;
    if existing_session.payload_hash = new_payload_hash then
      return query select 'already_synced', existing_session.id, existing_session.payload_hash,
        existing_session.accepted_at, existing_session.payload;
      return;
    end if;
    if expected_server_hash is null or expected_server_hash <> existing_session.payload_hash then
      return query select 'conflict', existing_session.id, existing_session.payload_hash,
        existing_session.accepted_at, existing_session.payload;
      return;
    end if;
  end if;

  for current_entry in select value from jsonb_array_elements(target_sets)
  loop
    begin
      set_id_value := (current_entry ->> 'setId')::uuid;
      item_id_value := (current_entry ->> 'routineItemId')::uuid;
      set_number_value := (current_entry ->> 'setNumber')::integer;
      actual_reps_value := coalesce(current_entry ->> 'actualReps', '');
      actual_load_value := coalesce(current_entry ->> 'actualLoad', '');
      is_completed_value := (current_entry ->> 'completed')::boolean;
      actual_rest_value := coalesce((current_entry ->> 'actualRestSeconds')::integer, 0);
      position_value := (current_entry ->> 'position')::integer;
      exercise_name_value := current_entry ->> 'exerciseName';
      prescribed_reps_value := current_entry ->> 'prescribedReps';
      prescribed_load_value := coalesce(current_entry ->> 'prescribedLoad', '');
      prescribed_rest_value := (current_entry ->> 'prescribedRestSeconds')::integer;
    exception when others then
      raise exception 'Invalid set result' using errcode = '22023';
    end;
    if set_id_value is null or set_number_value not between 1 and 30 or is_completed_value is null
      or length(actual_reps_value) > 80 or length(actual_load_value) > 80
      or actual_rest_value not between 0 and 86400
      or position_value not between 1 and 30
      or exercise_name_value is null or length(trim(exercise_name_value)) not between 1 and 160
      or prescribed_reps_value is null or length(trim(prescribed_reps_value)) not between 1 and 60
      or length(prescribed_load_value) > 80
      or prescribed_rest_value not between 0 and 1800 then
      raise exception 'Invalid set result' using errcode = '22023';
    end if;
    select i.position, i.exercise_name, i.reps, i.load, i.rest_seconds, i.sets
    into item_row
    from public.training_routine_items i
    where i.id = item_id_value
      and i.workspace_id = target_workspace_id
      and i.routine_version_id = target_version_id;
    if not found then
      raise exception 'Training item is unavailable' using errcode = '42501';
    end if;
    if position_value <> item_row.position
      or exercise_name_value <> item_row.exercise_name
      or prescribed_reps_value <> item_row.reps
      or prescribed_load_value <> item_row.load
      or prescribed_rest_value <> item_row.rest_seconds then
      raise exception 'Training version does not match the set snapshot' using errcode = '22023';
    end if;
    if set_number_value > item_row.sets then
      raise exception 'Session sets do not match the prescription' using errcode = '22023';
    end if;
    if not is_completed_value then incomplete_sets := incomplete_sets + 1; end if;
  end loop;
  if exists (
    select 1
    from (
      select (entry ->> 'routineItemId')::uuid as item_id,
             (entry ->> 'setNumber')::integer as set_number,
             count(*) as copies
      from jsonb_array_elements(target_sets) entry
      group by item_id, set_number
      having count(*) <> 1
    ) duplicates
  ) or exists (
    select 1
    from public.training_routine_items i
    cross join lateral generate_series(1, i.sets) as required(set_number)
    where i.workspace_id = target_workspace_id
      and i.routine_version_id = target_version_id
      and not exists (
        select 1 from jsonb_array_elements(target_sets) entry
        where (entry ->> 'routineItemId')::uuid = i.id
          and (entry ->> 'setNumber')::integer = required.set_number
      )
  ) then
    raise exception 'Session sets do not match the prescription' using errcode = '22023';
  end if;
  if target_status = 'completed' and incomplete_sets > 0 then
    raise exception 'Session with unfinished sets must be partial' using errcode = '22023';
  end if;

  if existing_session.id is null then
    insert into public.training_sessions (
      id, idempotency_key, workspace_id, student_id, routine_id, routine_version_id,
      status, started_at, ended_at, duration_seconds, paused_seconds, rest_seconds,
      effort_score, student_note, payload, payload_hash
    ) values (
      client_session_id, client_idempotency_key, target_workspace_id, target_student_id,
      target_routine_id, target_version_id, target_status, target_started_at, target_ended_at,
      target_duration, target_paused, target_rest, target_effort, target_note,
      session_payload, new_payload_hash
    );
    inserted_count := 1;
  else
    update public.training_sessions s
    set status = target_status,
        started_at = target_started_at,
        ended_at = target_ended_at,
        duration_seconds = target_duration,
        paused_seconds = target_paused,
        rest_seconds = target_rest,
        effort_score = target_effort,
        student_note = target_note,
        payload = session_payload,
        payload_hash = new_payload_hash,
        accepted_at = now()
    where s.id = client_session_id;
    delete from public.training_session_sets s where s.session_id = client_session_id;
    inserted_count := 0;
  end if;

  for current_entry in select value from jsonb_array_elements(target_sets)
  loop
    set_id_value := (current_entry ->> 'setId')::uuid;
    item_id_value := (current_entry ->> 'routineItemId')::uuid;
    set_number_value := (current_entry ->> 'setNumber')::integer;
    actual_reps_value := coalesce(current_entry ->> 'actualReps', '');
    actual_load_value := coalesce(current_entry ->> 'actualLoad', '');
    is_completed_value := (current_entry ->> 'completed')::boolean;
    actual_rest_value := coalesce((current_entry ->> 'actualRestSeconds')::integer, 0);
    select i.position, i.exercise_name, i.reps, i.load, i.rest_seconds, i.sets
    into item_row
    from public.training_routine_items i
    where i.id = item_id_value and i.workspace_id = target_workspace_id and i.routine_version_id = target_version_id;
    insert into public.training_session_sets (
      id, workspace_id, session_id, routine_item_id, position, exercise_name, set_number,
      prescribed_reps, prescribed_load, actual_reps, actual_load, completed,
      prescribed_rest_seconds, actual_rest_seconds
    ) values (
      set_id_value, target_workspace_id, client_session_id, item_id_value, item_row.position,
      item_row.exercise_name, set_number_value, item_row.reps, item_row.load,
      actual_reps_value, actual_load_value, is_completed_value, item_row.rest_seconds, actual_rest_value
    );
  end loop;

  if inserted_count = 1 then
    insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id, metadata)
    values (target_workspace_id, auth.uid(), 'training_session.synced', 'training_session', client_session_id,
      jsonb_build_object('student_id', target_student_id, 'status', target_status));
  else
    insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id, metadata)
    values (target_workspace_id, auth.uid(), 'training_session.conflict_resolved', 'training_session', client_session_id,
      jsonb_build_object('student_id', target_student_id, 'status', target_status));
  end if;

  return query select case when inserted_count = 1 then 'synced' else 'resolved' end,
    client_session_id, new_payload_hash,
    coalesce((select s.accepted_at from public.training_sessions s where s.id = client_session_id), now()),
    session_payload;
end;
$$;
