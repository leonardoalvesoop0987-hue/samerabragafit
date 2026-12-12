-- Move privileged routines out of the exposed API schema while preserving the public RPC contract.
alter function public.handle_new_auth_user() set schema app_private;
alter function public.has_workspace_permission(uuid, text) set schema app_private;
alter function public.is_workspace_student(uuid) set schema app_private;
alter function public.can_read_student_profile(uuid) set schema app_private;
alter function public.get_my_account_area() set schema app_private;
alter function public.create_student(uuid, text, text, text) set schema app_private;
alter function public.create_student_invite(uuid) set schema app_private;
alter function public.revoke_student_invite(uuid) set schema app_private;
alter function public.accept_student_invite(text) set schema app_private;
alter function public.create_student_invite_request(uuid, uuid, text, text, text) set schema app_private;
alter function public.create_training_exercise(uuid, text, text) set schema app_private;
alter function public.create_training_exercise_media(uuid, text, text, text, boolean) set schema app_private;
alter function public.approve_training_exercise_media(uuid) set schema app_private;
alter function public.publish_training_routine(uuid, uuid, text, text, jsonb) set schema app_private;
alter function public.get_my_training_plan() set schema app_private;
alter function public.sync_training_session(uuid, uuid, jsonb, text) set schema app_private;
alter function public.update_training_session_feedback(uuid, text, boolean) set schema app_private;

