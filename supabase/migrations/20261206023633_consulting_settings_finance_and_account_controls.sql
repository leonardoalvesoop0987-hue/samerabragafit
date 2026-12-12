create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to authenticated;

create table public.workspace_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  presentation text not null default '' check (length(presentation) <= 2000),
  support_whatsapp text check (support_whatsapp is null or support_whatsapp ~ '^\+?[0-9]{10,15}$'),
  support_email text check (support_email is null or support_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  public_contact_enabled boolean not null default false,
  timezone text not null default 'America/Sao_Paulo',
  logo_path text,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  training_updates boolean not null default true,
  billing_updates boolean not null default true,
  product_updates boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.billing_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  price_cents integer not null check (price_cents > 0),
  billing_period text not null check (billing_period in ('weekly', 'monthly', 'quarterly', 'one_time')),
  active boolean not null default true,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index billing_plans_workspace_active_idx on public.billing_plans (workspace_id, active, name);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete restrict,
  billing_plan_id uuid,
  description text not null check (length(trim(description)) between 1 and 240),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  due_date date not null,
  status text not null default 'open' check (status in ('open', 'paid', 'cancelled')),
  issued_by uuid not null references public.profiles (id) on delete restrict,
  issued_at timestamptz not null default now(),
  paid_at timestamptz,
  cancelled_at timestamptz,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, idempotency_key),
  unique (workspace_id, id),
  foreign key (workspace_id, billing_plan_id) references public.billing_plans (workspace_id, id) on delete restrict,
  check ((status = 'paid' and paid_at is not null and cancelled_at is null)
    or (status = 'cancelled' and cancelled_at is not null and paid_at is null)
    or (status = 'open' and paid_at is null and cancelled_at is null))
);

create index invoices_workspace_due_idx on public.invoices (workspace_id, due_date desc);
create index invoices_student_due_idx on public.invoices (student_id, due_date desc);

create table public.invoice_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  invoice_id uuid not null,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('issued', 'paid', 'cancelled')),
  from_status text check (from_status is null or from_status in ('open', 'paid', 'cancelled')),
  to_status text not null check (to_status in ('open', 'paid', 'cancelled')),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, invoice_id) references public.invoices (workspace_id, id) on delete cascade
);

create index invoice_events_workspace_created_idx on public.invoice_events (workspace_id, created_at desc);

