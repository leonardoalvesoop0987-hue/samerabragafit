begin;
select no_plan();
insert into auth.users(id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
('71000000-0000-0000-0000-000000000001','authenticated','authenticated','owner-intake@example.test','test',now(),'{}','{}',now(),now()),
('71000000-0000-0000-0000-000000000002','authenticated','authenticated','student-intake@example.test','test',now(),'{}','{}',now(),now()),
('71000000-0000-0000-0000-000000000003','authenticated','authenticated','other-intake@example.test','test',now(),'{}','{}',now(),now()),
('71000000-0000-0000-0000-000000000004','authenticated','authenticated','owner-other@example.test','test',now(),'{}','{}',now(),now()),
('71000000-0000-0000-0000-000000000005','authenticated','authenticated','staff-intake@example.test','test',now(),'{}','{}',now(),now());
insert into public.workspaces(id, owner_id, name) values
('72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000001','Consultoria A'),
('72000000-0000-0000-0000-000000000002','71000000-0000-0000-0000-000000000004','Consultoria B');
insert into public.students(id,workspace_id,profile_id,full_name,email,status,created_by) values
('73000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000002','Aluna A','student-intake@example.test','active','71000000-0000-0000-0000-000000000001'),
('73000000-0000-0000-0000-000000000002','72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000003','Aluna B','other-intake@example.test','active','71000000-0000-0000-0000-000000000001');
insert into public.staff_memberships(workspace_id,user_id,role,permissions,status) values
('72000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000005','assistant',array['students.read'],'active');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.save_my_student_intake('{"weight_kg":62.35}',null,false)$$,'42501','Intake is disabled','coleta inicia desativada');
select throws_ok($$select public.set_workspace_intake_enabled('72000000-0000-0000-0000-000000000001',true)$$,'42501','Operation not permitted','aluna não habilita coleta');
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.set_workspace_intake_enabled('72000000-0000-0000-0000-000000000001',true)$$,'42501','Operation not permitted','titular precisa de MFA');
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select lives_ok($$select public.set_workspace_intake_enabled('72000000-0000-0000-0000-000000000001',true)$$,'titular com MFA habilita');
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.save_my_student_intake('{"weight_kg":62.35}',null,false)$$,'22023','Adult confirmation required','coleta exige declaração de idade adulta');
select set_config('test.intake_version', (public.save_my_student_intake('{"weight_kg":62.35,"height_cm":168,"age_years":29,"goal":"strength","equipment":["bands"],"adult_confirmed":true}',null,false)).version::text,true);
select is((select count(*)::integer from public.student_intake_profiles),1,'aluna lê a própria ficha');
select ok((select age_recorded_at is not null from public.student_intake_profiles),'idade tem data do registro');
select throws_ok($$select public.save_my_student_intake('{"weight_kg":70}',null,false)$$,'40001','Intake version conflict','versão antiga é recusada');
select throws_ok($$select public.save_my_student_intake('{"weight_kg":-1}',current_setting('test.intake_version')::bigint,false)$$,'23514',null,'banco recusa peso negativo');
select throws_ok($$select public.save_my_student_intake('{"equipment":["invalid"]}',current_setting('test.intake_version')::bigint,false)$$,'23514',null,'banco recusa equipamento desconhecido');
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal1"}',true);
select is((select count(*)::integer from public.student_intake_profiles),0,'outra aluna não lê');
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}',true);
select is((select count(*)::integer from public.student_intake_profiles),0,'titular sem MFA não lê');
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select is((select count(*)::integer from public.student_intake_profiles),1,'titular com MFA lê');
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000004","role":"authenticated","aal":"aal2"}',true);
select is((select count(*)::integer from public.student_intake_profiles),0,'outra consultoria não lê');
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000005","role":"authenticated","aal":"aal2"}',true);
select is((select count(*)::integer from public.student_intake_profiles),0,'colaboradora sem permissão específica não lê');
reset role;
update public.students set status='inactive' where id='73000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}',true);
select is((select count(*)::integer from public.student_intake_profiles),0,'inativação impede leitura na mesma sessão');
select throws_ok($$select public.save_my_student_intake(null,current_setting('test.intake_version')::bigint,true)$$,'42501','Operation not permitted','inativa não apaga pela sessão antiga');
reset role;
update public.students set status='active' where id='73000000-0000-0000-0000-000000000001';
set local role authenticated;
select lives_ok($$select public.save_my_student_intake(null,current_setting('test.intake_version')::bigint,true)$$,'aluna limpa ficha');
select is((select count(*)::integer from public.student_intake_profiles),0,'limpeza preserva conta e remove ficha');
select throws_ok($$select public.submit_student_access_request('72000000-0000-0000-0000-000000000001','Teste','test@example.test',repeat('a',64))$$,'42501',null,'aluna não chama endpoint administrativo');
reset role;
set local role service_role;
select lives_ok($$select public.submit_student_access_request('72000000-0000-0000-0000-000000000001','Pedido teste','request@example.test',repeat('a',64))$$,'servidor recebe pedido');
select lives_ok($$select public.submit_student_access_request('72000000-0000-0000-0000-000000000001','Pedido teste','request@example.test',repeat('a',64))$$,'repetição é neutra');
reset role;
select is((select count(*)::integer from public.student_access_requests where email='request@example.test'),1,'pedido não duplica');
select set_config('test.request_id',(select id::text from public.student_access_requests where email='request@example.test'),true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000004","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select * from public.resolve_student_access_request(current_setting('test.request_id')::uuid,true)$$,'42501','Operation not permitted','outra consultoria não aprova');
select set_config('request.jwt.claims','{"sub":"71000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select ok((select token is not null from public.resolve_student_access_request(current_setting('test.request_id')::uuid,true)),'aprovação cria convite');
select ok((select token is null from public.resolve_student_access_request(current_setting('test.request_id')::uuid,true)),'repetição não revela token');
select set_config('test.email_token',token,true) from public.create_student_invite(
  (select student_id from public.student_access_requests where id=current_setting('test.request_id')::uuid)
);
select ok(public.prepare_student_invite_email(current_setting('test.email_token')) = 'request@example.test',
  'titular prepara envio ao endereço vinculado');
select throws_ok($$select public.prepare_student_invite_email(current_setting('test.email_token'))$$,
  '22023','Please wait before resending','reemissão por e-mail tem limite de frequência');
reset role;
select ok((select delivery_mode='email' from public.student_invites where token_hash=encode(extensions.digest(current_setting('test.email_token'),'sha256'),'hex')),
  'convite enviado exige confirmação de e-mail');
select * from finish();
rollback;
