create table public.training_exercises (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 160),
  instructions text not null default '' check (length(instructions) <= 4000),
  created_by uuid not null references public.profiles (id) on delete restrict,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create unique index training_exercises_workspace_name_key
  on public.training_exercises (workspace_id, lower(name)) where archived_at is null;

create trigger training_exercises_set_updated_at before update on public.training_exercises
for each row execute function public.set_updated_at();

create table public.training_exercise_media (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  exercise_id uuid not null,
  provider text not null check (provider in ('youtube', 'mp4')),
  source_url text not null check (length(source_url) <= 2048),
  video_id text,
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'rejected')),
  rights_confirmed boolean not null default false,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, exercise_id)
    references public.training_exercises (workspace_id, id) on delete cascade,
  check (
    (provider = 'youtube' and video_id ~ '^[A-Za-z0-9_-]{11}$'
      and source_url = 'https://www.youtube.com/watch?v=' || video_id)
    or (provider = 'mp4' and video_id is null and source_url ~ '^https://[^[:space:]]+\.mp4([?][^[:space:]]*)?$')
  ),
  check ((approval_status = 'approved' and approved_by is not null and approved_at is not null and rights_confirmed)
      or (approval_status <> 'approved' and approved_at is null))
);

create index training_exercise_media_exercise_idx
  on public.training_exercise_media (workspace_id, exercise_id, created_at desc);

create table public.training_routines (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  student_id uuid not null,
  title text not null check (length(trim(title)) between 1 and 160),
  status text not null default 'published' check (status in ('published', 'archived')),
  latest_version_number integer not null default 0 check (latest_version_number >= 0),
  current_version_id uuid,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, student_id)
    references public.students (workspace_id, id) on delete cascade
);

create index training_routines_student_idx
  on public.training_routines (workspace_id, student_id, updated_at desc)
  where status = 'published';

create table public.training_routine_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  routine_id uuid not null,
  version_number integer not null check (version_number > 0),
  title text not null check (length(trim(title)) between 1 and 160),
  notes text not null default '' check (length(notes) <= 4000),
  published_at timestamptz not null default now(),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (routine_id, version_number),
  foreign key (workspace_id, routine_id)
    references public.training_routines (workspace_id, id) on delete cascade
);

alter table public.training_routines
  add constraint training_routines_current_version_fkey
  foreign key (workspace_id, current_version_id)
  references public.training_routine_versions (workspace_id, id)
  on delete set null (current_version_id);

create table public.training_routine_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  routine_version_id uuid not null,
  position integer not null check (position between 1 and 30),
  exercise_id uuid,
  exercise_name text not null check (length(trim(exercise_name)) between 1 and 160),
  instructions text not null default '' check (length(instructions) <= 4000),
  sets integer not null check (sets between 1 and 30),
  reps text not null check (length(trim(reps)) between 1 and 60),
  load text not null default '' check (length(load) <= 80),
  rest_seconds integer not null default 60 check (rest_seconds between 0 and 1800),
  media_id uuid,
  media_provider text check (media_provider is null or media_provider in ('youtube', 'mp4')),
  media_url text,
  media_video_id text,
  created_at timestamptz not null default now(),
  unique (routine_version_id, position),
  foreign key (workspace_id, routine_version_id)
    references public.training_routine_versions (workspace_id, id) on delete cascade,
  check ((media_provider is null and media_url is null and media_video_id is null)
      or (media_provider = 'youtube' and media_video_id ~ '^[A-Za-z0-9_-]{11}$' and media_url is not null)
      or (media_provider = 'mp4' and media_video_id is null and media_url is not null))
);

create index training_routine_items_version_idx
  on public.training_routine_items (workspace_id, routine_version_id, position);

create trigger training_routines_set_updated_at before update on public.training_routines
for each row execute function public.set_updated_at();

