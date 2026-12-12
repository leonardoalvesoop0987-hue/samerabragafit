alter table public.student_invites
  add constraint student_invites_id_expires_at_key unique (id, expires_at);

create table public.student_invite_requests (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  request_id uuid not null,
  payload_fingerprint text not null check (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  student_id uuid,
  invite_id uuid,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (created_by, request_id),
  foreign key (workspace_id, student_id)
    references public.students (workspace_id, id) on delete cascade,
  foreign key (invite_id, expires_at)
    references public.student_invites (id, expires_at) on delete set null (invite_id, expires_at),
  check (
    (student_id is null and invite_id is null and expires_at is null)
    or (student_id is not null and (
      (invite_id is null and expires_at is null)
      or (invite_id is not null and expires_at is not null)
    ))
  )
);

alter table public.student_invite_requests enable row level security;
revoke all on public.student_invite_requests from public, anon, authenticated;
grant all on public.student_invite_requests to service_role;

create or replace function public.create_student_invite_request(
  target_workspace uuid,
  client_request_id uuid,
  student_name text,
  student_email text,
  student_phone text default null
)
returns table(
  student_id uuid,
  invite_id uuid,
  token text,
  expires_at timestamptz,
  created boolean,
  replayed boolean,
  existing boolean
)
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  normalized_name text := trim(student_name);
  normalized_email text := lower(trim(student_email));
  normalized_phone text := nullif(trim(student_phone), '');
  payload_hash text;
  inserted_count integer;
  previous_request public.student_invite_requests%rowtype;
  found_student_id uuid;
  found_invite_id uuid;
  found_expiry timestamptz;
  new_student_id uuid;
  new_invitation record;
begin
  if auth.uid() is null or not public.has_workspace_permission(target_workspace, 'students.manage') then
    raise exception 'Operation not permitted' using errcode = '42501';
  end if;
  if client_request_id is null then
    raise exception 'Invalid invitation request' using errcode = '22023';
  end if;
  if normalized_name is null or length(normalized_name) not between 1 and 160
    or normalized_email is null or position('@' in normalized_email) < 2 then
    raise exception 'Invalid student details' using errcode = '22023';
  end if;

  payload_hash := encode(
    extensions.digest(
      jsonb_build_array(target_workspace, normalized_name, normalized_email, normalized_phone)::text,
      'sha256'
    ),
    'hex'
  );

  -- Serialize first invitations for the same workspace and email, including concurrent requests.
  perform pg_advisory_xact_lock(hashtextextended(target_workspace::text || ':' || normalized_email, 0));

  insert into public.student_invite_requests (workspace_id, created_by, request_id, payload_fingerprint)
  values (target_workspace, auth.uid(), client_request_id, payload_hash)
  on conflict (created_by, request_id) do nothing;
  get diagnostics inserted_count = row_count;

  if inserted_count = 0 then
    select * into previous_request
    from public.student_invite_requests r
    where r.created_by = auth.uid() and r.request_id = client_request_id
    for update;

    if previous_request.payload_fingerprint <> payload_hash then
      raise exception 'Invitation request key was reused with different details' using errcode = '22023';
    end if;

    return query select previous_request.student_id, previous_request.invite_id,
      null::text, previous_request.expires_at, false, true, false;
    return;
  end if;

  -- A different attempt for the same pending email must not create another student.
  select s.id into found_student_id
  from public.students s
  where s.workspace_id = target_workspace
    and s.email = normalized_email
    and s.status = 'pending'
    and s.profile_id is null
  order by s.created_at, s.id
  limit 1
  for update;

  if found_student_id is not null then
    select i.id, i.expires_at into found_invite_id, found_expiry
    from public.student_invites i
    where i.student_id = found_student_id
      and i.accepted_at is null
      and i.revoked_at is null
      and i.expires_at > now()
    order by i.created_at desc
    limit 1;

    update public.student_invite_requests r
    set student_id = found_student_id, invite_id = found_invite_id, expires_at = found_expiry
    where r.created_by = auth.uid() and r.request_id = client_request_id;

    return query select found_student_id, found_invite_id, null::text, found_expiry, false, false, true;
    return;
  end if;

  new_student_id := public.create_student(
    target_workspace,
    normalized_name,
    normalized_email,
    normalized_phone
  );

  select i.* into new_invitation
  from public.create_student_invite(new_student_id) i;

  if not found or new_invitation.token is null then
    raise exception 'Invitation was not created' using errcode = 'P0001';
  end if;

  update public.student_invite_requests r
  set student_id = new_student_id,
      invite_id = new_invitation.invite_id,
      expires_at = new_invitation.expires_at
  where r.created_by = auth.uid() and r.request_id = client_request_id;

  return query select new_student_id, new_invitation.invite_id, new_invitation.token,
    new_invitation.expires_at, true, false, false;
end;
$$;

revoke all on function public.create_student(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.create_student_invite_request(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.create_student_invite_request(uuid, uuid, text, text, text) to authenticated;
