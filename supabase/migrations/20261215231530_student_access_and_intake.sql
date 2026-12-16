-- Public access requests and optional student intake. No raw invitation tokens are stored.
alter table public.student_invites
  add column delivery_mode text not null default 'assisted' check (delivery_mode in ('assisted','email')),
  add column email_attempted_at timestamptz;

create function app_private.prepare_student_invite_email(invitation_token text)
returns text language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare target public.student_invites%rowtype;
begin
  if auth.uid() is null or invitation_token is null or invitation_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Operation not permitted' using errcode = '42501';
  end if;
  select * into target from public.student_invites
  where token_hash = encode(extensions.digest(invitation_token, 'sha256'), 'hex') for update;
  if not found or not public.has_workspace_permission(target.workspace_id, 'students.manage')
    or target.accepted_at is not null or target.revoked_at is not null or target.expires_at <= now() then
    raise exception 'Invite unavailable' using errcode = '42501';
  end if;
  if target.email_attempted_at > now() - interval '60 seconds' then
    raise exception 'Please wait before resending' using errcode = '22023';
  end if;
  update public.student_invites set delivery_mode = 'email', email_attempted_at = now() where id = target.id;
  insert into public.audit_events(workspace_id, actor_id, action, entity_type, entity_id)
  values (target.workspace_id, auth.uid(), 'student_invite.email_requested', 'student_invite', target.id);
  return target.email;
end;
$$;
create function public.prepare_student_invite_email(invitation_token text)
returns text language sql security invoker set search_path = public, pg_temp as $$
  select app_private.prepare_student_invite_email($1);
$$;
revoke all on function app_private.prepare_student_invite_email(text), public.prepare_student_invite_email(text) from public, anon;
grant execute on function app_private.prepare_student_invite_email(text), public.prepare_student_invite_email(text) to authenticated;

create table public.student_access_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 2 and 160),
  email text not null check (length(email) <= 254 and email = lower(trim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired')),
  student_id uuid,
  invite_id uuid references public.student_invites(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  foreign key (workspace_id, student_id) references public.students(workspace_id, id) on delete set null (student_id)
);
create unique index student_access_pending_email on public.student_access_requests(workspace_id, email) where status = 'pending';
create index student_access_workspace_created on public.student_access_requests(workspace_id, created_at desc);
alter table public.student_access_requests enable row level security;
revoke all on public.student_access_requests from public, anon, authenticated;
grant select on public.student_access_requests to authenticated;
grant all on public.student_access_requests to service_role;
create policy student_access_manage on public.student_access_requests for select to authenticated
using (public.has_workspace_permission(workspace_id, 'students.manage'));

-- Short-lived keyed digests, never raw network addresses.
create table app_private.student_access_rate_limits (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  hits integer not null check (hits > 0)
);
revoke all on app_private.student_access_rate_limits from public, anon, authenticated;

create function app_private.submit_student_access_request(target_workspace uuid, student_name text, student_email text, rate_key text)
returns void language plpgsql security definer set search_path = public, app_private, pg_temp as $$
declare
  normalized_email text := lower(trim(student_email));
  hit_count integer;
begin
  if rate_key is null or rate_key !~ '^[0-9a-f]{64}$' or target_workspace is null
    or student_name is null or length(trim(student_name)) not between 2 and 160
    or normalized_email is null or length(normalized_email) > 254
    or normalized_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or not exists (select 1 from public.workspaces where id = target_workspace) then
    raise exception 'Invalid request' using errcode = '22023';
  end if;
  delete from app_private.student_access_rate_limits where window_start < now() - interval '1 day';
  insert into app_private.student_access_rate_limits(key_hash, window_start, hits) values (rate_key, now(), 1)
  on conflict (key_hash) do update set
    hits = case when student_access_rate_limits.window_start < now() - interval '15 minutes' then 1 else student_access_rate_limits.hits + 1 end,
    window_start = case when student_access_rate_limits.window_start < now() - interval '15 minutes' then now() else student_access_rate_limits.window_start end
  returning hits into hit_count;
  -- A neutral response also covers repeated and already linked addresses.
  if hit_count > 10 then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_workspace::text || ':' || normalized_email, 0));
  update public.student_access_requests set status = 'expired', resolved_at = now(), full_name = 'Pedido expirado', email = 'expired-' || id::text || '@invalid.example'
  where workspace_id = target_workspace and email = normalized_email and status = 'pending' and expires_at <= now();
  if exists (select 1 from public.students where workspace_id = target_workspace and email = normalized_email and status in ('pending','active'))
    or exists (select 1 from public.student_access_requests where workspace_id = target_workspace and email = normalized_email and status = 'pending') then return; end if;
  insert into public.student_access_requests(workspace_id, full_name, email) values (target_workspace, trim(student_name), normalized_email);