create function public.create_training_exercise(target_workspace uuid, exercise_name text, exercise_instructions text default '')
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_exercise_id uuid;
begin
  if auth.uid() is null or not public.has_workspace_permission(target_workspace, 'exercises.manage') then
    raise exception 'Operation not permitted' using errcode = '42501';
  end if;
  if exercise_name is null or length(trim(exercise_name)) not between 1 and 160
    or length(coalesce(exercise_instructions, '')) > 4000 then
    raise exception 'Invalid exercise details' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.training_exercises e
    where e.workspace_id = target_workspace and lower(e.name) = lower(trim(exercise_name)) and e.archived_at is null
  ) then
    raise exception 'An active exercise with this name already exists' using errcode = '23505';
  end if;

  insert into public.training_exercises (workspace_id, name, instructions, created_by)
  values (target_workspace, trim(exercise_name), coalesce(trim(exercise_instructions), ''), auth.uid())
  returning id into new_exercise_id;

  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, auth.uid(), 'training_exercise.created', 'training_exercise', new_exercise_id);
  return new_exercise_id;
end;
$$;

create function public.create_training_exercise_media(
  target_exercise uuid,
  media_provider text,
  media_video_id text default null,
  media_asset_url text default null,
  confirm_rights boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_workspace uuid;
  new_media_id uuid;
  normalized_url text;
begin
  select e.workspace_id into target_workspace
  from public.training_exercises e
  where e.id = target_exercise and e.archived_at is null;
  if not found or auth.uid() is null
    or not public.has_workspace_permission(target_workspace, 'media.manage') then
    raise exception 'Exercise is unavailable' using errcode = '42501';
  end if;
  if confirm_rights is not true then
    raise exception 'Media usage rights must be confirmed' using errcode = '22023';
  end if;

  if media_provider = 'youtube' then
    if media_video_id is null or media_video_id !~ '^[A-Za-z0-9_-]{11}$' or media_asset_url is not null then
      raise exception 'Invalid YouTube media' using errcode = '22023';
    end if;
    normalized_url := 'https://www.youtube.com/watch?v=' || media_video_id;
  elsif media_provider = 'mp4' then
    if media_video_id is not null or media_asset_url is null
      or media_asset_url !~ '^https://[^[:space:]]+\.mp4([?][^[:space:]]*)?$' then
      raise exception 'Invalid MP4 media URL' using errcode = '22023';
    end if;
    normalized_url := media_asset_url;
  else
    raise exception 'Unsupported media provider' using errcode = '22023';
  end if;

  insert into public.training_exercise_media (
    workspace_id, exercise_id, provider, source_url, video_id, rights_confirmed, created_by
  ) values (
    target_workspace, target_exercise, media_provider, normalized_url, media_video_id, true, auth.uid()
  ) returning id into new_media_id;

  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, auth.uid(), 'training_media.submitted', 'training_exercise_media', new_media_id);
  return new_media_id;
end;
$$;

create function public.approve_training_exercise_media(target_media uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target record;
begin
  select m.workspace_id, m.approval_status, m.rights_confirmed
  into target
  from public.training_exercise_media m
  where m.id = target_media
  for update;
  if not found or not public.has_workspace_permission(target.workspace_id, 'media.approve') then
    raise exception 'Media is unavailable' using errcode = '42501';
  end if;
  if target.rights_confirmed is not true or target.approval_status = 'rejected' then
    raise exception 'Media cannot be approved' using errcode = '22023';
  end if;
  if target.approval_status <> 'approved' then
    update public.training_exercise_media
    set approval_status = 'approved', approved_by = auth.uid(), approved_at = now()
    where id = target_media;
    insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
    values (target.workspace_id, auth.uid(), 'training_media.approved', 'training_exercise_media', target_media);
  end if;
  return true;
end;
$$;

create function public.publish_training_routine(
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
      and r.student_id = target_student and r.status = 'published'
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
  set current_version_id = new_version_id,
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

create function public.get_my_training_plan()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  plan jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'routineId', r.id,
      'versionId', v.id,
      'version', v.version_number,
      'title', v.title,
      'notes', v.notes,
      'publishedAt', v.published_at,
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', i.id,
          'position', i.position,
          'exerciseId', i.exercise_id,
          'exerciseName', i.exercise_name,
          'instructions', i.instructions,
          'sets', i.sets,
          'reps', i.reps,
          'load', i.load,
          'restSeconds', i.rest_seconds,
          'mediaId', i.media_id,
          'mediaProvider', i.media_provider,
          'mediaUrl', i.media_url,
          'mediaVideoId', i.media_video_id
        ) order by i.position)
        from public.training_routine_items i
        where i.workspace_id = r.workspace_id and i.routine_version_id = v.id
      ), '[]'::jsonb)
    ) order by r.updated_at desc
  ), '[]'::jsonb)
  into plan
  from public.students s
  join public.training_routines r on r.workspace_id = s.workspace_id and r.student_id = s.id
  join public.training_routine_versions v on v.workspace_id = r.workspace_id and v.id = r.current_version_id
  where s.profile_id = auth.uid() and s.status = 'active' and r.status = 'published';

  return plan;
