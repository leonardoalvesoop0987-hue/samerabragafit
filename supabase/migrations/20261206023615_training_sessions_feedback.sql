create table public.training_sessions (
  id uuid primary key,
  idempotency_key uuid not null,
  workspace_id uuid not null,
  student_id uuid not null,
  routine_id uuid not null,
  routine_version_id uuid not null,
  status text not null check (status in ('completed', 'partial')),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  duration_seconds integer not null check (duration_seconds between 0 and 86400),
  paused_seconds integer not null default 0 check (paused_seconds between 0 and 86400),
  rest_seconds integer not null default 0 check (rest_seconds between 0 and 86400),
  effort_score smallint check (effort_score between 1 and 8),
  student_note text not null default '' check (length(student_note) <= 2000),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  accepted_at timestamptz not null default now(),
  unique (student_id, idempotency_key),
  unique (workspace_id, id),
  foreign key (workspace_id, student_id)
    references public.students (workspace_id, id) on delete cascade,
  foreign key (workspace_id, routine_id)
    references public.training_routines (workspace_id, id) on delete restrict,
  foreign key (workspace_id, routine_version_id)
    references public.training_routine_versions (workspace_id, id) on delete restrict,
  check (ended_at >= started_at)
);

create index training_sessions_student_history_idx
  on public.training_sessions (student_id, ended_at desc);
create index training_sessions_coach_feedback_idx
  on public.training_sessions (workspace_id, ended_at desc, student_id);

create table public.training_session_sets (
  id uuid primary key,
  workspace_id uuid not null,
  session_id uuid not null,
  routine_item_id uuid not null,
  position integer not null check (position between 1 and 30),
  exercise_name text not null check (length(trim(exercise_name)) between 1 and 160),
  set_number integer not null check (set_number between 1 and 30),
  prescribed_reps text not null check (length(trim(prescribed_reps)) between 1 and 60),
  prescribed_load text not null default '' check (length(prescribed_load) <= 80),
  actual_reps text not null default '' check (length(actual_reps) <= 80),
  actual_load text not null default '' check (length(actual_load) <= 80),
  completed boolean not null default false,
  prescribed_rest_seconds integer not null check (prescribed_rest_seconds between 0 and 1800),
  actual_rest_seconds integer not null default 0 check (actual_rest_seconds between 0 and 86400),
  unique (session_id, routine_item_id, set_number),
  foreign key (workspace_id, session_id)
    references public.training_sessions (workspace_id, id) on delete cascade
);

create index training_session_sets_session_idx
  on public.training_session_sets (workspace_id, session_id, position, set_number);

alter table public.training_sessions enable row level security;
alter table public.training_session_sets enable row level security;

revoke all on public.training_sessions, public.training_session_sets from anon, authenticated;
grant select on public.training_sessions, public.training_session_sets to authenticated;
grant all on public.training_sessions, public.training_session_sets to service_role;

create policy training_sessions_select_scoped on public.training_sessions
for select to authenticated
using (
  exists (
    select 1 from public.students s
    where s.id = training_sessions.student_id
      and s.workspace_id = training_sessions.workspace_id
      and s.profile_id = (select auth.uid())
      and s.status = 'active'
  )
  or public.has_workspace_permission(workspace_id, 'sessions.read')
);

create policy training_session_sets_select_scoped on public.training_session_sets
for select to authenticated
using (
  exists (
    select 1 from public.training_sessions s
    where s.id = training_session_sets.session_id
      and s.workspace_id = training_session_sets.workspace_id
  )
);

create function public.sync_training_session(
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
    and r.status = 'published'
    and v.id = target_version_id;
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
      and r.status = 'published'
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

revoke all on function public.sync_training_session(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.sync_training_session(uuid, uuid, jsonb, text) to authenticated;

comment on table public.training_sessions is
  'Submitted student workout sessions with immutable routine version, effort and feedback snapshot.';
comment on table public.training_session_sets is
  'Completed and partial set results; prescribed values are copied from the routine version.';
