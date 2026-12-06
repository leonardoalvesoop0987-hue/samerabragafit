begin;

select plan(17);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('51000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'coach@example.test', 'test', now(), '{}', '{"full_name":"Personal de Teste"}', now(), now()),
  ('51000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'student1@example.test', 'test', now(), '{}', '{"full_name":"Aluna Um"}', now(), now()),
  ('51000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'student2@example.test', 'test', now(), '{}', '{"full_name":"Aluna Dois"}', now(), now());

insert into public.workspaces (id, owner_id, name)
values ('52000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Consultoria de Teste');

insert into public.students (id, workspace_id, profile_id, full_name, email, status, created_by)
values
  ('53000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000002', 'Aluna Um', 'student1@example.test', 'active', '51000000-0000-0000-0000-000000000001'),
  ('53000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000003', 'Aluna Dois', 'student2@example.test', 'active', '51000000-0000-0000-0000-000000000001');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '51000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.email', 'coach@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"51000000-0000-0000-0000-000000000001","role":"authenticated","email":"coach@example.test","aal":"aal1"}', true);
select throws_ok(
  $$select public.create_training_exercise('52000000-0000-0000-0000-000000000001', 'Agachamento', '')$$,
  '42501', 'Operation not permitted', 'personal sem MFA não altera o catálogo'
);

select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"51000000-0000-0000-0000-000000000001","role":"authenticated","email":"coach@example.test","aal":"aal2"}', true);
select set_config('test.exercise', public.create_training_exercise(
  '52000000-0000-0000-0000-000000000001', 'Agachamento', 'Manter o tronco estável.'
)::text, true);
select is((select name from public.training_exercises where id = current_setting('test.exercise')::uuid), 'Agachamento', 'personal registra exercício no catálogo');
select throws_ok(
  $$select public.create_training_exercise_media(current_setting('test.exercise')::uuid, 'youtube', 'AbCdEf123_0', null, false)$$,
  '22023', 'Media usage rights must be confirmed', 'mídia sem confirmação de uso é recusada'
);
select set_config('test.media', public.create_training_exercise_media(
  current_setting('test.exercise')::uuid, 'youtube', 'AbCdEf123_0', null, true
)::text, true);
select is((select approval_status from public.training_exercise_media where id = current_setting('test.media')::uuid), 'pending', 'mídia submetida aguarda aprovação antes de ser usada');
select ok(public.approve_training_exercise_media(current_setting('test.media')::uuid), 'personal registra a aprovação da mídia');
select is((select approval_status from public.training_exercise_media where id = current_setting('test.media')::uuid), 'approved', 'mídia aprovada fica disponível para prescrição');

select set_config('test.routine', routine_id::text, true)
from public.publish_training_routine(
  '53000000-0000-0000-0000-000000000001', null, 'Treino A', 'Execução controlada.',
  jsonb_build_array(jsonb_build_object(
    'exerciseId', current_setting('test.exercise'), 'mediaId', current_setting('test.media'),
    'sets', 3, 'reps', '10–12', 'load', '12 kg', 'restSeconds', 60
  ))
);
select is((select latest_version_number from public.training_routines where id = current_setting('test.routine')::uuid), 1, 'primeira publicação cria a versão 1');
select is((select media_url from public.training_routine_items where routine_version_id = (select current_version_id from public.training_routines where id = current_setting('test.routine')::uuid)), 'https://www.youtube.com/watch?v=AbCdEf123_0', 'versão guarda a origem da mídia aprovada');

select set_config('test.version.two', version_id::text, true)
from public.publish_training_routine(
  '53000000-0000-0000-0000-000000000001', current_setting('test.routine')::uuid, 'Treino A', 'Carga ajustada.',
  jsonb_build_array(jsonb_build_object(
    'exerciseId', current_setting('test.exercise'), 'mediaId', current_setting('test.media'),
    'sets', 4, 'reps', '8–10', 'load', '14 kg', 'restSeconds', 75
  ))
);
select is((select latest_version_number from public.training_routines where id = current_setting('test.routine')::uuid), 2, 'nova publicação avança a versão');
select is((
  select i.reps from public.training_routine_items i
  join public.training_routine_versions v on v.id = i.routine_version_id
  where v.routine_id = current_setting('test.routine')::uuid and v.version_number = 1
), '10–12', 'versão anterior preserva a prescrição publicada');

select set_config('request.jwt.claim.sub', '51000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.email', 'student1@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"51000000-0000-0000-0000-000000000002","role":"authenticated","email":"student1@example.test","aal":"aal1"}', true);
select is(jsonb_array_length(public.get_my_training_plan()), 1, 'aluna recebe sua rotina publicada');
select is((public.get_my_training_plan() -> 0 ->> 'version'), '2', 'aluna recebe a versão mais recente');
select is((public.get_my_training_plan() -> 0 -> 'items' -> 0 ->> 'mediaVideoId'), 'AbCdEf123_0', 'aluna recebe a mídia anexada à versão');

select set_config('request.jwt.claim.sub', '51000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claim.email', 'student2@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"51000000-0000-0000-0000-000000000003","role":"authenticated","email":"student2@example.test","aal":"aal1"}', true);
select is(jsonb_array_length(public.get_my_training_plan()), 0, 'outra aluna não recebe a ficha');
select is((select count(*)::integer from public.training_routine_items), 0, 'RLS oculta os itens da rotina de outra aluna');
select is((select count(*)::integer from public.training_exercises), 0, 'RLS oculta o catálogo da aluna');
select throws_ok(
  $$select * from public.publish_training_routine('53000000-0000-0000-0000-000000000001', null, 'Treino de outra conta', '', '[]'::jsonb)$$,
  '42501', 'Student is unavailable', 'aluna não publica rotina na ficha de outra conta'
);

select * from finish();
rollback;
