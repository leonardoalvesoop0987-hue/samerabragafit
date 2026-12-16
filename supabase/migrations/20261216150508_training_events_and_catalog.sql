-- Curated recommendations are editorial selections. Media rights are confirmed separately in the existing workflow.
alter table public.notifications drop constraint notifications_route_check;
alter table public.notifications add constraint notifications_route_check check (
  route in ('/(student)/training','/student-invoices','/assessments','/(coach)/feedbacks','/privacy')
  or route ~ '^/training-session-detail[?]sessionId=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);
create table public.training_catalog_recommendations (
  catalog_key text primary key, exercise_name text not null unique, equipment text not null,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'), channel text not null,
  duration_seconds integer not null, reviewed_at date not null, review_note text not null
);
insert into public.training_catalog_recommendations values
 ('supino-com-halteres','Supino com halteres','Halteres e banco','ceq2KGuY9Ts','Seu Personal Max',9,'2026-12-16','Banco reto, repetição de 0 a 5 s'),
 ('desenvolvimento-sentado','Desenvolvimento sentado','Halteres e banco','DFXtzdXN_iY','Marcus Menezes Personal',14,'2026-12-16','Sentado, repetição de 5 a 8 s'),
 ('levantamento-terra-romeno','Levantamento terra romeno','Halteres','0epPATwggs8','Alarcon Preparação Física',19,'2026-12-16','Dois halteres, repetição de 0 a 3 s'),
 ('mesa-flexora','Mesa flexora','Máquina','ehMkHd8EHZ8','Little Coach',10,'2026-12-16','De bruços, repetição de 0 a 2 s'),
 ('avanco-alternado','Avanço alternado','Halteres','Nx7fdQLBjK8','Coach Joilson Porto',11,'2026-12-16','Dois halteres, alternância das pernas'),
 ('prancha-lateral','Prancha lateral','Peso corporal','uruOxgAcnxk','Alan Ferreira Personal Trainer',7,'2026-12-16','Apoio no antebraço e pés empilhados'),
 ('elevacao-de-pernas-no-solo','Elevação de pernas no solo','Peso corporal','SGrcg8mmza0','Medicina Consulta',8,'2026-12-16','Elevação bilateral e retorno'),
 ('caminhada-com-pinca-de-anilhas','Caminhada com pinça de anilhas','Anilhas','ACd8i6gQ8sg','Made 2 Move Physical Therapy',14,'2026-12-16','Caminhada e pegada em pinça');
alter table public.training_catalog_recommendations
  add column editorial_status text not null default 'approved' check (editorial_status in ('approved','pending','rejected')),
  add column embed_checked_at date;
update public.training_catalog_recommendations set embed_checked_at='2026-12-16';
alter table public.training_catalog_recommendations enable row level security;
revoke all on public.training_catalog_recommendations from anon, authenticated;
grant select on public.training_catalog_recommendations to authenticated;
create policy training_recommendations_read on public.training_catalog_recommendations for select to authenticated using (true);
alter table public.training_exercises add column catalog_key text references public.training_catalog_recommendations(catalog_key);
create unique index training_exercises_catalog_key on public.training_exercises(workspace_id,catalog_key) where catalog_key is not null;
create function public.clear_changed_training_catalog() returns trigger language plpgsql
set search_path=public,pg_temp as $$
begin
  if new.catalog_key is not null and not exists (
    select 1 from public.training_catalog_recommendations r where r.catalog_key=new.catalog_key
      and lower(trim(r.exercise_name))=lower(trim(new.name))
  ) then new.catalog_key := null; end if;
  return new;
end; $$;
create trigger training_catalog_name_changed before update of name,catalog_key on public.training_exercises
for each row execute function public.clear_changed_training_catalog();
revoke all on function public.clear_changed_training_catalog() from public,anon,authenticated;

create function public.bind_training_catalog(target_exercise uuid, selected_key text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare ws uuid; exercise_name text; canonical text;
begin
  select workspace_id,name into ws,exercise_name from public.training_exercises where id=target_exercise and archived_at is null for update;
  select r.exercise_name into canonical from public.training_catalog_recommendations r where r.catalog_key=selected_key;
  if ws is null or canonical is null or lower(trim(exercise_name)) <> lower(trim(canonical))
    or not public.has_workspace_permission(ws,'exercises.manage') then
    raise exception 'Catalog exercise unavailable' using errcode='42501'; end if;
  update public.training_exercises set catalog_key=selected_key where id=target_exercise;
  return true;
end; $$;

create table public.training_session_starts (
  session_id uuid primary key, workspace_id uuid not null, student_id uuid not null,
  routine_id uuid not null, version_id uuid not null, started_at timestamptz not null,
  received_at timestamptz not null default now(),
  foreign key(workspace_id,student_id) references public.students(workspace_id,id) on delete cascade,
  foreign key(workspace_id,routine_id) references public.training_routines(workspace_id,id) on delete cascade,
  foreign key(workspace_id,version_id) references public.training_routine_versions(workspace_id,id) on delete cascade
);
alter table public.training_session_starts enable row level security;
revoke all on public.training_session_starts from anon, authenticated;
grant select on public.training_session_starts to authenticated;
create policy training_starts_coach on public.training_session_starts for select to authenticated
using (public.has_workspace_permission(workspace_id,'routines.manage') or public.has_workspace_permission(workspace_id,'sessions.read'));

create function app_private.training_start_notice(s public.training_session_starts, suppress_push boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare recipient uuid; student_name text; title_value text; notice_id uuid;
begin
  select w.owner_id, st.full_name, v.title into recipient,student_name,title_value
  from public.workspaces w join public.students st on st.workspace_id=w.id and st.id=s.student_id
  join public.training_routine_versions v on v.id=s.version_id and v.workspace_id=w.id where w.id=s.workspace_id;
  if recipient is null or not coalesce((select training_updates from public.user_preferences where user_id=recipient),true) then return; end if;
  insert into public.notifications(workspace_id,recipient_user_id,category,title,body,route,dedupe_key)
  values(s.workspace_id,recipient,'training','Treino iniciado',
    student_name || ' iniciou ' || title_value || ' às ' || to_char(s.started_at at time zone
      coalesce((select timezone from public.workspace_settings where workspace_id=s.workspace_id),'America/Sao_Paulo'),'HH24"h"MI'),
    '/training-session-detail?sessionId=' || s.session_id::text,'training-start:' || s.session_id::text)
  on conflict(recipient_user_id,dedupe_key) do nothing returning id into notice_id;
  if suppress_push and notice_id is not null then
    update public.push_deliveries set status='cancelled' where notification_id=notice_id and status='pending';
  end if;
end; $$;

create function public.start_training_session(client_session_id uuid, target_routine uuid, target_version uuid, started_at timestamptz)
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
    return true;
  end if;
  select v.title into title_value from public.training_routines r join public.training_routine_versions v on v.routine_id=r.id
  where r.id=target_routine and r.student_id=st.id and r.workspace_id=st.workspace_id and v.id=target_version
    and started_at >= v.available_from and (v.available_until is null or started_at < v.available_until);
  if not found then raise exception 'Training version unavailable' using errcode='42501'; end if;
  if exists(select 1 from public.training_session_starts s where s.student_id=st.id
    and not exists(select 1 from public.training_sessions f where f.id=s.session_id)) then
    raise exception 'Já existe uma sessão em andamento em outro aparelho.' using errcode='40001'; end if;
  insert into public.training_session_starts(session_id,workspace_id,student_id,routine_id,version_id,started_at)
  values(client_session_id,st.workspace_id,st.id,target_routine,target_version,started_at) returning * into existing;
  perform app_private.training_start_notice(existing,false);
  return true;
end; $$;

create or replace function app_private.notify_training_session()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare recipient uuid; student_name text; s public.training_session_starts; title_value text; completed_count integer; total_count integer;
begin
  select * into s from public.training_session_starts where session_id=new.id;
  if found and (s.student_id <> new.student_id or s.workspace_id <> new.workspace_id
    or s.routine_id <> new.routine_id or s.version_id <> new.routine_version_id or s.started_at <> new.started_at) then
    raise exception 'Session start does not match result' using errcode='42501'; end if;
  if not found then
    insert into public.training_session_starts(session_id,workspace_id,student_id,routine_id,version_id,started_at)
    values(new.id,new.workspace_id,new.student_id,new.routine_id,new.routine_version_id,new.started_at) returning * into s;
    perform app_private.training_start_notice(s,true);
  end if;
  select w.owner_id,st.full_name into recipient,student_name from public.workspaces w
    join public.students st on st.id=new.student_id and st.workspace_id=w.id where w.id=new.workspace_id;
  if recipient is null or not coalesce((select training_updates from public.user_preferences where user_id=recipient),true) then return new; end if;
  title_value := new.payload->>'title';
  select count(*) filter(where (x->>'completed')::boolean), count(*) into completed_count,total_count
    from jsonb_array_elements(new.payload->'sets') x;
  insert into public.notifications(workspace_id,recipient_user_id,category,title,body,route,dedupe_key)
  values(new.workspace_id,recipient,'training','Treino finalizado',
    student_name || case when new.status='completed' then ' concluiu ' else ' finalizou parcialmente ' end ||
    coalesce(title_value,'o treino') || ' em ' || ceil(new.duration_seconds/60.0)::integer || ' min, com ' ||
    completed_count || ' de ' || total_count || ' séries.',
    '/training-session-detail?sessionId=' || new.id::text,'training-finish:' || new.id::text)
  on conflict(recipient_user_id,dedupe_key) do nothing;
  return new;
end; $$;

revoke all on function app_private.training_start_notice(public.training_session_starts,boolean) from public,anon,authenticated;
revoke all on function app_private.notify_training_session() from public,anon,authenticated;
revoke all on function public.start_training_session(uuid,uuid,uuid,timestamptz),
 public.bind_training_catalog(uuid,text), public.save_training_draft(uuid,uuid,uuid,jsonb,uuid,integer),
 public.discard_training_draft(uuid,integer), public.archive_training_routine(uuid),
 public.publish_training_routine_v2(uuid,uuid,uuid,text,text,jsonb,integer[],uuid,uuid,integer),
 public.get_my_training_plan_v2(), public.update_training_exercise(uuid,text,text) from public,anon;
grant execute on function public.start_training_session(uuid,uuid,uuid,timestamptz),
 public.bind_training_catalog(uuid,text), public.save_training_draft(uuid,uuid,uuid,jsonb,uuid,integer),
 public.discard_training_draft(uuid,integer), public.archive_training_routine(uuid),
 public.publish_training_routine_v2(uuid,uuid,uuid,text,text,jsonb,integer[],uuid,uuid,integer),
 public.get_my_training_plan_v2(), public.update_training_exercise(uuid,text,text) to authenticated;

create function app_private.prepare_recommended_training_media(target_exercise uuid, confirm_rights boolean)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare ws uuid; video text; media uuid;
begin
  select e.workspace_id,r.video_id into ws,video from public.training_exercises e
    join public.training_catalog_recommendations r on r.catalog_key=e.catalog_key
  where e.id=target_exercise and e.archived_at is null and r.editorial_status='approved' and r.embed_checked_at is not null;
  if ws is null or confirm_rights is not true or not public.has_workspace_permission(ws,'media.manage')
    or not public.has_workspace_permission(ws,'media.approve') then
    raise exception 'Recommendation or rights unavailable' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target_exercise::text || video,0));
  select id into media from public.training_exercise_media where exercise_id=target_exercise and video_id=video
    and provider='youtube' and rights_confirmed and approval_status in ('approved','pending')
    order by (approval_status='approved') desc,created_at limit 1;
  if media is null then media := public.create_training_exercise_media(target_exercise,'youtube',video,null,true); end if;
  perform public.approve_training_exercise_media(media);
  return media;
end; $$;
revoke all on function app_private.prepare_recommended_training_media(uuid,boolean) from public,anon;
grant execute on function app_private.prepare_recommended_training_media(uuid,boolean) to authenticated;
create function public.prepare_recommended_training_media(target_exercise uuid,confirm_rights boolean)
returns uuid language sql security invoker set search_path=public,pg_temp
as $$ select app_private.prepare_recommended_training_media($1,$2); $$;
revoke all on function public.prepare_recommended_training_media(uuid,boolean) from public,anon;
grant execute on function public.prepare_recommended_training_media(uuid,boolean) to authenticated;

-- Keep privileged implementations in the private schema, following the existing RPC convention.
alter function public.start_training_session(uuid,uuid,uuid,timestamptz) set schema app_private;
alter function public.bind_training_catalog(uuid,text) set schema app_private;
alter function public.save_training_draft(uuid,uuid,uuid,jsonb,uuid,integer) set schema app_private;
alter function public.discard_training_draft(uuid,integer) set schema app_private;
alter function public.archive_training_routine(uuid) set schema app_private;
alter function public.publish_training_routine_v2(uuid,uuid,uuid,text,text,jsonb,integer[],uuid,uuid,integer) set schema app_private;
alter function public.get_my_training_plan_v2() set schema app_private;
alter function public.update_training_exercise(uuid,text,text) set schema app_private;

create function public.start_training_session(client_session_id uuid,target_routine uuid,target_version uuid,started_at timestamptz)
returns boolean language sql security invoker set search_path=public,pg_temp as $$ select app_private.start_training_session($1,$2,$3,$4); $$;
create function public.bind_training_catalog(target_exercise uuid,selected_key text)
returns boolean language sql security invoker set search_path=public,pg_temp as $$ select app_private.bind_training_catalog($1,$2); $$;
create function public.save_training_draft(target_student uuid,target_routine uuid,base_version uuid,editor jsonb,draft_id uuid,expected_revision integer)
returns public.training_routine_drafts language sql security invoker set search_path=public,pg_temp
as $$ select app_private.save_training_draft($1,$2,$3,$4,$5,$6); $$;
create function public.discard_training_draft(draft_id uuid,expected_revision integer)
returns boolean language sql security invoker set search_path=public,pg_temp as $$ select app_private.discard_training_draft($1,$2); $$;
create function public.archive_training_routine(target_routine uuid)
returns boolean language sql security invoker set search_path=public,pg_temp as $$ select app_private.archive_training_routine($1); $$;
create function public.publish_training_routine_v2(target_student uuid,target_routine uuid,base_version uuid,
  routine_title text,routine_notes text,routine_items jsonb,selected_days integer[],request_id uuid,
  draft_id uuid default null,expected_revision integer default null)
returns table(routine_id uuid,version_id uuid) language sql security invoker set search_path=public,pg_temp
as $$ select * from app_private.publish_training_routine_v2($1,$2,$3,$4,$5,$6,$7,$8,$9,$10); $$;
create function public.get_my_training_plan_v2() returns jsonb language sql stable security invoker
set search_path=public,pg_temp as $$ select app_private.get_my_training_plan_v2(); $$;
create function public.update_training_exercise(target_exercise uuid,exercise_name text,exercise_instructions text)
returns boolean language sql security invoker set search_path=public,pg_temp as $$ select app_private.update_training_exercise($1,$2,$3); $$;
revoke all on function public.start_training_session(uuid,uuid,uuid,timestamptz),
 public.bind_training_catalog(uuid,text), public.save_training_draft(uuid,uuid,uuid,jsonb,uuid,integer),
 public.discard_training_draft(uuid,integer), public.archive_training_routine(uuid),
 public.publish_training_routine_v2(uuid,uuid,uuid,text,text,jsonb,integer[],uuid,uuid,integer),
 public.get_my_training_plan_v2(), public.update_training_exercise(uuid,text,text) from public,anon;
grant execute on function public.start_training_session(uuid,uuid,uuid,timestamptz),
 public.bind_training_catalog(uuid,text), public.save_training_draft(uuid,uuid,uuid,jsonb,uuid,integer),
 public.discard_training_draft(uuid,integer), public.archive_training_routine(uuid),
 public.publish_training_routine_v2(uuid,uuid,uuid,text,text,jsonb,integer[],uuid,uuid,integer),
 public.get_my_training_plan_v2(), public.update_training_exercise(uuid,text,text) to authenticated;
