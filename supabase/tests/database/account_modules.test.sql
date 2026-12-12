begin;

select plan(48);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('59000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'owner-modules@example.test', 'test', now(), '{}', '{"full_name":"Proprietária de Teste"}', now(), now()),
  ('59000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'student-a@example.test', 'test', now(), '{}', '{"full_name":"Aluna A"}', now(), now()),
  ('59000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'student-b@example.test', 'test', now(), '{}', '{"full_name":"Aluna B"}', now(), now()),
  ('59000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'staff-modules@example.test', 'test', now(), '{}', '{"full_name":"Equipe de Teste"}', now(), now());

insert into public.workspaces (id, owner_id, name)
values ('5a000000-0000-0000-0000-000000000001', '59000000-0000-0000-0000-000000000001', 'Consultoria de Módulos');

insert into public.students (id, workspace_id, profile_id, full_name, email, status, created_by)
values
  ('5b000000-0000-0000-0000-000000000001', '5a000000-0000-0000-0000-000000000001', '59000000-0000-0000-0000-000000000002', 'Aluna A', 'student-a@example.test', 'active', '59000000-0000-0000-0000-000000000001'),
  ('5b000000-0000-0000-0000-000000000002', '5a000000-0000-0000-0000-000000000001', '59000000-0000-0000-0000-000000000003', 'Aluna B', 'student-b@example.test', 'active', '59000000-0000-0000-0000-000000000001');

insert into public.staff_memberships (workspace_id, user_id, role, permissions)
values (
  '5a000000-0000-0000-0000-000000000001',
  '59000000-0000-0000-0000-000000000004',
  'assistant',
  array['workspace.read', 'team.read', 'students.read', 'files.read']
);

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '59000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.email', 'owner-modules@example.test', true);
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner-modules@example.test","aal":"aal2"}', true);

select ok(not has_table_privilege('anon', 'public.invoices', 'select'), 'anônimos não têm leitura direta de faturas');
select ok(has_table_privilege('authenticated', 'public.invoices', 'select'), 'a leitura autenticada continua sujeita a RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.invoices'::regclass), 'faturas têm RLS ativo');
select ok(not (select prosecdef from pg_proc where oid = 'public.issue_invoice(uuid,text,integer,date,uuid,uuid)'::regprocedure), 'RPC pública de fatura é security invoker');
select ok((select prosecdef from pg_proc where oid = 'app_private.create_invoice(uuid,text,integer,date,uuid,uuid)'::regprocedure), 'função interna de fatura é security definer');
select ok(not has_function_privilege('anon', 'app_private.create_invoice(uuid,text,integer,date,uuid,uuid)', 'execute'), 'anônimos não executam funções internas');
set local role service_role;
select ok((select not public from storage.buckets where id = 'private-student-files'), 'bucket de arquivos é privado');
set local role authenticated;

select set_config('test.settings', (public.update_workspace_settings(
  '5a000000-0000-0000-0000-000000000001', 'Consultoria de Teste', 'Apresentação', '+5511999999999',
  'suporte@example.test', 'America/Sao_Paulo', true
)).workspace_id::text, true);
select is((select name from public.workspaces where id = current_setting('test.settings')::uuid), 'Consultoria de Teste', 'configuração atualiza o nome da consultoria');
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner-modules@example.test","aal":"aal1"}', true);
select throws_ok(
  $$select public.update_workspace_settings('5a000000-0000-0000-0000-000000000001', 'Nome sem MFA', '', null, null, 'America/Sao_Paulo', false)$$,
  '42501', 'Workspace or settings permission not found', 'alterar configurações exige MFA'
);
select throws_ok(
  $$select public.create_staff_invite('5a000000-0000-0000-0000-000000000001', 'newstaff@example.test', 'assistant', array['workspace.read'], repeat('a', 64))$$,
  '42501', 'Workspace administration permission not found', 'convidar equipe exige MFA'
);
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner-modules@example.test","aal":"aal2"}', true);

select set_config('test.plan', (public.save_billing_plan(
  '5a000000-0000-0000-0000-000000000001', null, 'Acompanhamento mensal', 12500, 'monthly'
)).id::text, true);
select is((select price_cents from public.billing_plans where id = current_setting('test.plan')::uuid), 12500, 'plano é salvo em centavos');

select set_config('test.invoice', (public.issue_invoice(
  '5b000000-0000-0000-0000-000000000001', 'Mensalidade', 12500, '2027-01-05',
  '5c000000-0000-0000-0000-000000000001', current_setting('test.plan')::uuid
)).id::text, true);
select is((select amount_cents from public.invoices where id = current_setting('test.invoice')::uuid), 12500, 'fatura usa o preço atual do plano em centavos');
select is((public.issue_invoice(
  '5b000000-0000-0000-0000-000000000001', 'Mensalidade', 12500, '2027-01-05',
  '5c000000-0000-0000-0000-000000000001', current_setting('test.plan')::uuid
)).id::text, current_setting('test.invoice'), 'repetir a solicitação mantém a mesma fatura');
select is((public.mark_invoice_paid(current_setting('test.invoice')::uuid)).status, 'paid', 'baixa manual altera o status da fatura');
select is((public.mark_invoice_paid(current_setting('test.invoice')::uuid)).status, 'paid', 'repetir a baixa mantém o status sem falha');
select is((select count(*)::integer from public.invoice_events where invoice_id = current_setting('test.invoice')::uuid), 2, 'histórico registra emissão e uma única baixa');
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner-modules@example.test","aal":"aal1"}', true);
select throws_ok(
  $$select public.mark_invoice_paid(current_setting('test.invoice')::uuid)$$,
  '42501', 'Invoice or billing permission not found', 'dar baixa em fatura exige MFA'
);
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner-modules@example.test","aal":"aal2"}', true);

select set_config('test.template', (public.publish_assessment_template(
  '5a000000-0000-0000-0000-000000000001', 'Avaliação inicial',
  '[{"key":"weight_kg","label":"Peso em kg","required":true},{"key":"notes","label":"Medidas e observações","required":false}]'::jsonb
)).id::text, true);
select is((select version from public.assessment_templates where id = current_setting('test.template')::uuid), 1, 'primeiro modelo recebe a versão 1');
select set_config('test.assessment', (public.request_student_assessment(
  '5b000000-0000-0000-0000-000000000001', current_setting('test.template')::uuid
)).id::text, true);
select is((public.request_student_assessment(
  '5b000000-0000-0000-0000-000000000001', current_setting('test.template')::uuid
)).id::text, current_setting('test.assessment'), 'repetir a solicitação não cria outra avaliação aberta');

select set_config('request.jwt.claim.sub', '59000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.email', 'student-a@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000002","role":"authenticated","email":"student-a@example.test","aal":"aal1"}', true);
select is((public.submit_student_assessment(
  current_setting('test.assessment')::uuid, '{"weight_kg":"64,5","notes":"Sem observações"}'::jsonb
)).status, 'submitted', 'aluna responde a avaliação solicitada');
select is((public.submit_student_assessment(
  current_setting('test.assessment')::uuid, '{"weight_kg":"64,5","notes":"Sem observações"}'::jsonb
)).id::text, current_setting('test.assessment'), 'repetir a resposta mantém o mesmo registro');
select set_config('test.proof', (public.begin_workspace_file_upload(
  '5b000000-0000-0000-0000-000000000001', 'comprovante.pdf', 'application/pdf', 4096,
  'document', '5c000000-0000-0000-0000-000000000003', current_setting('test.invoice')::uuid
)).id::text, true);
select is((public.begin_workspace_file_upload(
  '5b000000-0000-0000-0000-000000000001', 'comprovante.pdf', 'application/pdf', 4096,
  'document', '5c000000-0000-0000-0000-000000000003', current_setting('test.invoice')::uuid
)).id::text, current_setting('test.proof'), 'repetir o início do envio reutiliza o mesmo registro');
select is((public.begin_workspace_file_upload(
  '5b000000-0000-0000-0000-000000000001', 'comprovante.pdf', 'application/pdf', 4096,
  'document', '5c000000-0000-0000-0000-000000000003', current_setting('test.invoice')::uuid
)).invoice_id::text, current_setting('test.invoice'), 'o comprovante fica ligado à própria fatura');
select is((public.begin_workspace_file_upload(
  '5b000000-0000-0000-0000-000000000001', 'comprovante.pdf', 'application/pdf', 4096,
  'document', '5c000000-0000-0000-0000-000000000003', current_setting('test.invoice')::uuid
)).upload_status, 'pending', 'o registro fica pendente até confirmar o objeto');
select is((select count(*)::integer from public.workspace_files where id = current_setting('test.proof')::uuid), 0, 'aluno não lê metadados de um upload incompleto');
select set_config('test.file', (public.register_workspace_file(
  '5b000000-0000-0000-0000-000000000001', 'progresso.png', 'image/png', 2048, 'progress_photo'
)).id::text, true);
select ok((select object_path like '5a000000-0000-0000-0000-000000000001/5b000000-0000-0000-0000-000000000001/%' from public.workspace_files where id = current_setting('test.file')::uuid), 'caminho de arquivo fica restrito ao espaço e ao aluno');
select is((select count(*)::integer from public.invoices where id = current_setting('test.invoice')::uuid), 1, 'aluna consulta a própria fatura');
select is((select count(*)::integer from public.student_assessments where id = current_setting('test.assessment')::uuid), 1, 'aluna consulta a própria avaliação');
select is((select count(*)::integer from public.workspace_files where id = current_setting('test.file')::uuid), 1, 'aluna consulta o próprio arquivo');

select set_config('request.jwt.claim.sub', '59000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.email', 'owner-modules@example.test', true);
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner-modules@example.test","aal":"aal2"}', true);
select is((public.review_student_assessment(current_setting('test.assessment')::uuid, 'Resultado revisado pela consultoria.')).status, 'reviewed', 'proprietária libera o resultado revisado');
select set_config('request.jwt.claim.sub', '59000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.email', 'student-a@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000002","role":"authenticated","email":"student-a@example.test","aal":"aal1"}', true);
select is((select count(*)::integer from public.notifications), 4, 'avisos de fatura e avaliação aparecem uma vez para a aluna');

select set_config('request.jwt.claim.sub', '59000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claim.email', 'student-b@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000003","role":"authenticated","email":"student-b@example.test","aal":"aal1"}', true);
select ok(app_private.can_read_profile_avatar('59000000-0000-0000-0000-000000000003'), 'aluna pode consultar o próprio avatar privado');
select ok(not app_private.can_read_profile_avatar('59000000-0000-0000-0000-000000000002'), 'aluna não consulta avatar de outra conta');
select ok(has_column_privilege('authenticated', 'public.profiles', 'full_name', 'UPDATE'), 'aluna pode atualizar o próprio nome');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'avatar_path', 'UPDATE'), 'avatar só muda pela função validada');
select is((select count(*)::integer from public.invoices where id = current_setting('test.invoice')::uuid), 0, 'outra aluna não consulta a fatura');
select is((select count(*)::integer from public.student_assessments where id = current_setting('test.assessment')::uuid), 0, 'outra aluna não consulta a avaliação');
select is((select count(*)::integer from public.workspace_files where id = current_setting('test.file')::uuid), 0, 'outra aluna não consulta o arquivo');
select throws_ok(
  $$select public.register_workspace_file('5b000000-0000-0000-0000-000000000001', 'outro.png', 'image/png', 1024, 'progress_photo')$$,
  '42501', 'File upload permission not found', 'aluna não envia arquivos para a ficha de outra conta'
);
select throws_ok(
  $$select public.mark_workspace_file_deleted(current_setting('test.file')::uuid)$$,
  '42501', 'File or delete permission not found', 'aluna não remove arquivo de outra conta'
);
select throws_ok(
  $$select public.begin_workspace_file_upload('5b000000-0000-0000-0000-000000000001', 'outro.pdf', 'application/pdf', 1024, 'document', '5c000000-0000-0000-0000-000000000004', current_setting('test.invoice')::uuid)$$,
  '42501', 'Invoice or invoice proof permission not found', 'aluna B não vincula comprovante à fatura de A'
);
select throws_ok(
  $$select public.set_my_profile_avatar('59000000-0000-0000-0000-000000000002/foto.jpg')$$,
  '22023', 'Avatar path is invalid or missing', 'aluna não define caminho de avatar de outra conta'
);

