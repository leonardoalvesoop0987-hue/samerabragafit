begin;

select plan(13);

select has_table('public', 'push_subscriptions', 'push subscriptions table exists');
select has_table('public', 'push_deliveries', 'push delivery queue exists');
select ok((select relrowsecurity from pg_class where oid = 'public.push_subscriptions'::regclass), 'push subscriptions enable RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.push_deliveries'::regclass), 'push deliveries enable RLS');
select ok(not has_table_privilege('anon', 'public.push_subscriptions', 'select'), 'anonymous users cannot read subscriptions');
select ok(not has_table_privilege('authenticated', 'public.push_subscriptions', 'select'), 'authenticated users cannot read server subscriptions');
select ok(not has_table_privilege('authenticated', 'public.push_deliveries', 'select'), 'authenticated users cannot read the delivery queue');
select ok(has_function_privilege('service_role', 'public.claim_push_deliveries(integer)', 'execute'), 'service role can claim deliveries');
select ok(not has_function_privilege('authenticated', 'public.claim_push_deliveries(integer)', 'execute'), 'authenticated users cannot claim deliveries');

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('5c000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'push-a@example.test', 'test', now(), '{}', '{}', now(), now()),
  ('5c000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'push-b@example.test', 'test', now(), '{}', '{}', now(), now());

insert into public.workspaces (id, owner_id, name)
values ('5d000000-0000-0000-0000-000000000001', '5c000000-0000-0000-0000-000000000001', 'Push tests');

insert into public.user_preferences (user_id, training_updates, billing_updates, product_updates, assessment_updates)
values
  ('5c000000-0000-0000-0000-000000000001', true, false, false, true),
  ('5c000000-0000-0000-0000-000000000002', true, true, false, true);

insert into public.push_subscriptions (id, user_id, endpoint, p256dh, auth_key)
values
  ('5e000000-0000-0000-0000-000000000001', '5c000000-0000-0000-0000-000000000001', 'https://fcm.googleapis.com/push/a', 'test-key-a1', 'test-auth-a1'),
  ('5e000000-0000-0000-0000-000000000002', '5c000000-0000-0000-0000-000000000001', 'https://fcm.googleapis.com/push/a2', 'test-key-a2', 'test-auth-a2'),
  ('5e000000-0000-0000-0000-000000000003', '5c000000-0000-0000-0000-000000000002', 'https://fcm.googleapis.com/push/b', 'test-key-b', 'test-auth-b');

insert into public.notifications (id, workspace_id, recipient_user_id, category, title, body, route, dedupe_key)
values ('5f000000-0000-0000-0000-000000000001', '5d000000-0000-0000-0000-000000000001', '5c000000-0000-0000-0000-000000000001', 'training', 'Treino sincronizado', 'Um aluno concluiu uma sessão de treino.', '/(coach)/feedbacks', 'push-training-one');

select is((select count(*)::integer from public.push_deliveries where notification_id = '5f000000-0000-0000-0000-000000000001'), 2, 'event queues one delivery per subscription of its recipient');
select ok(not exists (
  select 1 from public.push_deliveries delivery
  join public.push_subscriptions subscription on subscription.id = delivery.subscription_id
  where delivery.notification_id = '5f000000-0000-0000-0000-000000000001'
    and subscription.user_id <> '5c000000-0000-0000-0000-000000000001'
), 'event never queues another account subscription');

insert into public.notifications (id, workspace_id, recipient_user_id, category, title, body, route, dedupe_key)
values ('5f000000-0000-0000-0000-000000000002', '5d000000-0000-0000-0000-000000000001', '5c000000-0000-0000-0000-000000000001', 'billing', 'Fatura registrada', 'Uma atualização está disponível.', '/student-invoices', 'push-billing-disabled');
select is((select count(*)::integer from public.push_deliveries where notification_id = '5f000000-0000-0000-0000-000000000002'), 0, 'disabled notification preferences suppress push queue entries');

insert into public.notifications (id, workspace_id, recipient_user_id, category, title, body, route, dedupe_key)
values ('5f000000-0000-0000-0000-000000000003', '5d000000-0000-0000-0000-000000000001', '5c000000-0000-0000-0000-000000000001', 'training', 'Treino sincronizado', 'Um aluno concluiu uma sessão de treino.', '/(coach)/feedbacks', 'push-training-one')
on conflict (recipient_user_id, dedupe_key) do nothing;
select is((select count(*)::integer from public.push_deliveries where notification_id = '5f000000-0000-0000-0000-000000000001'), 2, 'repeated event does not duplicate push deliveries');

select * from finish();
rollback;
