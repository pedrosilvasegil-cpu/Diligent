#!/usr/bin/env bash
# Ejecuta las migraciones y las pruebas de RLS contra un Postgres desechable.
#
#   TEST_DATABASE_URL=postgresql://postgres@localhost:5432/postgres npm run test:db
#
# Crea (y al terminar elimina) la base "diligent_rls_test". Usa stubs que emulan
# auth/storage de Supabase, por lo que NUNCA debe apuntar a un proyecto Supabase.
set -euo pipefail

: "${TEST_DATABASE_URL:?Defina TEST_DATABASE_URL (Postgres desechable, no Supabase)}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB=diligent_rls_test
PSQL=(psql -v ON_ERROR_STOP=1 -q -X)
TARGET="$(echo "$TEST_DATABASE_URL" | sed -E "s#(://[^/]*/)[^?]*#\1${DB}#")"

"${PSQL[@]}" "$TEST_DATABASE_URL" -c "drop database if exists $DB" -c "create database $DB"
cleanup() { "${PSQL[@]}" "$TEST_DATABASE_URL" -c "drop database if exists $DB" >/dev/null; }
trap cleanup EXIT

"${PSQL[@]}" "$TARGET" -f "$ROOT/supabase/tests/supabase_stubs.sql"
for migration in "$ROOT"/supabase/migrations/*.sql; do
  echo "→ $(basename "$migration")"
  "${PSQL[@]}" "$TARGET" -f "$migration"
done
"${PSQL[@]}" "$TARGET" -f "$ROOT/supabase/tests/helpers.sql"
for test in "$ROOT"/supabase/tests/*.test.sql; do
  echo "== $(basename "$test")"
  if ! out=$("${PSQL[@]}" "$TARGET" -f "$test" 2>&1); then
    echo "$out" | grep -E "ok - |FAILED|ERROR" | sed -E 's/^psql:[^ ]+ (NOTICE|ERROR):  /\1: /'
    echo "FALLÓ: $(basename "$test")" >&2
    exit 1
  fi
  echo "$out" | grep -E "ok - |pasaron" | sed -E 's/^psql:[^ ]+ NOTICE:  //'
done
