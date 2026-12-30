begin;

select plan(29);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('71000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'coach-session@example.test', 'test', now(), '{}', '{"full_name":"Personal Teste"}', now(), now()),
  ('71000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'student-session@example.test', 'test', now(), '{}', '{"full_name":"Aluna Teste"}', now(), now()),
  ('71000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'other-session@example.test', 'test', now(), '{}', '{"full_name":"Outra Conta"}', now(), now());

insert into public.workspaces (id, owner_id, name)
values ('72000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', 'Consultoria de Sessões');

insert into public.students (id, workspace_id, profile_id, full_name, email, status, created_by)
values ('73000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000002', 'Aluna Teste', 'student-session@example.test', 'active', '71000000-0000-0000-0000-000000000001');

insert into public.training_exercises (id, workspace_id, name, instructions, created_by)
values ('74000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 'Agachamento', 'Coluna neutra', '71000000-0000-0000-0000-000000000001');

insert into public.training_routines (id, workspace_id, student_id, title, status, latest_version_number, created_by)
values ('75000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '73000000-0000-0000-0000-000000000001', 'Treino A', 'published', 1, '71000000-0000-0000-0000-000000000001');

insert into public.training_routine_versions (id, workspace_id, routine_id, version_number, title, notes, created_by)
values ('76000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '75000000-0000-0000-0000-000000000001', 1, 'Treino A', '', '71000000-0000-0000-0000-000000000001');

update public.training_routine_versions set available_from = now() - interval '1 hour'
where id = '76000000-0000-0000-0000-000000000001';

update public.training_routines set current_version_id = '76000000-0000-0000-0000-000000000001'
where id = '75000000-0000-0000-0000-000000000001';

insert into public.training_routine_items (id, workspace_id, routine_version_id, position, exercise_id, exercise_name, instructions, sets, reps, load, rest_seconds)
values ('77000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', '76000000-0000-0000-0000-000000000001', 1, '74000000-0000-0000-0000-000000000001', 'Agachamento', 'Coluna neutra', 2, '10', '20 kg', 60);

select set_config('test.payload', jsonb_build_object(
  'routineId', '75000000-0000-0000-0000-000000000001',
  'routineVersionId', '76000000-0000-0000-0000-000000000001',
  'title', 'Treino A',
  'startedAt', (now() - interval '30 minutes')::text,
  'endedAt', now()::text,
  'durationSeconds', 1200,
  'pausedSeconds', 30,
  'restSeconds', 60,
  'effortScore', 6,
  'studentNote', 'Bom treino',
  'status', 'completed',
  'sets', jsonb_build_array(
    jsonb_build_object('setId', '78000000-0000-0000-0000-000000000001', 'routineItemId', '77000000-0000-0000-0000-000000000001', 'position', 1, 'setNumber', 1, 'exerciseName', 'Agachamento', 'prescribedReps', '10', 'prescribedLoad', '20 kg', 'prescribedRestSeconds', 60, 'actualReps', '10', 'actualLoad', '20 kg', 'actualRestSeconds', 30, 'completed', true),
    jsonb_build_object('setId', '78000000-0000-0000-0000-000000000002', 'routineItemId', '77000000-0000-0000-0000-000000000001', 'position', 1, 'setNumber', 2, 'exerciseName', 'Agachamento', 'prescribedReps', '10', 'prescribedLoad', '20 kg', 'prescribedRestSeconds', 60, 'actualReps', '10', 'actualLoad', '20 kg', 'actualRestSeconds', 30, 'completed', true)
  )
)::text, true);

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.email', 'student-session@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"71000000-0000-0000-0000-000000000002","role":"authenticated","email":"student-session@example.test","aal":"aal1"}', true);

select set_config('test.sync_status', sync_status, true), set_config('test.server_hash', server_payload_hash, true)
from public.sync_training_session(
  '79000000-0000-0000-0000-000000000001',
  '7a000000-0000-0000-0000-000000000001',
  current_setting('test.payload')::jsonb,
  null
);
select is(current_setting('test.sync_status'), 'synced', 'primeiro envio grava a sessão');
select is((select student_note from public.training_sessions where id = '79000000-0000-0000-0000-000000000001'), 'Bom treino', 'o comentário de feedback fica associado à sessão');
select is((select count(*)::integer from public.training_sessions where student_id = '73000000-0000-0000-0000-000000000001'), 1, 'a sessão aparece no histórico do aluno');
select is((select count(*)::integer from public.training_session_sets where session_id = '79000000-0000-0000-0000-000000000001'), 2, 'as séries executadas ficam separadas da prescrição');
select is((select count(*)::integer from public.training_sessions), 1, 'aluna vinculada pode consultar sua sessão');

select set_config('test.retry_status', sync_status, true)
from public.sync_training_session(
  '79000000-0000-0000-0000-000000000001',
  '7a000000-0000-0000-0000-000000000001',
  current_setting('test.payload')::jsonb,
  null
);
select is(current_setting('test.retry_status'), 'already_synced', 'reenvio idempotente recebe a confirmação anterior');
select is((select count(*)::integer from public.training_sessions), 1, 'reenvio não duplica histórico');

select throws_ok($$select * from public.sync_training_session(
  '79000000-0000-0000-0000-000000000003', '7a000000-0000-0000-0000-000000000003',
  current_setting('test.payload')::jsonb #- '{sets,1}', null)$$,
  '22023', 'Session sets do not match the prescription', 'envio que omite série prescrita é recusado');

select throws_ok($$select * from public.sync_training_session(
  '79000000-0000-0000-0000-000000000004', '7a000000-0000-0000-0000-000000000004',
  jsonb_set(current_setting('test.payload')::jsonb, '{sets,1,setNumber}', to_jsonb(1), true), null)$$,
  '22023', 'Session sets do not match the prescription', 'série duplicada não substitui a série omitida');

select throws_ok($$select * from public.sync_training_session(
  '79000000-0000-0000-0000-000000000005', '7a000000-0000-0000-0000-000000000005',
  jsonb_set(current_setting('test.payload')::jsonb, '{sets,1,completed}', 'false'::jsonb, true), null)$$,
  '22023', 'Session with unfinished sets must be partial', 'treino completo exige todas as séries marcadas');

select set_config('test.partial_status', sync_status, true)
from public.sync_training_session(
  '79000000-0000-0000-0000-000000000002',
  '7a000000-0000-0000-0000-000000000002',
  jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(current_setting('test.payload')::jsonb, '{status}', to_jsonb('partial'::text), true),
        '{sets,0,setId}', to_jsonb('78000000-0000-0000-0000-000000000003'::text), true
      ),
      '{sets,1,setId}', to_jsonb('78000000-0000-0000-0000-000000000004'::text), true
    ),
    '{sets,1,completed}', 'false'::jsonb, true
  ),
  null
);
select is(current_setting('test.partial_status'), 'synced', 'sessão parcial mantém séries pendentes e sincroniza');
select is((select count(*)::integer from public.training_session_sets where session_id = '79000000-0000-0000-0000-000000000002' and completed is false), 1, 'a série pendente fica registrada como parcial');

select set_config('test.conflict_status', sync_status, true), set_config('test.conflict_note', server_snapshot ->> 'studentNote', true)
from public.sync_training_session(
  '79000000-0000-0000-0000-000000000001',
  '7a000000-0000-0000-0000-000000000001',
  jsonb_set(current_setting('test.payload')::jsonb, '{studentNote}', to_jsonb('Minha cópia'::text), true),
  null
);
select is(current_setting('test.conflict_status'), 'conflict', 'payload diferente exige revisão explícita');
select is(current_setting('test.conflict_note'), 'Bom treino', 'conflito retorna a cópia do servidor');
select is((select student_note from public.training_sessions where id = '79000000-0000-0000-0000-000000000001'), 'Bom treino', 'conflito não sobrescreve o servidor automaticamente');

select set_config('test.resolved_status', sync_status, true)
from public.sync_training_session(
  '79000000-0000-0000-0000-000000000001',
  '7a000000-0000-0000-0000-000000000001',
  jsonb_set(current_setting('test.payload')::jsonb, '{studentNote}', to_jsonb('Minha cópia'::text), true),
  current_setting('test.server_hash')
);
select is(current_setting('test.resolved_status'), 'resolved', 'aluna pode manter a cópia local após comparar o hash');
select is((select student_note from public.training_sessions where id = '79000000-0000-0000-0000-000000000001'), 'Minha cópia', 'resolução confirmada atualiza o feedback');
select is((select actual_load from public.training_session_sets where session_id = '79000000-0000-0000-0000-000000000001' and set_number = 1), '20 kg', 'a série preserva a carga executada separada da carga prescrita');

select set_config('test.stale_status', sync_status, true)
from public.sync_training_session(
  '79000000-0000-0000-0000-000000000001',
  '7a000000-0000-0000-0000-000000000001',
  jsonb_set(current_setting('test.payload')::jsonb, '{studentNote}', to_jsonb('Versão antiga'::text), true),
  current_setting('test.server_hash')
);
select is(current_setting('test.stale_status'), 'conflict', 'hash desatualizado não substitui uma resolução mais nova');
select is((select student_note from public.training_sessions where id = '79000000-0000-0000-0000-000000000001'), 'Minha cópia', 'versão mais recente permanece salva');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claim.email', 'other-session@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"71000000-0000-0000-0000-000000000003","role":"authenticated","email":"other-session@example.test","aal":"aal1"}', true);
select throws_ok($$select * from public.sync_training_session('79000000-0000-0000-0000-000000000002', '7a000000-0000-0000-0000-000000000002', current_setting('test.payload')::jsonb, null)$$, '42501', 'Active student profile required', 'conta sem vínculo não envia treino');
select is((select count(*)::integer from public.training_sessions), 0, 'outra conta não vê o histórico da aluna');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.email', 'coach-session@example.test', true);
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated","email":"coach-session@example.test","aal":"aal2"}', true);
select is((select count(*)::integer from public.training_sessions), 2, 'personal autorizado consulta sessões e feedback');
select lives_ok($$select * from public.update_training_session_feedback('79000000-0000-0000-0000-000000000001', 'Ótima evolução', true)$$, 'personal responde e resolve o feedback');
select is((select coach_response from public.training_sessions where id = '79000000-0000-0000-0000-000000000001'), 'Ótima evolução', 'a resposta da personal fica gravada');
select is((select feedback_status from public.training_sessions where id = '79000000-0000-0000-0000-000000000001'), 'resolved', 'feedback resolvido sai da fila de novos');
select ok((select feedback_resolved_at is not null from public.training_sessions where id = '79000000-0000-0000-0000-000000000001'), 'a resolução recebe data auditável');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claim.email', 'other-session@example.test', true);
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"71000000-0000-0000-0000-000000000003","role":"authenticated","email":"other-session@example.test","aal":"aal2"}', true);
select throws_ok($$select * from public.update_training_session_feedback('79000000-0000-0000-0000-000000000001', 'Resposta indevida', true)$$, '42501', 'Training feedback is unavailable', 'conta sem permissão não responde feedback de outra aluna');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.email', 'student-session@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"71000000-0000-0000-0000-000000000002","role":"authenticated","email":"student-session@example.test","aal":"aal1"}', true);
select is((select coach_response from public.training_sessions where id = '79000000-0000-0000-0000-000000000001'), 'Ótima evolução', 'aluna vinculada vê a resposta da personal');

select * from finish();
rollback;
