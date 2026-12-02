-- Utilidades compartidas por los archivos *.test.sql (las carga scripts/test-db.sh).
create schema if not exists test_helpers;

-- Simula una petición autenticada. aal: 'aal1' (solo contraseña) o 'aal2' (MFA verificado).
create or replace function test_helpers.login(user_id uuid, aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(user_id::text, ''), true);
  perform set_config('request.jwt.claims',
    case when user_id is null then '' else json_build_object('sub', user_id, 'aal', aal)::text end, true);
  if user_id is null then
    execute 'set local role anon';
  else
    execute 'set local role authenticated';
  end if;
end $$;

create or replace function test_helpers.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create or replace function test_helpers.assert(condition boolean, message text) returns void language plpgsql as $$
begin
  if condition is not true then
    raise exception 'ASSERTION FAILED: %', message;
  end if;
  raise notice 'ok - %', message;
end $$;

create or replace function test_helpers.assert_fails(statement text, message text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    raise notice 'ok - % (%)', message, sqlerrm;
    return;
  end;
  raise exception 'ASSERTION FAILED (no error raised): %', message;
end $$;

grant usage on schema test_helpers to anon, authenticated;
grant execute on all functions in schema test_helpers to anon, authenticated;
