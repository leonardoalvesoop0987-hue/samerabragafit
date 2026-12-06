begin;

select plan(23);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('51000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'owner-requests@example.test', 'test', now(), '{}', '{"full_name":"Sâmera Teste"}', now(), now());

insert into public.workspaces (id, owner_id, name)
values ('52000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Consultoria de Teste');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '51000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.email', 'owner-requests@example.test', true);
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"51000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner-requests@example.test","aal":"aal2"}', true);

select set_config('test.student_id', student_id::text, true),
       set_config('test.invite_id', invite_id::text, true),
       set_config('test.token', token, true),
       set_config('test.created', created::text, true)
from public.create_student_invite_request(
  '52000000-0000-0000-0000-000000000001',
  '53000000-0000-0000-0000-000000000001',
  'Aluna de teste',
  'atomic@example.test',
  null
);

select is(current_setting('test.created'), 'true', 'primeira chamada cria ficha e convite juntos');
select ok(length(current_setting('test.token')) = 64, 'primeira chamada retorna token aleatório de 256 bits');
reset role;
select ok((select token_hash <> current_setting('test.token') from public.student_invites where id = current_setting('test.invite_id')::uuid), 'somente o hash do token fica persistido');
set local role authenticated;

select set_config('test.replay_student', student_id::text, true),
       set_config('test.replay_invite', invite_id::text, true),
       set_config('test.replay_token', coalesce(token, 'NULL'), true),
       set_config('test.replayed', replayed::text, true)
from public.create_student_invite_request(
  '52000000-0000-0000-0000-000000000001',
  '53000000-0000-0000-0000-000000000001',
  'Aluna de teste',
  'atomic@example.test',
  null
);

select is(current_setting('test.replayed'), 'true', 'retry da mesma chave é reconhecido');
select is(current_setting('test.replay_token'), 'NULL', 'retry não revela nem recria o token anterior');
select is(current_setting('test.replay_student'), current_setting('test.student_id'), 'retry mantém a ficha criada');
select is(current_setting('test.replay_invite'), current_setting('test.invite_id'), 'retry mantém a referência do convite criado');
select is((select count(*)::integer from public.students where email = 'atomic@example.test'), 1, 'retry da mesma tentativa não duplica ficha');

select throws_ok(
  $$select * from public.create_student_invite_request('52000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000001', 'Outro nome', 'atomic@example.test', null)$$,
  '22023', 'Invitation request key was reused with different details', 'a mesma chave não aceita conteúdo diferente'
);

select set_config('test.existing_student', student_id::text, true),
       set_config('test.existing_token', coalesce(token, 'NULL'), true),
       set_config('test.existing_flag', existing::text, true)
from public.create_student_invite_request(
  '52000000-0000-0000-0000-000000000001',
  '53000000-0000-0000-0000-000000000002',
  'Aluna de teste',
  'atomic@example.test',
  null
);
select is(current_setting('test.existing_flag'), 'true', 'nova tentativa para e-mail pendente identifica a ficha existente');
select is(current_setting('test.existing_student'), current_setting('test.student_id'), 'a ficha existente é preservada');
select is(current_setting('test.existing_token'), 'NULL', 'tentativa distinta exige reemissão explícita');
select is((select count(*)::integer from public.students where email = 'atomic@example.test'), 1, 'tentativa com nova chave não duplica ficha pendente');

select set_config('test.new_invite_id', invite_id::text, true), set_config('test.new_token', token, true)
from public.create_student_invite(current_setting('test.student_id')::uuid);
select isnt(current_setting('test.new_invite_id'), current_setting('test.invite_id'), 'reemissão intencional cria outro convite');
select isnt(current_setting('test.new_token'), current_setting('test.token'), 'reemissão entrega um token novo');
reset role;
select ok((select revoked_at is not null from public.student_invites where id = current_setting('test.invite_id')::uuid), 'reemissão revoga o convite anterior');
select is((select count(*)::integer from public.student_invites where student_id = current_setting('test.student_id')::uuid and accepted_at is null and revoked_at is null), 1, 'fica apenas um convite ativo após reemissão');

reset role;
delete from public.student_invites where id = current_setting('test.invite_id')::uuid;
select ok((select invite_id is null from public.student_invite_requests where request_id = '53000000-0000-0000-0000-000000000001'), 'exclusão do convite limpa a referência idempotente');
select ok((select expires_at is null from public.student_invite_requests where request_id = '53000000-0000-0000-0000-000000000001'), 'exclusão do convite também limpa a validade');
reset role;

create function public.test_reject_invite_insert() returns trigger
language plpgsql
as $$
begin
  if new.email = 'atomic-failure@example.test' then
    raise exception 'forced invitation failure' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger test_reject_invite_insert before insert on public.student_invites
for each row execute function public.test_reject_invite_insert();

set local role authenticated;
select throws_ok(
  $$select * from public.create_student_invite_request('52000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000003', 'Falha atômica', 'atomic-failure@example.test', null)$$,
  'P0001', 'forced invitation failure', 'falha na emissão aborta a operação inteira'
);
reset role;
select is((select count(*)::integer from public.students where email = 'atomic-failure@example.test'), 0, 'falha não deixa ficha órfã');
select is((select count(*)::integer from public.student_invite_requests where request_id = '53000000-0000-0000-0000-000000000003'), 0, 'falha não grava tentativa incompleta');

drop trigger test_reject_invite_insert on public.student_invites;
drop function public.test_reject_invite_insert();

set local role authenticated;
select set_config('test.retried_after_rollback', created::text, true)
from public.create_student_invite_request(
  '52000000-0000-0000-0000-000000000001',
  '53000000-0000-0000-0000-000000000003',
  'Falha atômica',
  'atomic-failure@example.test',
  null
);
select is(current_setting('test.retried_after_rollback'), 'true', 'após rollback a mesma chave pode concluir a operação');

select * from finish();
rollback;
