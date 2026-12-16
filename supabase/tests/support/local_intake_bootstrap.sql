-- Isolated PostgreSQL test fixture only. Never apply this file to Supabase.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema extensions;
create schema app_private;
grant usage on schema auth, extensions, app_private to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key, aud text, role text, email text, encrypted_password text,
  email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
  created_at timestamptz, updated_at timestamptz
);
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb, '{}'::jsonb);
$$;
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''), auth.jwt()->>'sub')::uuid;
$$;
-- Minimal assertion helpers let the same test SQL run without the pgTAP extension.
create function public.no_plan() returns text language sql as $$ select 'local assertions'::text $$;
create function public.ok(condition boolean, label text) returns text language plpgsql as $$
begin
  if condition is not true then raise exception 'Assertion failed: %', label; end if;
  return 'ok ' || label;
end;
$$;
create function public."is"(actual integer, expected integer, label text) returns text language sql as $$
  select public.ok(actual is not distinct from expected, label);
$$;
create function public.throws_ok(statement text, expected_code text, expected_message text, label text)
returns text language plpgsql as $$
declare actual_code text; actual_message text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics actual_code = returned_sqlstate, actual_message = message_text;
  end;
  return public.ok(actual_code = expected_code and (expected_message is null or actual_message = expected_message), label);
end;
$$;
create function public.lives_ok(statement text, label text) returns text language plpgsql as $$
begin
  execute statement;
  return 'ok ' || label;
end;
$$;
create function public.finish() returns setof text language sql as $$ select 'Assertions passed'::text $$;