create table public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'in_review', 'approved', 'rejected', 'completed')),
  handled_by uuid references public.profiles (id) on delete set null,
  resolution_note text check (resolution_note is null or length(resolution_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create unique index account_deletion_one_open_request_idx
  on public.account_deletion_requests (user_id)
  where status in ('pending', 'in_review', 'approved');
create index account_deletion_requests_user_created_idx on public.account_deletion_requests (user_id, created_at desc);

create function app_private.initialize_workspace_settings()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.workspace_settings (workspace_id)
  values (new.id)
  on conflict (workspace_id) do nothing;
  return new;
end;
$$;

create trigger workspaces_initialize_settings
after insert on public.workspaces
for each row execute function app_private.initialize_workspace_settings();

insert into public.workspace_settings (workspace_id)
select id from public.workspaces
on conflict (workspace_id) do nothing;

create function app_private.touch_account_record()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger workspace_settings_touch before update on public.workspace_settings
for each row execute function app_private.touch_account_record();
create trigger user_preferences_touch before update on public.user_preferences
for each row execute function app_private.touch_account_record();
create trigger billing_plans_touch before update on public.billing_plans
for each row execute function app_private.touch_account_record();
create trigger invoices_touch before update on public.invoices
for each row execute function app_private.touch_account_record();
create trigger account_deletion_requests_touch before update on public.account_deletion_requests
for each row execute function app_private.touch_account_record();

create function app_private.log_workspace_settings_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (new.workspace_id, auth.uid(), 'workspace.settings.updated', 'workspace_settings', new.workspace_id);
  return new;
end;
$$;

create trigger workspace_settings_audit after update on public.workspace_settings
for each row execute function app_private.log_workspace_settings_change();

create function app_private.can_read_invoice(target_invoice uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.invoices i
    join public.students s on s.id = i.student_id and s.workspace_id = i.workspace_id
    where auth.uid() is not null
      and i.id = target_invoice
      and (
        (s.profile_id = (select auth.uid()) and s.status = 'active')
        or public.has_workspace_permission(i.workspace_id, 'billing.read')
      )
  );
$$;

create function app_private.update_workspace_settings(
  target_workspace uuid,
  target_name text,
  target_presentation text,
  target_whatsapp text,
  target_email text,
  target_timezone text,
  target_public_contact_enabled boolean
)
returns public.workspace_settings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  result public.workspace_settings;
begin
  if actor is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(target_workspace, 'workspace.manage') then
    raise exception 'Workspace or settings permission not found' using errcode = '42501';
  end if;
  if target_name is null or length(trim(target_name)) not between 1 and 120
    or target_presentation is null or length(target_presentation) > 2000
    or target_whatsapp is not null and target_whatsapp !~ '^\+?[0-9]{10,15}$'
    or target_email is not null and target_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or target_timezone is null
    or not exists (select 1 from pg_timezone_names where name = target_timezone)
    or target_public_contact_enabled is null then
    raise exception 'Invalid workspace settings' using errcode = '22023';
  end if;

  update public.workspaces set name = trim(target_name) where id = target_workspace;
  update public.workspace_settings
  set presentation = target_presentation,
      support_whatsapp = target_whatsapp,
      support_email = target_email,
      timezone = target_timezone,
      public_contact_enabled = target_public_contact_enabled,
      updated_by = actor
  where workspace_id = target_workspace
  returning * into result;
  if not found then
    raise exception 'Workspace settings were not initialized' using errcode = '55000';
  end if;
  return result;
end;
$$;

create function app_private.save_billing_plan(
  target_workspace uuid,
  plan_to_update uuid,
  plan_name text,
  plan_price_cents integer,
  plan_period text
)
returns public.billing_plans
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  result public.billing_plans;
  event_action text;
begin
  if actor is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(target_workspace, 'billing.manage') then
    raise exception 'Workspace or billing permission not found' using errcode = '42501';
  end if;
  if plan_name is null or length(trim(plan_name)) not between 1 and 120
    or plan_price_cents is null or plan_price_cents <= 0
    or plan_period not in ('weekly', 'monthly', 'quarterly', 'one_time') then
    raise exception 'Invalid billing plan' using errcode = '22023';
  end if;

  if plan_to_update is null then
    insert into public.billing_plans (workspace_id, name, price_cents, billing_period, created_by)
    values (target_workspace, trim(plan_name), plan_price_cents, plan_period, actor)
    returning * into result;
    event_action := 'billing_plan.created';
  else
    update public.billing_plans
    set name = trim(plan_name), price_cents = plan_price_cents, billing_period = plan_period
    where id = plan_to_update and workspace_id = target_workspace and active
    returning * into result;
    if not found then
      raise exception 'Active billing plan not found' using errcode = '22023';
    end if;
    event_action := 'billing_plan.updated';
  end if;

  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, actor, event_action, 'billing_plan', result.id);
  return result;
end;
$$;

create function app_private.archive_billing_plan(target_plan uuid)
returns public.billing_plans
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  target_workspace uuid;
  result public.billing_plans;
begin
  if actor is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select workspace_id into target_workspace from public.billing_plans where id = target_plan;
  if not found or not public.has_workspace_permission(target_workspace, 'billing.manage') then
    raise exception 'Billing plan or permission not found' using errcode = '42501';
  end if;
  update public.billing_plans set active = false
  where id = target_plan and workspace_id = target_workspace and active
  returning * into result;
  if not found then
    select * into result from public.billing_plans where id = target_plan;
    return result;
  end if;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, actor, 'billing_plan.archived', 'billing_plan', result.id);
  return result;
end;
$$;


create function app_private.create_invoice(
  target_student uuid,
  invoice_description text,
  target_amount_cents integer,
  target_due_date date,
  client_request_id uuid,
  target_billing_plan uuid default null
)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  target record;
  selected_plan record;
  result public.invoices;
  was_created boolean := false;
