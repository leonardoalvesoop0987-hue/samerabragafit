-- Keep identity and workspace permissions while accepting the regular session.
do $migration$
declare
  item record;
  definition text;
  using_expr text;
  check_expr text;
  statement text;
begin
  for item in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'app_private') and p.prokind = 'f' and p.prosrc like '%aal2%'
  loop
    definition := pg_get_functiondef(item.oid);
    definition := replace(definition, $q$coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'$q$, $q$(auth.uid() is null)$q$);
    definition := replace(definition, $q$coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'$q$, $q$(auth.uid() is not null)$q$);
    definition := replace(definition, $q$coalesce((select auth.jwt() ->> 'aal'), current_setting('request.jwt.claim.aal', true)) = 'aal2'$q$, $q$((select auth.uid()) is not null)$q$);
    if definition like '%aal2%' then raise exception 'Unrecognized assurance check in function %', item.oid::regprocedure; end if;
    execute definition;
  end loop;

  for item in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
    where schemaname in ('public', 'storage') and (coalesce(qual, '') like '%aal2%' or coalesce(with_check, '') like '%aal2%')
  loop
    using_expr := item.qual;
    check_expr := item.with_check;
    using_expr := replace(replace(using_expr,
      $q$COALESCE((auth.jwt() ->> 'aal'::text), 'aal1'::text) = 'aal2'::text$q$, $q$(auth.uid() is not null)$q$),
      $q$COALESCE(( SELECT (auth.jwt() ->> 'aal'::text)), 'aal1'::text) = 'aal2'::text$q$, $q$(auth.uid() is not null)$q$);
    check_expr := replace(replace(check_expr,
      $q$COALESCE((auth.jwt() ->> 'aal'::text), 'aal1'::text) = 'aal2'::text$q$, $q$(auth.uid() is not null)$q$),
      $q$COALESCE(( SELECT (auth.jwt() ->> 'aal'::text)), 'aal1'::text) = 'aal2'::text$q$, $q$(auth.uid() is not null)$q$);
    if coalesce(using_expr, '') like '%aal2%' or coalesce(check_expr, '') like '%aal2%' then
      raise exception 'Unrecognized assurance check in policy %', item.policyname;
    end if;
    statement := format('alter policy %I on %I.%I', item.policyname, item.schemaname, item.tablename);
    if using_expr is not null then statement := statement || ' using (' || using_expr || ')'; end if;
    if check_expr is not null then statement := statement || ' with check (' || check_expr || ')'; end if;
    execute statement;
  end loop;
end;
$migration$;