end;
$$;

alter table public.training_exercises enable row level security;
alter table public.training_exercise_media enable row level security;
alter table public.training_routines enable row level security;
alter table public.training_routine_versions enable row level security;
alter table public.training_routine_items enable row level security;

revoke all on public.training_exercises, public.training_exercise_media,
  public.training_routines, public.training_routine_versions, public.training_routine_items
  from anon, authenticated;
grant select on public.training_exercises, public.training_exercise_media,
  public.training_routines, public.training_routine_versions, public.training_routine_items
  to authenticated;

create policy training_exercises_select_coach on public.training_exercises
for select to authenticated
using (public.has_workspace_permission(workspace_id, 'exercises.read')
  or public.has_workspace_permission(workspace_id, 'exercises.manage'));

create policy training_media_select_coach on public.training_exercise_media
for select to authenticated
using (public.has_workspace_permission(workspace_id, 'media.manage')
  or public.has_workspace_permission(workspace_id, 'media.approve'));

create policy training_routines_select_scoped on public.training_routines
for select to authenticated
using (
  public.has_workspace_permission(workspace_id, 'routines.manage')
  or exists (
    select 1 from public.students s
    where s.id = training_routines.student_id and s.workspace_id = training_routines.workspace_id
      and s.profile_id = (select auth.uid()) and s.status = 'active'
  )
);

create policy training_routine_versions_select_scoped on public.training_routine_versions
for select to authenticated
using (
  public.has_workspace_permission(workspace_id, 'routines.manage')
  or exists (
    select 1 from public.training_routines r
    join public.students s on s.id = r.student_id and s.workspace_id = r.workspace_id
    where r.id = training_routine_versions.routine_id and r.workspace_id = training_routine_versions.workspace_id
      and r.current_version_id = training_routine_versions.id
      and s.profile_id = (select auth.uid()) and s.status = 'active' and r.status = 'published'
  )
);

create policy training_routine_items_select_scoped on public.training_routine_items
for select to authenticated
using (
  public.has_workspace_permission(workspace_id, 'routines.manage')
  or exists (
    select 1 from public.training_routine_versions v
    join public.training_routines r on r.id = v.routine_id and r.workspace_id = v.workspace_id
    join public.students s on s.id = r.student_id and s.workspace_id = r.workspace_id
    where v.id = training_routine_items.routine_version_id and v.workspace_id = training_routine_items.workspace_id
      and r.current_version_id = v.id and r.status = 'published'
      and s.profile_id = (select auth.uid()) and s.status = 'active'
  )
);

revoke all on function public.create_training_exercise(uuid, text, text) from public, anon;
revoke all on function public.create_training_exercise_media(uuid, text, text, text, boolean) from public, anon;
revoke all on function public.approve_training_exercise_media(uuid) from public, anon;
revoke all on function public.publish_training_routine(uuid, uuid, text, text, jsonb) from public, anon;
revoke all on function public.get_my_training_plan() from public, anon;
grant execute on function public.create_training_exercise(uuid, text, text) to authenticated;
grant execute on function public.create_training_exercise_media(uuid, text, text, text, boolean) to authenticated;
grant execute on function public.approve_training_exercise_media(uuid) to authenticated;
grant execute on function public.publish_training_routine(uuid, uuid, text, text, jsonb) to authenticated;
grant execute on function public.get_my_training_plan() to authenticated;

comment on table public.training_exercise_media is
  'Exercise media stays unavailable to students until the owner approves it after confirming usage rights.';
comment on table public.training_routine_items is
  'Published routine lines keep name, instructions, prescription and media snapshots for history.';