begin
  if actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if client_request_id is null or target_amount_cents is null or target_amount_cents <= 0
    or target_due_date is null or invoice_description is null
    or length(trim(invoice_description)) not between 1 and 240 then
    raise exception 'Invalid invoice details' using errcode = '22023';
  end if;

  select s.id, s.workspace_id, s.status
  into target
  from public.students s
  where s.id = target_student;

  if not found then
    raise exception 'Student or billing permission not found' using errcode = '42501';
  end if;
  if target.status <> 'active'
    or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(target.workspace_id, 'billing.manage') then
    raise exception 'Student or billing permission not found' using errcode = '42501';
  end if;

  select * into result from public.invoices
  where workspace_id = target.workspace_id and idempotency_key = client_request_id;
  if found then
    if result.student_id <> target.id or result.billing_plan_id is distinct from target_billing_plan
      or result.due_date <> target_due_date
      or target_billing_plan is null and (
        result.description <> trim(invoice_description) or result.amount_cents <> target_amount_cents
      ) then
      raise exception 'Invoice request key was already used with different details' using errcode = '23505';
    end if;
    return result;
  end if;

  if target_billing_plan is not null then
    select p.id, p.workspace_id, p.name, p.price_cents
    into selected_plan
    from public.billing_plans p
    where p.id = target_billing_plan and p.workspace_id = target.workspace_id and p.active;
    if not found then
      raise exception 'Active billing plan not found' using errcode = '22023';
    end if;
    invoice_description := selected_plan.name;
    target_amount_cents := selected_plan.price_cents;
  end if;

  insert into public.invoices (
    workspace_id, student_id, billing_plan_id, description, amount_cents, due_date, issued_by, idempotency_key
  ) values (
    target.workspace_id, target.id, target_billing_plan, trim(invoice_description), target_amount_cents,
    target_due_date, actor, client_request_id
  )
  on conflict (workspace_id, idempotency_key) do nothing
  returning * into result;

  was_created := found;
  if not was_created then
    select * into result from public.invoices
    where workspace_id = target.workspace_id and idempotency_key = client_request_id;
    if result.student_id <> target.id or result.billing_plan_id is distinct from target_billing_plan
      or result.description <> trim(invoice_description)
      or result.amount_cents <> target_amount_cents or result.due_date <> target_due_date then
      raise exception 'Invoice request key was already used with different details' using errcode = '23505';
    end if;
    return result;
  end if;

  insert into public.invoice_events (workspace_id, invoice_id, actor_id, action, to_status)
  values (result.workspace_id, result.id, actor, 'issued', 'open');
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (result.workspace_id, actor, 'invoice.issued', 'invoice', result.id);
  return result;
end;
$$;

create function app_private.mark_invoice_paid(target_invoice uuid)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  invoice public.invoices;
begin
  if actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into invoice from public.invoices where id = target_invoice for update;
  if not found or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(invoice.workspace_id, 'billing.manage') then
    raise exception 'Invoice or billing permission not found' using errcode = '42501';
  end if;
  if invoice.status = 'paid' then return invoice; end if;
  if invoice.status <> 'open' then
    raise exception 'Only open invoices can be marked paid' using errcode = '22023';
  end if;

  update public.invoices set status = 'paid', paid_at = now()
  where id = invoice.id returning * into invoice;
  insert into public.invoice_events (workspace_id, invoice_id, actor_id, action, from_status, to_status)
  values (invoice.workspace_id, invoice.id, actor, 'paid', 'open', 'paid');
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (invoice.workspace_id, actor, 'invoice.paid', 'invoice', invoice.id);
  return invoice;
end;
$$;

create function app_private.cancel_invoice(target_invoice uuid)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  invoice public.invoices;
begin
  if actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into invoice from public.invoices where id = target_invoice for update;
  if not found or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or not public.has_workspace_permission(invoice.workspace_id, 'billing.manage') then
    raise exception 'Invoice or billing permission not found' using errcode = '42501';
  end if;
  if invoice.status = 'cancelled' then return invoice; end if;
  if invoice.status <> 'open' then
    raise exception 'Only open invoices can be cancelled' using errcode = '22023';
  end if;

  update public.invoices set status = 'cancelled', cancelled_at = now()
  where id = invoice.id returning * into invoice;
  insert into public.invoice_events (workspace_id, invoice_id, actor_id, action, from_status, to_status)
  values (invoice.workspace_id, invoice.id, actor, 'cancelled', 'open', 'cancelled');
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (invoice.workspace_id, actor, 'invoice.cancelled', 'invoice', invoice.id);
  return invoice;
end;
$$;

create function app_private.request_account_deletion()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  request_id uuid;
begin
  if actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select id into request_id from public.account_deletion_requests
  where user_id = actor and status in ('pending', 'in_review', 'approved')
  order by created_at desc limit 1;
  if request_id is not null then return request_id; end if;

  insert into public.account_deletion_requests (user_id)
  values (actor)
  returning id into request_id;
  return request_id;
end;
$$;

create function app_private.resolve_account_deletion(target_request uuid, next_status text, note text default null)
returns public.account_deletion_requests
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  deletion public.account_deletion_requests;
  target_workspace uuid;
