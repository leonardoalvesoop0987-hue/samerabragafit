begin;

select plan(6);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('10000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'owner@example.test', 'test', now(), '{}', '{"full_name":"Sâmera Teste"}', now(), now()),
  ('10000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'aluna1@example.test', 'test', now(), '{}', '{"full_name":"Aluna Um"}', now(), now()),
  ('10000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'aluna2@example.test', 'test', now(), '{}', '{"full_name":"Aluna Dois"}', now(), now()),
  ('10000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'sem-vinculo@example.test', 'test', now(), '{}', '{"full_name":"Sem Vínculo"}', now(), now());

insert into public.workspaces (id, owner_id, name)
values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Consultoria de Teste');

insert into public.students (id, workspace_id, profile_id, full_name, email, status, created_by)
values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'Aluna Um', 'aluna1@example.test', 'active', '10000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'Aluna Dois', 'aluna2@example.test', 'active', '10000000-0000-0000-0000-000000000001');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.email', 'owner@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner@example.test","aal":"aal1"}', true);
select is((select count(*)::integer from public.students), 2, 'proprietária com aal1 lê os alunos do próprio espaço');
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner@example.test","aal":"aal2"}', true);
select is((select count(*)::integer from public.students), 2, 'proprietária lê alunos do próprio espaço');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.email', 'aluna1@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated","email":"aluna1@example.test","aal":"aal1"}', true);
select is((select count(*)::integer from public.students), 1, 'aluna lê apenas o próprio vínculo');
select is((select full_name from public.students), 'Aluna Um', 'aluna não recebe a ficha de outra pessoa');
select is((select count(*)::integer from public.workspaces), 1, 'aluna vinculada lê o espaço da consultoria');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select is((select count(*)::integer from public.students), 0, 'conta sem vínculo não lê fichas');

select * from finish();
rollback;
