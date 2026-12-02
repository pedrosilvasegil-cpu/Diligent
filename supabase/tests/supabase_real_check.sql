-- Verificación de RLS contra un proyecto Supabase real (SQL Editor o MCP execute_sql).
-- Crea dos empresas ficticias, ejecuta las comprobaciones como `authenticated`/`anon`
-- y termina con una excepción que muestra los resultados y revierte todo.
-- Ver el resultado esperado en DATABASE.md ("Verificación contra Supabase real").

do $$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); us uuid := gen_random_uuid();
  oa uuid; ob uuid; tpa uuid; tpb uuid;
  res text := ''; n int; r jsonb;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (ua,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','a@test.invalid','{}',now(),now()),
         (ub,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','b@test.invalid','{}',now(),now()),
         (us,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','s@test.invalid','{}',now(),now());
  insert into public.platform_admins(user_id) values (us);
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
  values (gen_random_uuid(), us, 'test', 'totp', 'verified', now(), now(), 'x');
  insert into public.organizations (name, slug) values ('Empresa A','empresa-a-test') returning id into oa;
  insert into public.organizations (name, slug) values ('Empresa B','empresa-b-test') returning id into ob;
  insert into public.memberships (organization_id,user_id,role_id)
    select oa, ua, id from public.roles where organization_id=oa and key='owner';
  insert into public.memberships (organization_id,user_id,role_id)
    select ob, ub, id from public.roles where organization_id=ob and key='owner';
  insert into public.third_parties (organization_id,name,tax_id) values (oa,'Tercero A','A-1') returning id into tpa;
  insert into public.third_parties (organization_id,name,tax_id) values (ob,'Tercero B','B-1') returning id into tpb;
  insert into public.documents (organization_id,third_party_id,storage_path,file_name,mime_type,size_bytes)
    values (ob,tpb,ob||'/'||tpb||'/x.pdf','x.pdf','application/pdf',100);

  -- Usuario de la empresa A
  perform set_config('request.jwt.claims', json_build_object('sub',ua,'role','authenticated','aal','aal1')::text, true);
  set local role authenticated;
  select count(*) into n from public.third_parties; res := res || format('A ve terceros: %s (esperado 1)%s', n, E'\n');
  select count(*) into n from public.third_parties where id=tpb; res := res || format('A ve tercero de B: %s (esperado 0)%s', n, E'\n');
  select count(*) into n from public.documents; res := res || format('A ve documentos: %s (esperado 0)%s', n, E'\n');
  select count(*) into n from public.organizations; res := res || format('A ve organizaciones: %s (esperado 1)%s', n, E'\n');
  select count(*) into n from public.roles where organization_id=ob; res := res || format('A ve roles de B: %s (esperado 0)%s', n, E'\n');
  select count(*) into n from public.memberships where organization_id=ob; res := res || format('A ve membresias de B: %s (esperado 0)%s', n, E'\n');
  begin
    insert into public.third_parties (organization_id,name) values (ob,'Intruso');
    res := res || 'A inserta tercero en B: PERMITIDO (FALLA)'||E'\n';
  exception when others then res := res || 'A inserta tercero en B: bloqueado'||E'\n'; end;
  update public.organizations set name='Hack' where id=ob; get diagnostics n = row_count;
  res := res || format('A actualiza org B: %s filas (esperado 0)%s', n, E'\n');
  update public.third_parties set name='Hack' where id=tpb; get diagnostics n = row_count;
  res := res || format('A actualiza tercero B: %s filas (esperado 0)%s', n, E'\n');
  begin
    insert into public.organizations (name,slug) values ('Nueva','nueva-test');
    res := res || 'A crea organizacion: PERMITIDO (FALLA)'||E'\n';
  exception when others then res := res || 'A crea organizacion: bloqueado'||E'\n'; end;
  begin
    update public.organizations set max_users=999 where id=oa;
    res := res || 'A cambia limites propios: PERMITIDO (FALLA)'||E'\n';
  exception when others then res := res || 'A cambia limites propios: bloqueado'||E'\n'; end;
  select count(*) into n from public.audit_logs where organization_id=ob; res := res || format('A ve auditoria de B: %s (esperado 0)%s', n, E'\n');
  reset role;

  -- Superadministrador con MFA verificado (aal2)
  perform set_config('request.jwt.claims', json_build_object('sub',us,'role','authenticated','aal','aal2')::text, true);
  set local role authenticated;
  select count(*) into n from public.organizations; res := res || format('SA ve organizaciones: %s (esperado >=2)%s', n, E'\n');
  select count(*) into n from public.third_parties; res := res || format('SA ve terceros: %s (esperado 0)%s', n, E'\n');
  select count(*) into n from public.documents; res := res || format('SA ve documentos: %s (esperado 0)%s', n, E'\n');
  select count(*) into n from public.audit_logs where entity_type in ('third_parties','documents'); res := res || format('SA ve auditoria de terceros/documentos: %s (esperado 0)%s', n, E'\n');
  select public.platform_dashboard() into r; res := res || 'SA dashboard: '||r::text||E'\n';
  update public.organizations set max_users=5, status='suspended', suspension_reason='prueba' where id=ob; get diagnostics n = row_count;
  res := res || format('SA suspende org B: %s fila%s', n, E'\n');
  reset role;

  -- Superadministrador sin aal2
  perform set_config('request.jwt.claims', json_build_object('sub',us,'role','authenticated','aal','aal1')::text, true);
  set local role authenticated;
  select count(*) into n from public.organizations; res := res || format('SA aal1 ve organizaciones: %s (esperado 0)%s', n, E'\n');
  reset role;

  -- Usuario de la empresa B (suspendida)
  perform set_config('request.jwt.claims', json_build_object('sub',ub,'role','authenticated','aal','aal1')::text, true);
  set local role authenticated;
  select count(*) into n from public.third_parties; res := res || format('B (org suspendida) ve terceros: %s (esperado 0)%s', n, E'\n');
  reset role;

  -- Anónimo
  set local role anon;
  begin
    perform public.is_platform_admin(); res := res || 'anon ejecuta is_platform_admin: PERMITIDO (FALLA)'||E'\n';
  exception when others then res := res || 'anon ejecuta is_platform_admin: bloqueado'||E'\n'; end;
  reset role;

  raise exception E'RESULTADOS\n%', res;
end $$;