end;
$$;
create function public.submit_student_access_request(target_workspace uuid, student_name text, student_email text, rate_key text)
returns void language sql security invoker set search_path = public, pg_temp as $$
  select app_private.submit_student_access_request($1,$2,$3,$4);
$$;
revoke all on function app_private.submit_student_access_request(uuid,text,text,text), public.submit_student_access_request(uuid,text,text,text) from public, anon, authenticated;
grant execute on function app_private.submit_student_access_request(uuid,text,text,text), public.submit_student_access_request(uuid,text,text,text) to service_role;

create function app_private.resolve_student_access_request(target_request uuid, approve boolean)
returns table(student_id uuid, invite_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = public, app_private, pg_temp as $$
declare
  req public.student_access_requests%rowtype;
  invitation record;
begin
  select * into req from public.student_access_requests where id = target_request for update;
  if not found or not public.has_workspace_permission(req.workspace_id, 'students.manage') or auth.uid() is null then
    raise exception 'Operation not permitted' using errcode = '42501';
  end if;
  if approve is null then raise exception 'Invalid decision' using errcode = '22023'; end if;
  if req.status = 'approved' and approve then
    return query select req.student_id, req.invite_id, null::text, i.expires_at from public.student_invites i where i.id = req.invite_id;
    return;
  end if;
  if req.status = 'rejected' and not approve then return; end if;
  if req.status <> 'pending' or req.expires_at <= now() then raise exception 'Request unavailable' using errcode = '22023'; end if;
  if not approve then
    update public.student_access_requests set status = 'rejected', resolved_at = now(), resolved_by = auth.uid(),
      expires_at = least(expires_at, now() + interval '30 days') where id = req.id;
    insert into public.audit_events(workspace_id, actor_id, action, entity_type, entity_id)
    values (req.workspace_id, auth.uid(), 'student_access.rejected', 'student_access_request', req.id);
    return;
  end if;
  if exists (
    select 1 from auth.users u join public.students s on s.profile_id = u.id
    where lower(u.email) = req.email and s.status = 'active' and s.workspace_id <> req.workspace_id
  ) then raise exception 'Account linked to another workspace' using errcode = '23505'; end if;
  select * into invitation from public.create_student_invite_request(req.workspace_id, req.id, req.full_name, req.email, null);
  if invitation.student_id is null then raise exception 'Invitation unavailable' using errcode = 'P0001'; end if;
  if invitation.token is null then
    select * into invitation from public.create_student_invite(invitation.student_id);
    -- The reissue result has invite_id, token and expires_at.
    update public.student_access_requests set status = 'approved', student_id = (
      select s.id from public.students s where s.workspace_id = req.workspace_id and s.email = req.email and s.status = 'pending' order by s.created_at, s.id limit 1
    ), invite_id = invitation.invite_id, resolved_at = now(), resolved_by = auth.uid() where id = req.id;
  else
    update public.student_access_requests set status = 'approved', student_id = invitation.student_id,
      invite_id = invitation.invite_id, resolved_at = now(), resolved_by = auth.uid() where id = req.id;
  end if;
  insert into public.audit_events(workspace_id, actor_id, action, entity_type, entity_id)
  values (req.workspace_id, auth.uid(), 'student_access.approved', 'student_access_request', req.id);
  return query select r.student_id, r.invite_id, invitation.token::text, invitation.expires_at::timestamptz
    from public.student_access_requests r where r.id = req.id;
end;
$$;
create function public.resolve_student_access_request(target_request uuid, approve boolean)
returns table(student_id uuid, invite_id uuid, token text, expires_at timestamptz)
language sql security invoker set search_path = public, pg_temp as $$
  select * from app_private.resolve_student_access_request($1, $2);
$$;
revoke all on function app_private.resolve_student_access_request(uuid,boolean), public.resolve_student_access_request(uuid,boolean) from public, anon;
grant execute on function app_private.resolve_student_access_request(uuid,boolean), public.resolve_student_access_request(uuid,boolean) to authenticated;

create table public.workspace_intake_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  enabled boolean not null default false,
  confirmed_at timestamptz,
  confirmed_by uuid references public.profiles(id) on delete set null
);
alter table public.workspace_intake_settings enable row level security;
revoke all on public.workspace_intake_settings from public, anon, authenticated;
grant select on public.workspace_intake_settings to authenticated;
create policy intake_settings_read on public.workspace_intake_settings for select to authenticated
using (public.has_workspace_permission(workspace_id, 'students.manage') or public.is_workspace_student(workspace_id));

