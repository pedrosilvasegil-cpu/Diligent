# Base de datos

PostgreSQL gestionado por Supabase. El esquema se define **solo** mediante migraciones versionadas en
`supabase/migrations/`. Los tipos TypeScript viven en `src/types/database.ts`.

## Migraciones

| Archivo                                       | Contenido                                                                                                                                                                                                                        |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261202000100_core_identity.sql`            | Utilidades, `profiles` (sincronizado con `auth.users`), `platform_admins`                                                                                                                                                        |
| `20261202000200_organizations_rbac.sql`       | Organizaciones, configuración, catálogo de módulos y permisos, roles, membresías, funciones de autorización, guardas y RLS                                                                                                       |
| `20261202000300_audit_log.sql`                | `audit_logs` inmutable, `log_audit_event()`, trigger genérico `audit_row_change()`                                                                                                                                               |
| `20261202000400_third_parties_documents.sql`  | `third_parties`, `third_party_users`, `documents`, bucket `documents` y políticas de Storage                                                                                                                                     |
| `20261202000500_auth_security.sql`            | Estado de cuenta, MFA y estado en RLS, `auth_events`, bloqueo por intentos, `set_account_status`, `require_mfa`                                                                                                                  |
| `20261202000600_superadmin_module.sql`        | Límites de usuarios y almacenamiento, administrador principal, suspensión con motivo, confidencialidad del superadministrador y métricas agregadas                                                                               |
| `20261202000700_hardening_grants_indexes.sql` | Revoca `EXECUTE` a `anon` (y a `authenticated` en funciones de trigger) y añade índices a claves foráneas (hallazgos de los advisors)                                                                                            |
| `20261202000900_module_catalog.sql`           | Catálogo de módulos ampliado (icono, ruta, versión, disponibilidad, dependencias, permisos), `platform_settings`, reglas de activación, `module_enabled()` en RLS y Storage, auditoría de activación                             |
| `20261202000800_enterprise_portal_rbac.sql`   | Portal empresarial: catálogo de permisos `módulo.acción`, roles de sistema (`system_role_definitions`), anti-escalada, unidades de negocio, áreas, asociación usuario–unidad, logo y preferencias, flujo de terceros por permiso |

| `20261202001000_third_party_management.sql` | Gestión de terceros: normalizadores, `third_party_types`, ampliación de `third_parties`, `third_party_related_people`, `third_party_evaluations`, `third_party_action_plans`, `documents.doc_type`, duplicados e historial |

| `20261202001200_risk_engine.sql` | Motor de riesgo: permisos `risk.*`, módulo `risk_engine`, metodologías versionadas, resultados con snapshot inmutable, `approve_risk_result`, `questionnaire_answers.not_applicable` |
| `20261202001100_questionnaires.sql` | Constructor de cuestionarios: permisos `questionnaires.*`, cuestionarios, versiones inmutables, secciones, preguntas, opciones, evaluaciones y respuestas, validación de publicación y funciones de clonado/reorden |

Reglas:

- Nombre: `YYYYMMDDHHMMSS_descripcion.sql`. Una migración aplicada en producción **no se edita**: se crea otra.
- Cada tabla nueva: `enable row level security` + políticas + trigger de auditoría si es de negocio.
- Aplicar: `npm run db:push` (Supabase CLI enlazado) o SQL Editor en orden.

## Modelo de datos

```
auth.users 1─1 profiles ─┬─< memberships >─ organizations ─┬─ organization_settings (1─1)
                         │        │                         ├─< organization_modules >─ modules
                         │        └── roles (misma org) ────┤
                         ├─ platform_admins                 ├─< third_parties ─< third_party_users >─ profiles
                         │                                  ├─< documents (opcional third_party_id)
                         └─< audit_logs (actor) >───────────┘
