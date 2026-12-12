create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table public.push_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications (id) on delete cascade,
  subscription_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'expired', 'cancelled', 'failed')),
  attempts smallint not null default 0 check (attempts between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  delivered_at timestamptz,
  last_http_status integer,
  failure_code text,
  created_at timestamptz not null default now(),
  unique (notification_id, subscription_id)
);

create index push_deliveries_ready_idx on public.push_deliveries (next_attempt_at, created_at)
  where status in ('pending', 'processing');
create index push_deliveries_subscription_idx on public.push_deliveries (subscription_id, status);

alter table public.push_subscriptions enable row level security;
alter table public.push_deliveries enable row level security;
revoke all on public.push_subscriptions, public.push_deliveries from anon, authenticated;
grant all on public.push_subscriptions, public.push_deliveries to service_role;

create function app_private.enqueue_push_deliveries()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.push_deliveries (notification_id, subscription_id)
  select new.id, subscription.id
  from public.push_subscriptions subscription
  where subscription.user_id = new.recipient_user_id
    and case new.category
      when 'training' then coalesce((select preference.training_updates from public.user_preferences preference where preference.user_id = new.recipient_user_id), true)
      when 'billing' then coalesce((select preference.billing_updates from public.user_preferences preference where preference.user_id = new.recipient_user_id), true)
      when 'assessment' then coalesce((select preference.assessment_updates from public.user_preferences preference where preference.user_id = new.recipient_user_id), true)
      when 'account' then true
      else false
    end
  on conflict (notification_id, subscription_id) do nothing;
  return new;
end;
$$;

revoke all on function app_private.enqueue_push_deliveries() from public, anon, authenticated;
create trigger notifications_enqueue_push
after insert on public.notifications
for each row execute function app_private.enqueue_push_deliveries();

create function public.claim_push_deliveries(batch_size integer default 10)
returns table (
  delivery_id uuid,
  subscription_id uuid,
  notification_id uuid,
  recipient_user_id uuid,
  endpoint text,
  p256dh text,
  auth_key text,
  route text,
  attempts smallint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  bounded_batch integer := greatest(1, least(coalesce(batch_size, 10), 50));
begin
  update public.push_deliveries delivery
  set status = 'failed', failure_code = 'attempt_limit', locked_until = null
  where delivery.status = 'processing'
    and delivery.locked_until <= now()
    and delivery.attempts >= 5;

  return query
  with candidates as materialized (
    select delivery.id
    from public.push_deliveries delivery
    join public.push_subscriptions subscription on subscription.id = delivery.subscription_id
    join public.notifications notification on notification.id = delivery.notification_id
      and notification.recipient_user_id = subscription.user_id
    where delivery.attempts < 5
      and (
        (delivery.status = 'pending' and delivery.next_attempt_at <= now())
        or (delivery.status = 'processing' and delivery.locked_until <= now())
      )
    order by delivery.created_at asc
    for update of delivery skip locked
    limit bounded_batch
  ), claimed as (
    update public.push_deliveries delivery
    set status = 'processing',
        attempts = delivery.attempts + 1,
        locked_until = now() + interval '2 minutes'
    from candidates
    where delivery.id = candidates.id
    returning delivery.id, delivery.notification_id, delivery.subscription_id, delivery.attempts
  )
  select claimed.id, claimed.subscription_id, claimed.notification_id, notification.recipient_user_id,
         subscription.endpoint, subscription.p256dh, subscription.auth_key,
         notification.route, claimed.attempts
  from claimed
  join public.push_subscriptions subscription on subscription.id = claimed.subscription_id
  join public.notifications notification on notification.id = claimed.notification_id
    and notification.recipient_user_id = subscription.user_id;
end;
$$;

revoke all on function public.claim_push_deliveries(integer) from public, anon, authenticated;
grant execute on function public.claim_push_deliveries(integer) to service_role;

comment on table public.push_subscriptions is 'Server-only Web Push endpoints and keys, linked to the authenticated account.';
comment on table public.push_deliveries is 'Persistent, deduplicated push queue for existing account notifications.';
comment on function public.claim_push_deliveries(integer) is 'Claims a bounded batch of recipient-matched push deliveries for the server worker.';