create sequence app_private.student_intake_version_seq;
create table public.student_intake_profiles (
  student_id uuid primary key,
  workspace_id uuid not null,
  weight_kg numeric(6,2) check (weight_kg between 1 and 500),
  height_cm integer check (height_cm between 50 and 260),
  age_years integer check (age_years between 18 and 120),
  age_recorded_at timestamptz,
  adult_confirmed_at timestamptz not null,
  goal text check (goal in ('strength','mass','conditioning','mobility','return','other')),
  goal_detail text check (length(goal_detail) <= 160),
  experience text check (experience in ('beginner','intermediate','advanced')),
  days_per_week integer check (days_per_week between 1 and 7),
  minutes_per_session integer check (minutes_per_session between 5 and 360),
  location text check (location in ('home','gym','other')),
  equipment text[] not null default '{}' check (cardinality(equipment) <= 8 and equipment <@ array['bodyweight','dumbbells','barbell','machines','bands','kettlebell','cardio','other']::text[]),
  preferences text check (length(preferences) <= 240),
  version bigint not null default nextval('app_private.student_intake_version_seq'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, student_id) references public.students(workspace_id,id) on delete cascade,
  check ((age_years is null) = (age_recorded_at is null)),
  check (num_nonnulls(weight_kg, height_cm, age_years, goal, experience, days_per_week, minutes_per_session, location, preferences) > 0 or cardinality(equipment) > 0)
);
alter table public.student_intake_profiles enable row level security;
revoke all on public.student_intake_profiles from public, anon, authenticated;
grant select on public.student_intake_profiles to authenticated;
create policy student_intake_read on public.student_intake_profiles for select to authenticated using (
  exists (select 1 from public.students s where s.id = student_id and s.workspace_id = student_intake_profiles.workspace_id
    and s.status = 'active' and (s.profile_id = (select auth.uid()) or exists (
      select 1 from public.workspaces w where w.id = s.workspace_id and w.owner_id = (select auth.uid())
        and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    )))
);

create function app_private.set_workspace_intake_enabled(target_workspace uuid, enabled boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' or not exists (
    select 1 from public.workspaces where id = target_workspace and owner_id = auth.uid()
  ) then raise exception 'Operation not permitted' using errcode = '42501'; end if;
  insert into public.workspace_intake_settings(workspace_id, enabled, confirmed_at, confirmed_by)
  values (target_workspace, enabled, now(), auth.uid()) on conflict (workspace_id) do update
  set enabled = excluded.enabled, confirmed_at = now(), confirmed_by = auth.uid();
  insert into public.audit_events(workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, auth.uid(), case when enabled then 'intake.enabled' else 'intake.disabled' end, 'workspace', target_workspace);
end;
$$;
create function public.set_workspace_intake_enabled(target_workspace uuid, enabled boolean)
returns void language sql security invoker set search_path = public, pg_temp as $$ select app_private.set_workspace_intake_enabled($1,$2); $$;

create function app_private.save_my_student_intake(payload jsonb, expected_version bigint, remove_profile boolean default false)
returns public.student_intake_profiles language plpgsql security definer set search_path = public, app_private, pg_temp as $$
declare
  student public.students%rowtype;
  old_row public.student_intake_profiles%rowtype;
  result public.student_intake_profiles%rowtype;
  age_value integer;