permissions (catálogo global) ← roles.permissions[]
```

### Tablas

| Tabla                              | Propósito                                      | Claves                                                                                                       |
| ---------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `profiles`                         | Perfil público del usuario                     | `id` = `auth.users.id`, `email` único (citext)                                                               |
| `platform_admins`                  | Superadministradores                           | `user_id`                                                                                                    |
| `organizations`                    | Empresas clientes (inquilinos)                 | `id` uuid + `slug` único, `status`, `max_users`, `max_storage_mb`, `primary_admin_id`, `suspended_at/reason` |
| `organization_settings`            | Preferencias por empresa                       | `organization_id`                                                                                            |
| `modules` / `organization_modules` | Catálogo de productos y activación por empresa | `(organization_id, module_key)`                                                                              |
| `permissions`                      | Catálogo de permisos                           | `key` = `módulo.acción`; `assignable=false` para permisos de plataforma                                      |
| `roles`                            | Roles por empresa (sistema + personalizados)   | `(organization_id, key)` único; `(id, organization_id)` para FK compuestas                                   |
| `memberships`                      | Usuario ↔ empresa ↔ rol                        | `(organization_id, user_id)` único; FK compuesta a `roles`                                                   |
| `third_parties`                    | Terceros sujetos a debida diligencia           | `(organization_id, tax_id)` único                                                                            |
| `third_party_users`                | Acceso de personas externas a un tercero       | `(third_party_id, user_id)`                                                                                  |
| `documents`                        | Metadatos de archivos en Storage               | `storage_path` único con prefijo `{org}/{tercero\|org}/`                                                     |
| `business_units`                   | Unidades de negocio de la empresa              | `(id, organization_id)`; nombre y código únicos por empresa                                                  |
| `areas`                            | Áreas y departamentos (jerarquía de un nivel)  | FK compuestas a `business_units` y a sí misma; un departamento cuelga de un área                             |
| `membership_business_units`        | Usuario ↔ unidad de negocio                    | FK compuestas a `memberships` y `business_units` (misma empresa)                                             |
| `audit_logs`                       | Bitácora inmutable                             | `bigint identity`; índice `(organization_id, created_at desc)`                                               |

### Permisos (v0.4.0)

Catálogo `permissions`: clave `módulo.acción` con acciones `view`, `create`, `edit`, `delete`, `evaluate`,
`approve`, `export` y `admin`. Solo existen las combinaciones útiles (matriz en `src/lib/auth/permissions.ts`,
comparada con la migración por una prueba):

| Módulo (`module`) | Acciones                                                               |
| ----------------- | ---------------------------------------------------------------------- |
| `organization`    | view, edit                                                             |
| `org_structure`   | view, create, edit, delete                                             |
| `members`         | view, create (invitar), edit (unidades), admin (rol y estado)          |
| `roles`           | view, create, edit, delete                                             |
| `audit`           | view, export                                                           |
| `third_parties`   | view, create, edit, delete, evaluate, approve, export, admin           |
| `documents`       | view, create, delete, export                                           |
| `platform`        | `admin`, con `assignable = false`: ningún rol de empresa puede tenerlo |

### Roles de sistema (`system_role_definitions()`, usada por `bootstrap_organization`)

| Rol                                          | Alcance                                                                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `owner` Propietario                          | Todos los permisos asignables                                                                                                         |
| `admin` Administrador empresarial            | Todos los permisos asignables (no gestiona el rol Propietario)                                                                        |
| `compliance_officer` Oficial de cumplimiento | Terceros: ver, crear, editar, evaluar, aprobar, exportar, administrar; documentos; auditoría (ver y exportar); usuarios y roles (ver) |
| `analyst` Analista de cumplimiento           | Terceros: ver, crear, editar, evaluar, exportar; documentos: ver, crear, exportar                                                     |
| `approver` Aprobador                         | Terceros: ver y aprobar; documentos: ver                                                                                              |
| `requester` Solicitante                      | Terceros: ver y crear; documentos: ver y crear                                                                                        |
| `viewer` Auditor / consulta                  | Solo lectura y exportación, incluida la auditoría                                                                                     |

Todos ven `organization.view` y `org_structure.view`. Los roles personalizados se crean desde la interfaz.

## Funciones de autorización

| Función                                           | Uso                                                                                                                                                             |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `is_platform_admin()`                             | Superadministrador efectivo: cuenta activa + MFA verificado + sesión `aal2`                                                                                     |
| `is_platform_admin_account()`                     | Figura en `platform_admins` y está activa (sin exigir MFA; la app la usa para pedir su activación)                                                              |
| `account_is_active()`                             | `profiles.status = 'active'`                                                                                                                                    |
| `has_verified_mfa()` / `mfa_ok()`                 | Tiene un factor verificado / MFA satisfecho (sin factor, o sesión `aal2`)                                                                                       |
| `access_ok()`                                     | `account_is_active() ∧ mfa_ok()`: condición base de todo acceso a datos                                                                                         |
| `org_mfa_ok(org_id)`                              | Si la organización exige MFA, el usuario debe tenerlo                                                                                                           |
| `account_security_state()`                        | JSON con estado, MFA, `aal`, rol de plataforma y `mfa_required` (para la aplicación)                                                                            |
| `set_account_status(user, status, reason)`        | Cambia el estado de una cuenta (solo superadministrador; no la propia)                                                                                          |
| `log_auth_event(...)`                             | Evento del propio usuario (tipos permitidos acotados)                                                                                                           |
| `log_auth_event_system(...)`                      | Evento de sistema; **solo `service_role`**                                                                                                                      |
| `login_lock_status(email, ...)`                   | `{locked, retry_after_seconds}`; **solo `service_role`**                                                                                                        |
| `is_org_member(org_id)`                           | Membresía activa en organización activa, con `access_ok()` y `org_mfa_ok()`                                                                                     |
| `has_org_permission(org_id, permission)`          | Permiso efectivo. El superadministrador solo ejerce `platform_admin_permissions()` (organization._, members._), nunca terceros, documentos ni auditoría interna |
| `has_org_role(org_id, role_key)`                  | Rol concreto (p. ej. owner)                                                                                                                                     |
| `my_org_permissions(org_id)`                      | Arreglo de permisos para la UI                                                                                                                                  |
| `is_third_party_user(tp_id)`                      | Acceso del portal externo                                                                                                                                       |
| `can_access_document_path(name, write)`           | Políticas de Storage por ruta                                                                                                                                   |
| `accept_pending_invitations()`                    | Activa membresías `invited` del usuario actual                                                                                                                  |
| `platform_dashboard()` / `platform_org_metrics()` | Métricas agregadas (solo conteos) para el panel; **solo superadministrador con MFA**                                                                            |
| `platform_visible_entity(entity)`                 | Entidades de auditoría visibles al superadministrador (administración, no negocio)                                                                              |
| `log_audit_event(...)`                            | Eventos de aplicación en la auditoría                                                                                                                           |

Todas son `SECURITY DEFINER` con `search_path = ''` y usan `(select auth.uid())` para que Postgres
evalúe el usuario una sola vez por consulta.

## Guardas (triggers)

- `guard_organization_update`: solo el superadmin cambia `status`, `slug`, límites (`max_users`, `max_storage_mb`) y
  `primary_admin_id`; este debe ser miembro con rol `owner`/`admin`. Al suspender registra `suspended_at`; al reactivar limpia fecha y motivo.
- `release_primary_admin`: si el administrador principal se desactiva, se elimina o deja de ser owner/admin, se libera el cargo.
- `enforce_user_limit` (memberships) y `enforce_storage_limit` (documents): bloquean altas por encima del límite (`P0001`);
  deshabilitar un usuario libera cupo y reactivarlo lo vuelve a contar.
- `guard_system_roles` / `guard_role_insert`: los roles de sistema son inmutables desde la aplicación; un rol
  personalizado solo lo edita o elimina quien posee todos sus permisos.
- `validate_role_permissions`: los permisos existen, son asignables (nunca de plataforma) y quien los otorga los posee.
- `guard_membership_change`: nadie modifica su propia membresía (salvo aceptar la invitación); solo un propietario
  gestiona el rol Propietario; cambiar rol o estado exige `members.admin`; no se asigna un rol con permisos que
  quien lo asigna no tiene; no se cambia el usuario ni la empresa de una membresía.
- `guard_third_party_workflow`: un tercero nace en borrador y sin riesgo; asignar riesgo exige `evaluate`; aprobar,
  rechazar o reabrir exige `approve`; editar datos exige `edit`.
- `validate_area_hierarchy` / `guard_area_kind_change`: un área no tiene padre y un departamento solo cuelga de un área.
- `validate_org_timezone`: la zona horaria debe existir en `pg_timezone_names`.
- `prevent_audit_mutation`: la auditoría no se puede modificar ni borrar (excepto el `set null` de la FK al eliminar una organización).
- `prevent_auth_event_mutation`: los eventos de autenticación son inmutables (excepto el `set null` al eliminar un perfil).
- Privilegios por columna: los usuarios solo actualizan `profiles.full_name` y `profiles.avatar_url`.

## Módulos (migración 0009)

Detalle y guía en [MODULES.md](MODULES.md). Resumen técnico:

- `modules`: catálogo (`availability` enum `module_availability`, `dependencies text[]`, `permissions text[]`);
  `validate_module_definition` exige que dependencias y permisos existan.
- `organization_modules`: activación por empresa (solo el superadministrador escribe). `guard_org_module_change`
  aplica disponibilidad, dependencias y núcleo; `audit_module_activation` registra `modules.activated/deactivated`.
- `platform_settings`: ajustes globales sin acceso desde la API (RLS sin políticas). `allow_in_development_modules`
  debe ser `false` en producción.
- Funciones: `module_is_usable(key)`, `module_enabled(org, key)`, `org_enabled_modules(org)`,
  `modules_allow_in_development()`.
- RLS de `third_parties`, `third_party_users`, `documents` y Storage `documents` exigen `module_enabled(org, 'third_party_dd')`.

## Autenticación y seguridad (migración 0005)

- **`profiles.status`** (`account_status`): `invited` (creado por invitación, `auth.users.invited_at`), `active`,
  `blocked`, `inactive`. `status_changed_at/by` registran el último cambio. Los cambios de perfil se auditan (`audit_profiles`).
- **`organization_settings.require_mfa`**: exige MFA a todos los usuarios de la organización.
- **`auth_events`**: `user_id`, `email`, `event_type`, `success`, `ip`, `user_agent`, `metadata`. Tipos: `sign_in`,
  `sign_in_failed`, `sign_out`, `session_expired`, `sessions_revoked`, `lockout`, `password_reset_requested`,
  `password_changed`, `email_change_requested`, `invitation_sent`, `invitation_accepted`, `mfa_enrolled`,
  `mfa_unenrolled`, `mfa_verified`, `mfa_failed`, `mfa_reset`, `account_status_changed`. Lectura: el propio usuario o
  el superadministrador; sin escritura directa.
- **Bloqueo por intentos**: `login_lock_status` cuenta los `sign_in_failed` (o `mfa_failed`) de los últimos 15 minutos
  posteriores al último éxito; 5 o más bloquean. Los fallos antiguos dejan de contar sin tareas programadas.
- Las funciones de acceso consultan `auth.mfa_factors` y el claim `aal` del JWT (`auth.jwt()`).

## Storage

Bucket privado `org-logos` (2 MB, PNG/JPEG/WebP): ruta `{organization_id}/logo-….ext`; lo lee quien pertenece a la
empresa y lo escribe `organization.edit`. `organizations.logo_path` debe empezar por el `id` de su propia empresa.

Bucket privado `documents` (25 MB, PDF/PNG/JPEG/DOCX/XLSX). Ruta obligatoria:
`{organization_id}/{third_party_id | org}/{uuid}-{nombre}`. Las políticas usan `can_access_document_path`.
La tabla `documents` exige por `check` que la ruta coincida con su organización y tercero.

## Gestión de terceros (migración 0010)

- `third_parties` gana: `person_type`, `type_id` (FK compuesta a `third_party_types`), `tax_id_type`, `trade_name`,
  `economic_activity`, `address`, `city`, contacto, `business_unit_id`, `requesting_area_id`, `owner_membership_id`,
  `last_due_diligence_at`, `due_diligence_valid_until` y columnas generadas `tax_id_normalized` / `name_normalized`.
  Índice único `(organization_id, país, documento normalizado)`; `category` queda en desuso.
- `third_party_types`: tipos por empresa (`is_system` no se elimina ni renombra; se activa/desactiva).
- `third_party_related_people`: `role` = representante legal | accionista | beneficiario final; porcentaje obligatorio
  salvo representantes; suma de accionistas ≤ 100 (`validate_shareholding`).
- `third_party_evaluations`: solo INSERT; un trigger actualiza riesgo y vigencia del tercero.
- `third_party_action_plans`: estado `open | in_progress | completed | cancelled`, fecha de cierre automática.
- `find_third_party_duplicates(org, nombre, documento, país, excluir)` (INVOKER, sujeto a RLS) y
  `third_party_history(tercero)` (DEFINER, exige módulo activo y `third_parties.view`).
- Todas con RLS `module_enabled` + permiso, y auditoría por trigger.

## Cuestionarios (migración 0011)

- `questionnaires` (cabecera por empresa, nombre único) y `questionnaire_third_party_types` (aplicabilidad; sin filas = todos).
- `questionnaire_versions`: `draft | published | archived`, una sola versión en borrador y una publicada por cuestionario
  (índices parciales). `guard_questionnaire_version` valida transiciones (borrador → publicado → archivado), exige
  `questionnaires.approve`, ejecuta `questionnaire_version_problems` y archiva la publicada anterior.
- `questionnaire_sections`, `questionnaire_questions` (12 tipos, validación JSON, ponderación, categoría, condición
  con clave compuesta `(pregunta, versión)`) y `questionnaire_options` (puntaje 0-100, alerta crítica, documento).
  `guard_questionnaire_content` bloquea toda escritura si la versión no es borrador.
- `questionnaire_assessments` y `questionnaire_answers`: la versión queda fijada con FK compuestas; solo se evalúa con
  versiones publicadas; una evaluación enviada no cambia.
- Funciones: `replace_question_options`, `reorder_questionnaire_items`, `clone_questionnaire_version` (INVOKER).

## Motor de riesgo (migración 0012)

- `risk_methodology_versions`: una metodología por versión (`config` JSON: niveles, pesos, políticas, factores,
  reglas). Un borrador y una publicada por empresa (índices únicos parciales). `guard_risk_version`: publicar y
  archivar exigen `risk.admin`, la versión publicada es inmutable y publicar archiva la anterior; `risk_config_problems`
  valida niveles y equivalencias.
- `risk_results`: uno por evaluación (`assessment_id` único). Guarda `config_snapshot` (copia exacta de la metodología
  publicada), `inputs`, `detail`, `auto_score`, `auto_level` y la aprobación (`approved_level`, `adjusted`,
  `adjustment_justification`, `approved_by/at`). `guard_risk_result`: exige metodología publicada, snapshot idéntico,
  nivel coherente con el puntaje (puede ser mayor por reglas, nunca menor), evaluación y tercero consistentes; sin
  UPDATE/DELETE directos.
- `approve_risk_result(resultado, nivel, justificación)` (SECURITY DEFINER): exige `risk.approve`; si el nivel difiere
  del automático exige justificación de 20+ caracteres; registra una evaluación en `third_party_evaluations`.
- Funciones: `risk_level_for_score`, `risk_level_index`, `risk_config_problems`.

## Pruebas de la base de datos

Hay 394 aserciones en `supabase/tests/`:

- `risk_engine.test.sql` (40): validación y publicación de metodologías, inmutabilidad, integridad del resultado (snapshot
  manipulado, nivel incoherente, tercero ajeno), aprobación y ajuste con justificación, nueva versión sin alterar
  resultados previos, aislamiento entre dos empresas, módulo desactivado y auditoría.
- `questionnaires.test.sql` (50): permisos por rol, validación al publicar, inmutabilidad, nueva versión, evaluaciones
  ligadas a su versión, archivado, aislamiento entre dos empresas, módulo desactivado y auditoría.

- `third_parties.test.sql` (31): dos empresas ficticias; tipos, duplicados por empresa, personas vinculadas
  (≤ 100 %), evaluaciones inmutables, planes, historial, rol de consulta y módulo desactivado.

- `modules.test.sql` (44): catálogo, activación por empresa, dependencias, disponibilidad global, entorno de
  desarrollo, datos históricos intactos al desactivar, aislamiento y auditoría de activación.

- `enterprise_portal.test.sql` (79): roles de sistema, anti-escalada de permisos y roles, estructura organizacional,
  aislamiento entre dos empresas (lecturas, escrituras, FK cruzadas e IDs de otra empresa), Storage de logos,
  permisos por rol, flujo de terceros, usuario en varias empresas, cuentas desactivadas y auditoría.

- `rls_isolation.test.sql` (43): aislamiento entre empresas, permisos por rol, escalamiento de privilegios,
  invitaciones, portal de terceros, Storage, suspensión, inmutabilidad y conservación de la auditoría.
- `auth_security.test.sql` (61): estados de cuenta (bloqueado, inactivo, invitado), MFA obligatorio para
  superadministradores y organizaciones, sesiones `aal1` sin acceso, edición de perfil restringida, eventos de
  autenticación (aislamiento, inmutabilidad, falsificación, funciones solo de servicio) y bloqueo por intentos
  (umbral, ventana de 15 min, reinicio, MFA, insensibilidad a mayúsculas).
- `superadmin.test.sql` (46): dos empresas ficticias independientes; confidencialidad (el superadministrador no ve
  terceros, documentos ni Storage), métricas por empresa, límites de usuarios y almacenamiento, administrador
  principal, suspensión y reactivación sin pérdida de registros y auditoría de las operaciones.
- `helpers.sql` no es una prueba: define `test_helpers.login(usuario, aal)`, `assert` y `assert_fails`.

```bash
# Postgres desechable (local, Docker o CI). NO apunte a Supabase: se cargan stubs de auth/storage.
docker run -d --name pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:15
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres npm run test:db
```

Con Supabase CLI local (`supabase start`), las migraciones se aplican con `supabase db reset` y las
pruebas pueden ejecutarse con `psql` sin el archivo de stubs.

## Tipos

```bash
npx supabase link --project-ref <ref>
npm run db:types
```

Revise el diff: los tipos escritos a mano siguen el formato generado y deben coincidir.

## Verificación contra Supabase real (2026-12-02)

Las migraciones 0001 a 0007 se aplicaron a un proyecto Supabase real de pruebas y se verificaron con dos
empresas ficticias (script en `supabase/tests/supabase_real_check.sql`, que termina en excepción para no dejar datos):

- Un usuario de la empresa A no ve ni modifica terceros, documentos, roles, membresías ni auditoría de B, ni crea organizaciones, ni cambia sus propios límites.
- El superadministrador (aal2) ve organizaciones, métricas agregadas y auditoría de administración, pero **0** terceros, documentos ni auditoría de terceros/documentos. Sin aal2 no ve nada.
- Una organización suspendida pierde el acceso a sus datos. `anon` no puede ejecutar funciones por RPC.
- Advisors de seguridad: las 27 advertencias de funciones `SECURITY DEFINER` ejecutables por `anon` se corrigieron en la migración 0007. Persisten por diseño las de `authenticated` en funciones que RLS y la app necesitan (cada una valida `auth.uid()` internamente).