begin
  if actor is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
    or next_status is null or next_status not in ('in_review', 'approved', 'rejected', 'completed')
    or note is not null and length(note) > 1000 then
    raise exception 'Invalid request' using errcode = '22023';
  end if;

  select r.* into deletion from public.account_deletion_requests r
  where r.id = target_request for update;
  if not found or not exists (
    select 1 from public.students s
    where s.profile_id = deletion.user_id
      and public.has_workspace_permission(s.workspace_id, 'privacy.manage')
  ) then
    raise exception 'Request or privacy permission not found' using errcode = '42501';
  end if;
  if deletion.status in ('completed', 'rejected') then
    raise exception 'Request is already closed' using errcode = '22023';
  end if;

  select s.workspace_id into target_workspace
  from public.students s
  where s.profile_id = deletion.user_id
    and public.has_workspace_permission(s.workspace_id, 'privacy.manage')
  limit 1;

  update public.account_deletion_requests
  set status = next_status,
      handled_by = actor,
      resolution_note = nullif(trim(note), ''),
      resolved_at = case when next_status in ('rejected', 'completed') then now() else null end
  where id = target_request
  returning * into deletion;
  insert into public.audit_events (workspace_id, actor_id, action, entity_type, entity_id)
  values (target_workspace, actor, 'account.deletion.status_changed', 'account_deletion_request', deletion.id);
  return deletion;
end;
$$;

create function public.issue_invoice(
  target_student uuid,
  invoice_description text,
  target_amount_cents integer,
  target_due_date date,
  client_request_id uuid,
  target_billing_plan uuid default null
)
returns public.invoices
language sql
security invoker
set search_path = public, pg_temp
as $$ select app_private.create_invoice($1, $2, $3, $4, $5, $6); $$;

create function public.save_billing_plan(
  target_workspace uuid,
  plan_to_update uuid,
  plan_name text,
  plan_price_cents integer,
  plan_period text
)
returns public.billing_plans
language sql
security invoker
set search_path = public, pg_temp
as $$ select app_private.save_billing_plan($1, $2, $3, $4, $5); $$;

create function public.archive_billing_plan(target_plan uuid)
returns public.billing_plans
language sql
security invoker
set search_path = public, pg_temp
as $$ select app_private.archive_billing_plan($1); $$;

create function public.mark_invoice_paid(target_invoice uuid)
returns public.invoices
language sql
security invoker
set search_path = public, pg_temp
as $$ select app_private.mark_invoice_paid($1); $$;

create function public.update_workspace_settings(
  target_workspace uuid,
  target_name text,
  target_presentation text,
  target_whatsapp text,
  target_email text,
  target_timezone text,
  target_public_contact_enabled boolean
)
returns public.workspace_settings
language sql
security invoker
set search_path = public, pg_temp
as $$ select app_private.update_workspace_settings($1, $2, $3, $4, $5, $6, $7); $$;

create function public.cancel_invoice(target_invoice uuid)
returns public.invoices
language sql
security invoker
set search_path = public, pg_temp
as $$ select app_private.cancel_invoice($1); $$;

create function public.request_account_deletion()
returns uuid
language sql
security invoker
set search_path = public, pg_temp
as $$ select app_private.request_account_deletion(); $$;

create function public.resolve_account_deletion(target_request uuid, next_status text, note text default null)
returns public.account_deletion_requests
language sql
security invoker
set search_path = public, pg_temp
as $$ select app_private.resolve_account_deletion($1, $2, $3); $$;

revoke all on function app_private.initialize_workspace_settings() from public, anon, authenticated;
revoke all on function app_private.touch_account_record() from public, anon, authenticated;
revoke all on function app_private.log_workspace_settings_change() from public, anon, authenticated;
revoke all on function app_private.can_read_invoice(uuid) from public, anon;
revoke all on function app_private.update_workspace_settings(uuid, text, text, text, text, text, boolean) from public, anon;
revoke all on function app_private.save_billing_plan(uuid, uuid, text, integer, text) from public, anon;
revoke all on function app_private.archive_billing_plan(uuid) from public, anon;
revoke all on function app_private.create_invoice(uuid, text, integer, date, uuid, uuid) from public, anon;
revoke all on function app_private.mark_invoice_paid(uuid) from public, anon;
revoke all on function app_private.cancel_invoice(uuid) from public, anon;
revoke all on function app_private.request_account_deletion() from public, anon;
revoke all on function app_private.resolve_account_deletion(uuid, text, text) from public, anon;
grant execute on function app_private.can_read_invoice(uuid) to authenticated;
grant execute on function app_private.update_workspace_settings(uuid, text, text, text, text, text, boolean) to authenticated;
grant execute on function app_private.save_billing_plan(uuid, uuid, text, integer, text) to authenticated;
grant execute on function app_private.archive_billing_plan(uuid) to authenticated;
grant execute on function app_private.create_invoice(uuid, text, integer, date, uuid, uuid) to authenticated;
grant execute on function app_private.mark_invoice_paid(uuid) to authenticated;
grant execute on function app_private.cancel_invoice(uuid) to authenticated;
grant execute on function app_private.request_account_deletion() to authenticated;
grant execute on function app_private.resolve_account_deletion(uuid, text, text) to authenticated;