begin
  select * into student from public.students where profile_id = auth.uid() and status = 'active' for update;
  if not found or auth.uid() is null then raise exception 'Operation not permitted' using errcode = '42501'; end if;
  select * into old_row from public.student_intake_profiles where student_id = student.id for update;
  if old_row.version is distinct from expected_version then raise exception 'Intake version conflict' using errcode = '40001'; end if;
  if remove_profile then
    if old_row.version is not null then
      delete from public.student_intake_profiles where student_id = student.id;
      insert into public.audit_events(workspace_id, actor_id, action, entity_type, entity_id)
      values (student.workspace_id, auth.uid(), 'intake.removed', 'student', student.id);
    end if;
    return null;
  end if;
  if not exists (select 1 from public.workspace_intake_settings where workspace_id = student.workspace_id and enabled) then
    raise exception 'Intake is disabled' using errcode = '42501';
  end if;
  if payload is null or jsonb_typeof(payload) <> 'object' or jsonb_typeof(coalesce(payload->'equipment','[]'::jsonb)) <> 'array' then
    raise exception 'Invalid intake' using errcode = '22023';
  end if;
  if old_row.version is null and payload->>'adult_confirmed' is distinct from 'true' then
    raise exception 'Adult confirmation required' using errcode = '22023';
  end if;
  age_value := (payload->>'age_years')::integer;
  insert into public.student_intake_profiles(student_id, workspace_id, weight_kg, height_cm, age_years, age_recorded_at, adult_confirmed_at,
    goal, goal_detail, experience, days_per_week, minutes_per_session, location, equipment, preferences)
  values (student.id, student.workspace_id, (payload->>'weight_kg')::numeric, (payload->>'height_cm')::integer, age_value,
    case when age_value is null then null when old_row.age_years = age_value then old_row.age_recorded_at else now() end,
    coalesce(old_row.adult_confirmed_at, now()),
    payload->>'goal', nullif(trim(payload->>'goal_detail'),''), payload->>'experience', (payload->>'days_per_week')::integer,
    (payload->>'minutes_per_session')::integer, payload->>'location',
    array(select jsonb_array_elements_text(coalesce(payload->'equipment','[]'::jsonb))), nullif(trim(payload->>'preferences'),''))
  on conflict (student_id) do update set weight_kg = excluded.weight_kg, height_cm = excluded.height_cm,
    age_years = excluded.age_years, age_recorded_at = excluded.age_recorded_at, goal = excluded.goal,
    goal_detail = excluded.goal_detail, experience = excluded.experience, days_per_week = excluded.days_per_week,
    minutes_per_session = excluded.minutes_per_session, location = excluded.location, equipment = excluded.equipment,
    preferences = excluded.preferences, version = nextval('app_private.student_intake_version_seq'), updated_at = now()
  returning * into result;
  insert into public.audit_events(workspace_id, actor_id, action, entity_type, entity_id)
  values (student.workspace_id, auth.uid(), 'intake.saved', 'student', student.id);
  return result;
end;
$$;
create function public.save_my_student_intake(payload jsonb, expected_version bigint, remove_profile boolean default false)
returns public.student_intake_profiles language sql security invoker set search_path = public, pg_temp as $$
  select app_private.save_my_student_intake($1,$2,$3);
$$;
revoke all on function app_private.set_workspace_intake_enabled(uuid,boolean), public.set_workspace_intake_enabled(uuid,boolean),
  app_private.save_my_student_intake(jsonb,bigint,boolean), public.save_my_student_intake(jsonb,bigint,boolean) from public, anon;
grant execute on function app_private.set_workspace_intake_enabled(uuid,boolean), public.set_workspace_intake_enabled(uuid,boolean),
  app_private.save_my_student_intake(jsonb,bigint,boolean), public.save_my_student_intake(jsonb,bigint,boolean) to authenticated;

create function app_private.purge_student_access_requests()
returns void language plpgsql security definer set search_path = public, app_private, pg_temp as $$
begin
  delete from public.student_access_requests where expires_at <= now()
    or (status = 'approved' and resolved_at < now() - interval '30 days');
  delete from app_private.student_access_rate_limits where window_start < now() - interval '1 day';
end;
$$;
revoke all on function app_private.purge_student_access_requests() from public, anon, authenticated;
-- The project already enables pg_cron for its scheduled notification delivery.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('student-access-retention', '17 3 * * *', 'select app_private.purge_student_access_requests()');
  end if;
end;
$$;
