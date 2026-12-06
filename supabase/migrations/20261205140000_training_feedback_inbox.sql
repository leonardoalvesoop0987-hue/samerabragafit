alter table public.training_sessions
  add column coach_response text not null default ''
    check (length(coach_response) <= 2000),
  add column feedback_status text not null default 'new'
    check (feedback_status in ('new', 'resolved')),
  add column feedback_resolved_at timestamptz,
  add constraint training_sessions_feedback_resolution_check
    check (feedback_status <> 'resolved' or feedback_resolved_at is not null);

create index training_sessions_feedback_inbox_idx
  on public.training_sessions (workspace_id, feedback_status, ended_at desc)
  where length(trim(student_note)) > 0;

create function public.update_training_session_feedback(
  target_session uuid,
  reply_text text,
  mark_resolved boolean default false
)
returns table (
  session_id uuid,
  feedback_status text,
  coach_response text,
  feedback_resolved_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_workspace_id uuid;
  target_student_note text;
  normalized_reply text := btrim(coalesce(reply_text, ''));
  next_status text;
  next_resolved_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if length(normalized_reply) > 2000 then
    raise exception 'Feedback response is too long' using errcode = '22023';
  end if;

  select s.workspace_id, s.student_note
    into target_workspace_id, target_student_note
  from public.training_sessions s
  where s.id = target_session
  for update;

  if not found
    or not public.has_workspace_permission(target_workspace_id, 'sessions.manage')
    or length(trim(coalesce(target_student_note, ''))) = 0 then
    raise exception 'Training feedback is unavailable' using errcode = '42501';
  end if;

  next_status := case when mark_resolved then 'resolved' else 'new' end;
  next_resolved_at := case when mark_resolved then now() else null end;

  update public.training_sessions s
  set coach_response = normalized_reply,
      feedback_status = next_status,
      feedback_resolved_at = next_resolved_at
  where s.id = target_session;

  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    target_workspace_id,
    auth.uid(),
    'training_session_feedback.updated',
    'training_session',
    target_session,
    jsonb_build_object(
      'feedback_status', next_status,
      'response_length', length(normalized_reply)
    )
  );

  return query
    select s.id, s.feedback_status, s.coach_response, s.feedback_resolved_at
    from public.training_sessions s
    where s.id = target_session;
end;
$$;

revoke all on function public.update_training_session_feedback(uuid, text, boolean) from public, anon;
grant execute on function public.update_training_session_feedback(uuid, text, boolean) to authenticated;

comment on column public.training_sessions.coach_response is
  'Coach reply visible to the student who owns this training session.';
comment on column public.training_sessions.feedback_status is
  'Coach inbox state for sessions that contain a student_note.';