revoke all on function public.issue_invoice(uuid, text, integer, date, uuid, uuid) from public, anon;
revoke all on function public.update_workspace_settings(uuid, text, text, text, text, text, boolean) from public, anon;
revoke all on function public.save_billing_plan(uuid, uuid, text, integer, text) from public, anon;
revoke all on function public.archive_billing_plan(uuid) from public, anon;
revoke all on function public.mark_invoice_paid(uuid) from public, anon;
revoke all on function public.cancel_invoice(uuid) from public, anon;
revoke all on function public.request_account_deletion() from public, anon;
revoke all on function public.resolve_account_deletion(uuid, text, text) from public, anon;
grant execute on function public.issue_invoice(uuid, text, integer, date, uuid, uuid) to authenticated;
grant execute on function public.update_workspace_settings(uuid, text, text, text, text, text, boolean) to authenticated;
grant execute on function public.save_billing_plan(uuid, uuid, text, integer, text) to authenticated;
grant execute on function public.archive_billing_plan(uuid) to authenticated;
grant execute on function public.mark_invoice_paid(uuid) to authenticated;
grant execute on function public.cancel_invoice(uuid) to authenticated;
grant execute on function public.request_account_deletion() to authenticated;
grant execute on function public.resolve_account_deletion(uuid, text, text) to authenticated;

alter table public.workspace_settings enable row level security;
alter table public.user_preferences enable row level security;
alter table public.billing_plans enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_events enable row level security;
alter table public.account_deletion_requests enable row level security;

revoke all on public.workspace_settings, public.user_preferences, public.billing_plans, public.invoices,
  public.invoice_events, public.account_deletion_requests from anon, authenticated;
grant select on public.workspace_settings to authenticated;
grant select, insert, update on public.user_preferences to authenticated;
grant select on public.billing_plans to authenticated;
grant select on public.invoices, public.invoice_events, public.account_deletion_requests to authenticated;
grant all on public.workspace_settings, public.user_preferences, public.billing_plans, public.invoices,
  public.invoice_events, public.account_deletion_requests to service_role;
grant select (presentation, support_whatsapp, support_email, public_contact_enabled)
  on public.workspace_settings to anon;

create policy workspace_settings_read_members on public.workspace_settings
for select to authenticated
using (
  public.has_workspace_permission(workspace_id, 'workspace.read')
  or public.is_workspace_student(workspace_id)
);

create policy workspace_settings_read_public_help on public.workspace_settings
for select to anon
using (public_contact_enabled);

create policy workspace_settings_update_managers on public.workspace_settings
for update to authenticated
using (public.has_workspace_permission(workspace_id, 'workspace.manage'))
with check (
  public.has_workspace_permission(workspace_id, 'workspace.manage')
  and (updated_by is null or updated_by = (select auth.uid()))
  and timezone in (select name from pg_timezone_names)
);

create policy user_preferences_own on public.user_preferences
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy billing_plans_read_scoped on public.billing_plans
for select to authenticated
using (
  public.has_workspace_permission(workspace_id, 'billing.read')
  or public.has_workspace_permission(workspace_id, 'billing.manage')
);

create policy invoices_read_scoped on public.invoices
for select to authenticated
using (app_private.can_read_invoice(id));

create policy invoice_events_read_scoped on public.invoice_events
for select to authenticated
using (app_private.can_read_invoice(invoice_id));

create policy account_deletion_requests_read_own on public.account_deletion_requests
for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.students s
    where s.profile_id = user_id
      and public.has_workspace_permission(s.workspace_id, 'privacy.manage')
  )
);

create policy workspaces_update_managers on public.workspaces
for update to authenticated
using (public.has_workspace_permission(id, 'workspace.manage'))
with check (public.has_workspace_permission(id, 'workspace.manage'));

comment on table public.workspace_settings is 'Preferências públicas e contato da consultoria. Não armazena credenciais.';
comment on table public.invoices is 'Cobrança manual em centavos de BRL, sem integração de pagamento eletrônico.';
comment on table public.invoice_events is 'Histórico imutável de emissão, baixa e cancelamento manual de faturas.';
comment on table public.account_deletion_requests is 'Pedidos de exclusão aguardam análise e execução conforme as regras de retenção da consultoria.';