select set_config('request.jwt.claim.sub', '59000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.email', 'owner-modules@example.test', true);
select set_config('request.jwt.claim.aal', 'aal2', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000001","role":"authenticated","email":"owner-modules@example.test","aal":"aal2"}', true);
set local role service_role;
select lives_ok(
  $$update public.students set status = 'inactive' where id = '5b000000-0000-0000-0000-000000000001'$$,
  'fixture privilegiada inativa o vínculo para testar revogação'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '59000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.email', 'student-a@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000002","role":"authenticated","email":"student-a@example.test","aal":"aal1"}', true);
select is((select count(*)::integer from public.invoices where id = current_setting('test.invoice')::uuid), 0, 'inativação revoga leitura da fatura');
select is((select count(*)::integer from public.student_assessments where id = current_setting('test.assessment')::uuid), 0, 'inativação revoga leitura da avaliação');
select is((select count(*)::integer from public.workspace_files where id = current_setting('test.file')::uuid), 0, 'inativação revoga leitura do arquivo');

select set_config('request.jwt.claim.sub', '59000000-0000-0000-0000-000000000004', true);
select set_config('request.jwt.claim.email', 'staff-modules@example.test', true);
select set_config('request.jwt.claim.aal', 'aal1', true);
select set_config('request.jwt.claims', '{"sub":"59000000-0000-0000-0000-000000000004","role":"authenticated","email":"staff-modules@example.test","aal":"aal1"}', true);
select throws_ok(
  $$select public.issue_invoice('5b000000-0000-0000-0000-000000000002', 'Mensalidade', 12500, '2027-02-05', '5c000000-0000-0000-0000-000000000002', null)$$,
  '42501', 'Student or billing permission not found', 'colaborador sem permissão financeira não emite fatura'
);
select throws_ok(
  $$select public.mark_invoice_paid(current_setting('test.invoice')::uuid)$$,
  '42501', 'Invoice or billing permission not found', 'colaborador sem permissão financeira não dá baixa'
);

select * from finish();
rollback;
