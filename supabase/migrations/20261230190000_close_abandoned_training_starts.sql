-- Close abandoned starts without deleting their history or notices.
alter table public.training_session_starts add column closed_at timestamptz,
  add column closed_by uuid references auth.users(id);

create or replace function app_private.start_training_session(client_session_id uuid, target_routine uuid, target_version uuid, started_at timestamptz)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare st record; existing public.training_session_starts; title_value text;
begin
  select id,workspace_id into st from public.students where profile_id=auth.uid() and status='active';
  if not found or client_session_id is null or started_at is null or started_at > now()+interval '5 minutes' then
    raise exception 'Invalid session' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(st.id::text,0));
  select * into existing from public.training_session_starts where session_id=client_session_id;
  if found then
    if existing.student_id <> st.id or existing.routine_id <> target_routine or existing.version_id <> target_version
      or existing.started_at <> start_training_session.started_at then
      raise exception 'Session conflict' using errcode='40001'; end if;
    if existing.closed_at is not null then raise exception 'Session closed' using errcode='40001'; end if;
    return true;
  end if;
  select v.title into title_value from public.training_routines r join public.training_routine_versions v on v.routine_id=r.id
  where r.id=target_routine and r.student_id=st.id and r.workspace_id=st.workspace_id and v.id=target_version
    and started_at >= v.available_from and (v.available_until is null or started_at < v.available_until);
  if not found then raise exception 'Training version unavailable' using errcode='42501'; end if;
  if exists(select 1 from public.training_session_starts s where s.student_id=st.id
    and s.closed_at is null and not exists(select 1 from public.training_sessions f where f.id=s.session_id)) then
    raise exception 'Já existe uma sessão em andamento em outro aparelho.' using errcode='40001'; end if;
  insert into public.training_session_starts(session_id,workspace_id,student_id,routine_id,version_id,started_at)
  values(client_session_id,st.workspace_id,st.id,target_routine,target_version,started_at) returning * into existing;
  perform app_private.training_start_notice(existing,false);
  return true;
end; $$;

create function app_private.close_training_session_start(target_session uuid)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare s public.training_session_starts;
begin
  select * into s from public.training_session_starts where session_id=target_session;
  if not found or auth.uid() is null or not public.has_workspace_permission(s.workspace_id,'routines.manage') then
    raise exception 'Session unavailable' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(s.student_id::text,0));
  select * into s from public.training_session_starts where session_id=target_session for update;
  if s.closed_at is not null then return true; end if;
  if exists(select 1 from public.training_sessions where id=target_session) then
    raise exception 'Session already completed' using errcode='40001';
  end if;
  update public.training_session_starts set closed_at=now(), closed_by=auth.uid() where session_id=target_session;
  return true;
end; $$;

create function app_private.reject_closed_training_session() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.student_id::text,0));
  if exists(select 1 from public.training_session_starts where session_id=new.id and closed_at is not null) then
    raise exception 'Session closed' using errcode='40001';
  end if;
  return new;
end; $$;
create trigger reject_closed_training_session before insert or update on public.training_sessions
for each row execute function app_private.reject_closed_training_session();

create function public.close_training_session_start(target_session uuid)
returns boolean language sql security invoker set search_path=public,pg_temp
as $$ select app_private.close_training_session_start($1); $$;
revoke all on function app_private.close_training_session_start(uuid),
  app_private.reject_closed_training_session(), public.close_training_session_start(uuid) from public,anon;
grant execute on function app_private.close_training_session_start(uuid),
  public.close_training_session_start(uuid) to authenticated;