revoke all on function app_private.handle_new_auth_user() from public, anon, authenticated;
revoke all on function app_private.has_workspace_permission(uuid, text) from public, anon, authenticated;
revoke all on function app_private.is_workspace_student(uuid) from public, anon, authenticated;
revoke all on function app_private.can_read_student_profile(uuid) from public, anon, authenticated;
revoke all on function app_private.get_my_account_area() from public, anon, authenticated;
revoke all on function app_private.create_student(uuid, text, text, text) from public, anon, authenticated;
revoke all on function app_private.create_student_invite(uuid) from public, anon, authenticated;
revoke all on function app_private.revoke_student_invite(uuid) from public, anon, authenticated;
revoke all on function app_private.accept_student_invite(text) from public, anon, authenticated;
revoke all on function app_private.create_student_invite_request(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function app_private.create_training_exercise(uuid, text, text) from public, anon, authenticated;
revoke all on function app_private.create_training_exercise_media(uuid, text, text, text, boolean) from public, anon, authenticated;
revoke all on function app_private.approve_training_exercise_media(uuid) from public, anon, authenticated;
revoke all on function app_private.publish_training_routine(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function app_private.get_my_training_plan() from public, anon, authenticated;
revoke all on function app_private.sync_training_session(uuid, uuid, jsonb, text) from public, anon, authenticated;
revoke all on function app_private.update_training_session_feedback(uuid, text, boolean) from public, anon, authenticated;

grant execute on function app_private.has_workspace_permission(uuid, text) to authenticated;
grant execute on function app_private.is_workspace_student(uuid) to authenticated;
grant execute on function app_private.can_read_student_profile(uuid) to authenticated;
grant execute on function app_private.get_my_account_area() to authenticated;
grant execute on function app_private.create_student(uuid, text, text, text) to authenticated;
grant execute on function app_private.create_student_invite(uuid) to authenticated;
grant execute on function app_private.revoke_student_invite(uuid) to authenticated;
grant execute on function app_private.accept_student_invite(text) to authenticated;
grant execute on function app_private.create_student_invite_request(uuid, uuid, text, text, text) to authenticated;
grant execute on function app_private.create_training_exercise(uuid, text, text) to authenticated;
grant execute on function app_private.create_training_exercise_media(uuid, text, text, text, boolean) to authenticated;
grant execute on function app_private.approve_training_exercise_media(uuid) to authenticated;
grant execute on function app_private.publish_training_routine(uuid, uuid, text, text, jsonb) to authenticated;
grant execute on function app_private.get_my_training_plan() to authenticated;
grant execute on function app_private.sync_training_session(uuid, uuid, jsonb, text) to authenticated;
grant execute on function app_private.update_training_session_feedback(uuid, text, boolean) to authenticated;

create function public.has_workspace_permission(target_workspace uuid, target_permission text)
returns boolean language sql stable security invoker set search_path = public, pg_temp
as $$ select app_private.has_workspace_permission($1, $2); $$;
create function public.is_workspace_student(target_workspace uuid)
returns boolean language sql stable security invoker set search_path = public, pg_temp
as $$ select app_private.is_workspace_student($1); $$;
create function public.can_read_student_profile(target_profile uuid)
returns boolean language sql stable security invoker set search_path = public, pg_temp
as $$ select app_private.can_read_student_profile($1); $$;
create function public.get_my_account_area()
returns text language sql stable security invoker set search_path = public, pg_temp
as $$ select app_private.get_my_account_area(); $$;
create function public.create_student(target_workspace uuid, student_name text, student_email text, student_phone text default null)
returns uuid language sql security invoker set search_path = public, pg_temp
as $$ select app_private.create_student($1, $2, $3, $4); $$;
create function public.create_student_invite(target_student uuid)
returns table(invite_id uuid, token text, expires_at timestamptz)
language sql security invoker set search_path = public, pg_temp
as $$ select * from app_private.create_student_invite($1); $$;
create function public.revoke_student_invite(target_invite uuid)
returns boolean language sql security invoker set search_path = public, pg_temp
as $$ select app_private.revoke_student_invite($1); $$;
create function public.accept_student_invite(invitation_token text)
returns uuid language sql security invoker set search_path = public, pg_temp
as $$ select app_private.accept_student_invite($1); $$;
create function public.create_student_invite_request(
  target_workspace uuid, client_request_id uuid, student_name text, student_email text, student_phone text default null
)
returns table(student_id uuid, invite_id uuid, token text, expires_at timestamptz, created boolean, replayed boolean, existing boolean)
language sql security invoker set search_path = public, pg_temp
as $$ select * from app_private.create_student_invite_request($1, $2, $3, $4, $5); $$;
create function public.create_training_exercise(target_workspace uuid, exercise_name text, exercise_instructions text default '')
returns uuid language sql security invoker set search_path = public, pg_temp
as $$ select app_private.create_training_exercise($1, $2, $3); $$;
create function public.create_training_exercise_media(
  target_exercise uuid, media_provider text, media_video_id text default null, media_asset_url text default null, confirm_rights boolean default false
)
returns uuid language sql security invoker set search_path = public, pg_temp
as $$ select app_private.create_training_exercise_media($1, $2, $3, $4, $5); $$;
create function public.approve_training_exercise_media(target_media uuid)
returns boolean language sql security invoker set search_path = public, pg_temp
as $$ select app_private.approve_training_exercise_media($1); $$;
create function public.publish_training_routine(
  target_student uuid, target_routine uuid, routine_title text, routine_notes text, routine_items jsonb
)
returns table(routine_id uuid, version_id uuid) language sql security invoker set search_path = public, pg_temp
as $$ select * from app_private.publish_training_routine($1, $2, $3, $4, $5); $$;
create function public.get_my_training_plan()
returns jsonb language sql stable security invoker set search_path = public, pg_temp
as $$ select app_private.get_my_training_plan(); $$;
create function public.sync_training_session(
  client_session_id uuid, client_idempotency_key uuid, session_payload jsonb, expected_server_hash text default null
)
returns table(sync_status text, session_id uuid, server_payload_hash text, accepted_at timestamptz, server_snapshot jsonb)
language sql security invoker set search_path = public, pg_temp
as $$ select * from app_private.sync_training_session($1, $2, $3, $4); $$;
create function public.update_training_session_feedback(
  target_session uuid, reply_text text, mark_resolved boolean default false
)
returns table(session_id uuid, feedback_status text, coach_response text, feedback_resolved_at timestamptz)
language sql security invoker set search_path = public, pg_temp
as $$ select * from app_private.update_training_session_feedback($1, $2, $3); $$;

revoke all on function public.has_workspace_permission(uuid, text) from public, anon;
revoke all on function public.is_workspace_student(uuid) from public, anon;
revoke all on function public.can_read_student_profile(uuid) from public, anon;
revoke all on function public.get_my_account_area() from public, anon;
revoke all on function public.create_student(uuid, text, text, text) from public, anon;
revoke all on function public.create_student_invite(uuid) from public, anon;
revoke all on function public.revoke_student_invite(uuid) from public, anon;
revoke all on function public.accept_student_invite(text) from public, anon;
revoke all on function public.create_student_invite_request(uuid, uuid, text, text, text) from public, anon;
revoke all on function public.create_training_exercise(uuid, text, text) from public, anon;
revoke all on function public.create_training_exercise_media(uuid, text, text, text, boolean) from public, anon;
revoke all on function public.approve_training_exercise_media(uuid) from public, anon;
revoke all on function public.publish_training_routine(uuid, uuid, text, text, jsonb) from public, anon;
revoke all on function public.get_my_training_plan() from public, anon;
revoke all on function public.sync_training_session(uuid, uuid, jsonb, text) from public, anon;
revoke all on function public.update_training_session_feedback(uuid, text, boolean) from public, anon;

grant execute on function public.has_workspace_permission(uuid, text) to authenticated;
grant execute on function public.is_workspace_student(uuid) to authenticated;
grant execute on function public.can_read_student_profile(uuid) to authenticated;
grant execute on function public.get_my_account_area() to authenticated;
grant execute on function public.create_student(uuid, text, text, text) to authenticated;
grant execute on function public.create_student_invite(uuid) to authenticated;
grant execute on function public.revoke_student_invite(uuid) to authenticated;
grant execute on function public.accept_student_invite(text) to authenticated;
grant execute on function public.create_student_invite_request(uuid, uuid, text, text, text) to authenticated;
grant execute on function public.create_training_exercise(uuid, text, text) to authenticated;
grant execute on function public.create_training_exercise_media(uuid, text, text, text, boolean) to authenticated;
grant execute on function public.approve_training_exercise_media(uuid) to authenticated;
grant execute on function public.publish_training_routine(uuid, uuid, text, text, jsonb) to authenticated;
grant execute on function public.get_my_training_plan() to authenticated;
grant execute on function public.sync_training_session(uuid, uuid, jsonb, text) to authenticated;
grant execute on function public.update_training_session_feedback(uuid, text, boolean) to authenticated;
