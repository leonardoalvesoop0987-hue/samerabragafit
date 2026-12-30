begin;
select no_plan();
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('81000000-0000-0000-0000-000000000001','authenticated','authenticated','coach@example.test','test',now(),'{}','{}',now(),now()),
('81000000-0000-0000-0000-000000000002','authenticated','authenticated','student1@example.test','test',now(),'{}','{}',now(),now()),
('81000000-0000-0000-0000-000000000003','authenticated','authenticated','student2@example.test','test',now(),'{}','{}',now(),now());
insert into public.workspaces(id,owner_id,name) values
('82000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000001','Consultoria');
insert into public.students(id,workspace_id,profile_id,full_name,email,status,created_by) values
('83000000-0000-0000-0000-000000000001','82000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000002','Aluna A','student1@example.test','active','81000000-0000-0000-0000-000000000001'),
('83000000-0000-0000-0000-000000000002','82000000-0000-0000-0000-000000000001','81000000-0000-0000-0000-000000000003','Aluna B','student2@example.test','active','81000000-0000-0000-0000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select set_config('test.exercise',public.create_training_exercise('82000000-0000-0000-0000-000000000001','Agachamento','Instrução')::text,true);
select set_config('test.catalog_exercise',public.create_training_exercise('82000000-0000-0000-0000-000000000001','Supino com halteres','')::text,true);
select ok(public.bind_training_catalog(current_setting('test.catalog_exercise')::uuid,'supino-com-halteres'),'vínculo exato do catálogo');
select throws_ok(format('select public.prepare_recommended_training_media(%L,false)',current_setting('test.catalog_exercise')),
  '42501',null,'mídia exige confirmação de direitos');
select set_config('test.media',public.prepare_recommended_training_media(current_setting('test.catalog_exercise')::uuid,true)::text,true);
select ok(public.prepare_recommended_training_media(current_setting('test.catalog_exercise')::uuid,true)::text=current_setting('test.media'),
  'mídia aprovada reutilizada');
select throws_ok(format('select public.bind_training_catalog(%L,%L)',current_setting('test.exercise'),'supino-com-halteres'),
  '42501',null,'variante diferente não recebe o vídeo');
select set_config('test.items',jsonb_build_array(jsonb_build_object('exerciseId',current_setting('test.exercise'),
  'sets',2,'reps','10','load','','restSeconds',60,'observation','Atenção'))::text,true);
select set_config('test.publication',to_jsonb(p)::text,true)
from public.publish_training_routine_v2('83000000-0000-0000-0000-000000000001',null,null,'Treino A','',
  current_setting('test.items')::jsonb,array[1,3],'84000000-0000-0000-0000-000000000001') p;
select ok((select routine_id::text = current_setting('test.publication')::jsonb->>'routine_id'
  from public.publish_training_routine_v2('83000000-0000-0000-0000-000000000001',null,null,'Treino A','',
    current_setting('test.items')::jsonb,array[1,3],'84000000-0000-0000-0000-000000000001')), 'publicação repetida mantém ficha');
select set_config('test.routine',current_setting('test.publication')::jsonb->>'routine_id',true);
select set_config('test.version',current_setting('test.publication')::jsonb->>'version_id',true);
reset role;
update public.training_routine_versions set available_from=now()-interval '1 hour' where id=current_setting('test.version')::uuid;
set local role authenticated;
select set_config('test.item',id::text,true) from public.training_routine_items where routine_version_id=current_setting('test.version')::uuid;
select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000003","role":"authenticated"}',true);
select ok(public.get_my_training_plan_v2()='[]'::jsonb,'outra aluna não vê a ficha');
select throws_ok(format('select public.archive_training_routine(%L)',current_setting('test.routine')),'42501',null,'aluna não arquiva');
select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select ok(jsonb_array_length(public.get_my_training_plan_v2())=1,'aluna vê ficha própria');
select ok(public.get_my_training_plan_v2()->0->'days'='[1,3]'::jsonb,'dias publicados');
select ok(public.start_training_session('85000000-0000-0000-0000-000000000001',current_setting('test.routine')::uuid,
  current_setting('test.version')::uuid,now()-interval '30 minutes'),'início registrado');
select ok(public.start_training_session('85000000-0000-0000-0000-000000000001',current_setting('test.routine')::uuid,
  current_setting('test.version')::uuid,now()-interval '30 minutes'),'início repetido');
select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select ok(public.archive_training_routine(current_setting('test.routine')::uuid),'arquivar');
select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select ok(public.get_my_training_plan_v2()='[]'::jsonb,'arquivada sai da agenda');
select set_config('test.payload',jsonb_build_object('routineId',current_setting('test.routine'),'routineVersionId',current_setting('test.version'),
  'title','Treino A','startedAt',now()-interval '30 minutes','endedAt',now(),'durationSeconds',1800,'pausedSeconds',0,
  'restSeconds',0,'effortScore',null,'studentNote','','status','partial','sets',
  (select jsonb_agg(jsonb_build_object('setId',gen_random_uuid(),'routineItemId',current_setting('test.item'),
    'setNumber',n,'position',1,'exerciseName','Agachamento','prescribedReps','10','prescribedLoad','',
    'prescribedRestSeconds',60,'actualReps','','actualLoad','','actualRestSeconds',0,'completed',false))
    from generate_series(1,2) n))::text,true);
select ok((select sync_status='synced' from public.sync_training_session('85000000-0000-0000-0000-000000000001',
  '86000000-0000-0000-0000-000000000001',current_setting('test.payload')::jsonb,null)),'sessão iniciada conclui após arquivamento');
select ok((select sync_status='already_synced' from public.sync_training_session('85000000-0000-0000-0000-000000000001',
  '86000000-0000-0000-0000-000000000001',current_setting('test.payload')::jsonb,null)),'reenvio idempotente');
select throws_ok(format('select public.start_training_session(%L,%L,%L,now())',
  '85000000-0000-0000-0000-000000000002',current_setting('test.routine'),current_setting('test.version')),
  '42501',null,'não inicia ficha arquivada');
select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select set_config('test.draft',to_jsonb(public.save_training_draft('83000000-0000-0000-0000-000000000001',
  current_setting('test.routine')::uuid,current_setting('test.version')::uuid,'{"title":"Treino A"}',null,null))::text,true);
select throws_ok(format('select public.save_training_draft(%L,%L,%L,%L,%L,99)',
  '83000000-0000-0000-0000-000000000001',current_setting('test.routine'),current_setting('test.version'),
  '{"title":"Treino A"}',current_setting('test.draft')::jsonb->>'id'),'40001',null,'revisão desatualizada recusada');
select ok((select routine_id=current_setting('test.routine')::uuid
  from public.publish_training_routine_v2('83000000-0000-0000-0000-000000000001',current_setting('test.routine')::uuid,
    current_setting('test.version')::uuid,'Treino A revisado','',current_setting('test.items')::jsonb,array[2,4],
    '84000000-0000-0000-0000-000000000002',(current_setting('test.draft')::jsonb->>'id')::uuid,1)),
  'reativação mantém identidade');
select throws_ok(format('select * from public.publish_training_routine_v2(%L,%L,%L,%L,%L,%L,%L,%L)',
  '83000000-0000-0000-0000-000000000001',current_setting('test.routine'),current_setting('test.version'),
  'Edição antiga','',current_setting('test.items'),'{}','84000000-0000-0000-0000-000000000003'),
  '40001',null,'versão de origem desatualizada recusada');
reset role;
select ok((select count(*)=2 from public.notifications where dedupe_key in
 ('training-start:85000000-0000-0000-0000-000000000001','training-finish:85000000-0000-0000-0000-000000000001')),'avisos distintos sem duplicatas');
select set_config('test.new_version',id::text,true) from public.training_routine_versions
  where routine_id=current_setting('test.routine')::uuid order by available_from desc limit 1;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select ok(public.start_training_session('85000000-0000-0000-0000-000000000003',current_setting('test.routine')::uuid,
  current_setting('test.new_version')::uuid,now()),'novo início registrado');
select throws_ok($$select public.close_training_session_start('85000000-0000-0000-0000-000000000003')$$,
  '42501',null,'aluna não encerra início pela consultoria');
select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select ok(public.close_training_session_start('85000000-0000-0000-0000-000000000003'),'consultoria encerra início autorizado');
select ok(public.close_training_session_start('85000000-0000-0000-0000-000000000003'),'encerramento repetido é idempotente');
select set_config('request.jwt.claims','{"sub":"81000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select throws_ok(format('select public.start_training_session(%L,%L,%L,now())',
  '85000000-0000-0000-0000-000000000003',current_setting('test.routine'),current_setting('test.new_version')),
  '40001',null,'início encerrado não é retomado');
select ok(public.start_training_session('85000000-0000-0000-0000-000000000004',current_setting('test.routine')::uuid,
  current_setting('test.new_version')::uuid,now()),'novo início permitido após encerramento');
reset role;
select * from finish();
rollback;
