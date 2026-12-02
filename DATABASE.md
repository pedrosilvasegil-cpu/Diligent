# Base de datos

PostgreSQL gestionado por Supabase. El esquema se define **solo** mediante migraciones versionadas en
`supabase/migrations/`. Los tipos TypeScript viven en `src/types/database.ts`.

## Migraciones

| Archivo                                      | Contenido                                                                                                                  |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `20261202000100_core_identity.sql`           | Utilidades, `profiles` (sincronizado con `auth.users`), `platform_admins`                                                  |
| `20261202000200_organizations_rbac.sql`      | Organizaciones, configuración, catálogo de módulos y permisos, roles, membresías, funciones de autorización, guardas y RLS |
| `20261202000300_audit_log.sql`               | `audit_logs` inmutable, `log_audit_event()`, trigger genérico `audit_row_change()`                                         |
| `20261202000400_third_parties_documents.sql` | `third_parties`, `third_party_users`, `documents`, bucket `documents` y políticas de Storage                               |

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

| Tabla                              | Propósito                                      | Claves                                                                     |
| ---------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------- |
| `profiles`                         | Perfil público del usuario                     | `id` = `auth.users.id`, `email` único (citext)                             |
| `platform_admins`                  | Superadministradores                           | `user_id`                                                                  |
| `organizations`                    | Empresas clientes (inquilinos)                 | `slug` único, `status` active/suspended                                    |
| `organization_settings`            | Preferencias por empresa                       | `organization_id`                                                          |
| `modules` / `organization_modules` | Catálogo de productos y activación por empresa | `(organization_id, module_key)`                                            |
| `permissions`                      | Catálogo de permisos                           | `key` (`recurso.accion`)                                                   |
| `roles`                            | Roles por empresa (sistema + personalizados)   | `(organization_id, key)` único; `(id, organization_id)` para FK compuestas |
| `memberships`                      | Usuario ↔ empresa ↔ rol                        | `(organization_id, user_id)` único; FK compuesta a `roles`                 |
| `third_parties`                    | Terceros sujetos a debida diligencia           | `(organization_id, tax_id)` único                                          |
| `third_party_users`                | Acceso de personas externas a un tercero       | `(third_party_id, user_id)`                                                |
| `documents`                        | Metadatos de archivos en Storage               | `storage_path` único con prefijo `{org}/{tercero\|org}/`                   |
| `audit_logs`                       | Bitácora inmutable                             | `bigint identity`; índice `(organization_id, created_at desc)`             |

### Roles de sistema (creados por `bootstrap_organization`)

| Rol                                          | Permisos                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------- |
| `owner` Propietario                          | Todos                                                                     |
| `admin` Administrador                        | Todos (no puede gestionar el rol Propietario)                             |
| `compliance_officer` Oficial de cumplimiento | organization.read, members.read, audit.read, third_parties._, documents._ |
| `analyst` Analista                           | organization.read, third_parties._, documents._                           |
| `viewer` Consulta                            | organization.read, third_parties.read, documents.read                     |

## Funciones de autorización

| Función                                  | Uso                                            |
| ---------------------------------------- | ---------------------------------------------- |
| `is_platform_admin()`                    | ¿El usuario es superadministrador?             |
| `is_org_member(org_id)`                  | Membresía activa en organización activa        |
| `has_org_permission(org_id, permission)` | Permiso efectivo (superadmin = todos)          |
| `has_org_role(org_id, role_key)`         | Rol concreto (p. ej. owner)                    |
| `my_org_permissions(org_id)`             | Arreglo de permisos para la UI                 |
| `is_third_party_user(tp_id)`             | Acceso del portal externo                      |
| `can_access_document_path(name, write)`  | Políticas de Storage por ruta                  |
| `accept_pending_invitations()`           | Activa membresías `invited` del usuario actual |
| `log_audit_event(...)`                   | Eventos de aplicación en la auditoría          |

Todas son `SECURITY DEFINER` con `search_path = ''` y usan `(select auth.uid())` para que Postgres
evalúe el usuario una sola vez por consulta.

## Guardas (triggers)

- `guard_organization_update`: solo el superadmin cambia `status` o `slug`.
- `guard_system_roles` / `guard_role_insert`: los roles de sistema son inmutables desde la aplicación.
- `validate_role_permissions`: los permisos deben existir en el catálogo.
- `guard_membership_change`: nadie modifica su propia membresía (salvo aceptar la invitación) y solo un propietario gestiona el rol Propietario.
- `prevent_audit_mutation`: la auditoría no se puede modificar ni borrar (excepto el `set null` de la FK al eliminar una organización).

## Storage

Bucket privado `documents` (25 MB, PDF/PNG/JPEG/DOCX/XLSX). Ruta obligatoria:
`{organization_id}/{third_party_id | org}/{uuid}-{nombre}`. Las políticas usan `can_access_document_path`.
La tabla `documents` exige por `check` que la ruta coincida con su organización y tercero.

## Pruebas de la base de datos

`supabase/tests/rls_isolation.test.sql` contiene 43 aserciones: aislamiento entre empresas, permisos
por rol, escalamiento de privilegios, invitaciones, portal de terceros, Storage, suspensión,
inmutabilidad y conservación de la auditoría.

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
