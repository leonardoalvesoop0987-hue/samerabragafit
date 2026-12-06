begin;

select plan(14);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('11000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'owner@example.test', 'test', now(), '{}', '{"full_name":"Sâmera Teste"}', now(), now()),
  ('11000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'aluna1@example.test', 'test', now(), '{}', '{"full_name":"Aluna Um"}', now(), now()),
  ('11000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'errado@example.test', 'test', now(), '{}', '{"full_name":"Aluna Dois"}', now(), now()),
  ('11000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'revogada@example.test', 'test', now(), '{}', '{"full_name":"Aluna Três"}', now(), now()),
  ('11000000-0000-0000-0000-000000000005', 'authenticated', 'authenticated', 'vencida@example.test', 'test', now(), '{}', '{"full_name":"Aluna Quatro"}', now(), now());

insert into public.workspaces (id, owner_id, name)
values ('21000000-0000-0000-0000-000000000001', '11000000-0000-0000-0000-000000000001', 'Consultoria de Teste');

insert into public.students (id, workspace_id, full_name, email, status, created_by)
values
  ('31000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000001', 'Aluna Um', 'aluna1@example.test', 'pending', '11000000-0000-0000-0000-000000000001'),
  ('31000000-0000-0000-0000-000000000002', '21000000-0000-0000-0000-000000000001', 'Aluna Dois', 'aluna2@example.test', 'pending', '11000000-0000-0000-0000-000000000001'),
  ('31000000-0000-0000-0000-000000000003', '21000000-0000-0000-0000-000000000001', 'Aluna Três', 'revogada@example.test', 'pending', '11000000-0000-0000-0000-000000000001'),
  ('31000000-0000-0000-0000-000000000004', '21000000-0000-0000-0000-000000000001', 'Aluna Quatro', 'vencida@example.test', 'pending', '11000000-0000-0000-0000-000000000001');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '11000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.email', 'owner@example.test', true);
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"11000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner@example.test","aal":"aal2"}', true);
select set_config('test.created_student', student_id::text, true)
from public.create_student_invite_request(
  '21000000-0000-0000-0000-000000000001',
  '41000000-0000-0000-0000-000000000001',
  'Nova Aluna',
  ' NOVA@example.test ',
  null
);
reset role;
select is((select status from public.students where id = current_setting('test.created_student')::uuid), 'pending', 'cadastro inicia pendente e sem vínculo');
select is((select email from public.students where id = current_setting('test.created_student')::uuid), 'nova@example.test', 'e-mail é normalizado antes de salvar');
set local role authenticated;
select throws_ok($$select * from public.create_student_invite_request('21000000-0000-0000-0000-000000000001', '41000000-0000-0000-0000-000000000002', 'Sem e-mail', null, null)$$, '22023', 'Invalid student details', 'cadastro sem e-mail válido é recusado');
select set_config('test.invite.one', token, true) from public.create_student_invite('31000000-0000-0000-0000-000000000001');
select set_config('test.invite.two', token, true) from public.create_student_invite('31000000-0000-0000-0000-000000000002');
select set_config('test.invite.three', token, true), set_config('test.invite.three.id', invite_id::text, true)
from public.create_student_invite('31000000-0000-0000-0000-000000000003');
select set_config('test.invite.four', token, true) from public.create_student_invite('31000000-0000-0000-0000-000000000004');

select ok(length(current_setting('test.invite.one')) = 64, 'convite gera token aleatório de 256 bits');
reset role;
select ok((select token_hash <> current_setting('test.invite.one') from public.student_invites where student_id = '31000000-0000-0000-0000-000000000001'), 'banco guarda somente o hash do token');
select is((select count(*)::integer from public.student_invites where token_hash = current_setting('test.invite.one')), 0, 'token em texto não fica armazenado');

set local role authenticated;
select set_config('request.jwt.claim.sub', '11000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.email', 'aluna1@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"11000000-0000-0000-0000-000000000002","role":"authenticated","email":"aluna1@example.test","aal":"aal1"}', true);
select is(public.accept_student_invite(current_setting('test.invite.one')), '31000000-0000-0000-0000-000000000001'::uuid, 'aluna aceita convite do próprio e-mail');
reset role;
select is((select profile_id from public.students where id = '31000000-0000-0000-0000-000000000001'), '11000000-0000-0000-0000-000000000002'::uuid, 'aceite vincula o perfil e ativa o cadastro');
select is((select accepted_by from public.student_invites where student_id = '31000000-0000-0000-0000-000000000001'), '11000000-0000-0000-0000-000000000002'::uuid, 'aceite fica associado à conta que consumiu o token');
select ok(not has_table_privilege('authenticated', 'public.student_invites', 'select'), 'cliente não lê tokens diretamente');

set local role authenticated;
select set_config('request.jwt.claim.sub', '11000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.email', 'aluna1@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"11000000-0000-0000-0000-000000000002","role":"authenticated","email":"aluna1@example.test","aal":"aal1"}', true);
select throws_ok($$select public.accept_student_invite(current_setting('test.invite.one'))$$, 'P0001', 'Invite is invalid or unavailable', 'convite já usado é recusado');

select set_config('request.jwt.claim.sub', '11000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claim.email', 'errado@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"11000000-0000-0000-0000-000000000003","role":"authenticated","email":"errado@example.test","aal":"aal1"}', true);
select throws_ok($$select public.accept_student_invite(current_setting('test.invite.two'))$$, 'P0001', 'Invite is invalid or unavailable', 'convite de outro e-mail é recusado');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.email', 'owner@example.test', true);
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"11000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner@example.test","aal":"aal2"}', true);
select public.revoke_student_invite(current_setting('test.invite.three.id')::uuid);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11000000-0000-0000-0000-000000000004', true);
select set_config('request.jwt.claim.email', 'revogada@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"11000000-0000-0000-0000-000000000004","role":"authenticated","email":"revogada@example.test","aal":"aal1"}', true);
select throws_ok($$select public.accept_student_invite(current_setting('test.invite.three'))$$, 'P0001', 'Invite is invalid or unavailable', 'convite revogado é recusado');

reset role;
update public.student_invites set created_at = now() - interval '9 days', expires_at = now() - interval '1 day' where student_id = '31000000-0000-0000-0000-000000000004';
set local role authenticated;
select set_config('request.jwt.claim.sub', '11000000-0000-0000-0000-000000000005', true);
select set_config('request.jwt.claim.email', 'vencida@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"11000000-0000-0000-0000-000000000005","role":"authenticated","email":"vencida@example.test","aal":"aal1"}', true);
select throws_ok($$select public.accept_student_invite(current_setting('test.invite.four'))$$, 'P0001', 'Invite is invalid or unavailable', 'convite expirado é recusado');

select * from finish();
rollback;
