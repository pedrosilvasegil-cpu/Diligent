# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y
[Versionado Semántico](https://semver.org/lang/es/).

## [Sin publicar]

### Seguridad
- Migración `20261202000700_hardening_grants_indexes.sql`: se revoca `EXECUTE` a `anon` en todas las funciones `SECURITY DEFINER` y a `authenticated` en las funciones de trigger (detectado por los advisors de Supabase en un proyecto real).

### Rendimiento
- Índices para 10 claves foráneas sin cobertura.

### Verificado
- Migraciones 0001 a 0007 aplicadas a Supabase real; aislamiento entre empresas y confidencialidad del superadministrador comprobados con dos empresas ficticias.

## [0.3.0] - 2026-12-02

### Agregado

- **Módulo de superadministrador** en `/admin`: panel con total de empresas, activas y suspendidas, usuarios
  registrados, módulos habilitados (con desglose), consumo de almacenamiento y actividad reciente.
- **Administración de empresas**: edición de datos generales, suspensión con motivo obligatorio (fecha y motivo
  quedan guardados) y reactivación, asignación del administrador principal, límites de usuarios y almacenamiento
  (vacío = sin límite) e indicadores operativos por empresa con barras de consumo.
- Migración `20261202000600_superadmin_module.sql`: columnas `max_users`, `max_storage_mb`, `primary_admin_id`,
  `suspended_at`, `suspension_reason`; triggers `enforce_user_limit`, `enforce_storage_limit`,
  `release_primary_admin`; funciones `platform_dashboard()` y `platform_org_metrics()`.
- `DataTable` con filtros por columna; componente `UsageBar`; utilidad `formatBytes`.
- Pruebas: `superadmin.test.sql` (46 aserciones con dos empresas ficticias; 150 SQL en total) y 12 pruebas
  unitarias nuevas (156 en total).

### Cambiado

- **Confidencialidad**: el superadministrador ya no hereda todos los permisos. `has_org_permission` y
  `my_org_permissions` le conceden solo `organization.*` y `members.*`; no ve terceros, documentos, archivos de
  Storage ni la auditoría de negocio. La auditoría global solo muestra eventos de administración.
- Estado, identificador, límites y administrador principal solo los modifica el superadministrador (trigger).
- Las pruebas RLS crean los terceros de prueba sin usar el rol de superadministrador.

## [0.2.0] - 2026-12-02

### Agregado

- **Estados de cuenta** `invited`, `active`, `blocked` e `inactive` (`profiles.status`), aplicados en todas las
  políticas RLS; cambio exclusivo del superadministrador (`set_account_status`) con bloqueo del inicio de sesión
  en Supabase Auth. Pantallas `/admin/usuarios` y `/acceso-denegado`.
- **Autenticación multifactor (TOTP)**: alta, verificación al iniciar sesión (`/mfa/verificar`), desactivación y
  restablecimiento por un superadministrador. Obligatoria para superadministradores y para organizaciones con
  `require_mfa`; la base de datos exige sesión `aal2` a quien tiene MFA.
- **Política de sesión** por inactividad (`SESSION_IDLE_MINUTES`, 30) y duración máxima (`SESSION_MAX_HOURS`, 12)
  con cookie `dd_session` firmada; el middleware cierra y registra las sesiones expiradas.
- **Bloqueo temporal** tras 5 contraseñas o códigos MFA incorrectos en 15 minutos.
- **Eventos de autenticación** inmutables (`auth_events`) con IP y agente, vista personal en `/cuenta/seguridad`
  y global en `/admin/seguridad`.
- **Mi cuenta** (`/cuenta`): perfil, cambio de correo con doble confirmación, cambio de contraseña con la actual,
  cierre de otras sesiones y de todas.
- Reenvío de invitaciones pendientes, plantilla de correo para cambio de correo y ajuste de organización
  «Exigir MFA».
- Pruebas: 61 aserciones SQL nuevas (104 en total) y 99 pruebas unitarias nuevas (144 en total) de política de
  sesión, middleware (expiración, cookie alterada, MFA, acceso sin sesión), rutas y acciones de autenticación.

### Cambiado

- `is_platform_admin()` exige cuenta activa, MFA verificado y sesión `aal2`; `is_org_member`, `has_org_permission`,
  `has_org_role`, `my_org_permissions`, `is_third_party_user` y las políticas de Storage exigen cuenta activa y
  MFA satisfecho.
- Los usuarios solo pueden actualizar `full_name` y `avatar_url` de su perfil (privilegios por columna).
- `accept_pending_invitations()` activa también la cuenta invitada y registra el evento.
- `scripts/test-db.sh` ejecuta todos los `*.test.sql` y falla ante el primer error; los ayudantes de prueba pasan
  a `supabase/tests/helpers.sql`.
- Los mensajes de `RAISE EXCEPTION` propios (`P0001`) se muestran al usuario en español.

### Seguridad

- Se corrigió la comparación de `citext` dentro de funciones con `search_path` vacío (distinguía mayúsculas).
- `isPublicPath` rechaza segmentos `.`/`..` y barras invertidas.

## [0.1.0] - 2026-12-02

### Agregado

- Proyecto Next.js 15 + TypeScript estricto + Tailwind CSS 4 + componentes shadcn/ui.
- Integración con Supabase (Auth SSR, PostgreSQL, Storage) y middleware de sesión.
- Migraciones: identidad, organizaciones y RBAC, auditoría, terceros y documentos.
- Aislamiento multiempresa con RLS, funciones de autorización y claves foráneas compuestas.
- Roles de sistema por organización y catálogo de 10 permisos.
- Auditoría inmutable mediante triggers y eventos de aplicación.
- Entornos: panel de superadministrador (`/admin`), portal empresarial (`/empresa/[slug]`) y portal de terceros (`/portal`).
- Autenticación: inicio de sesión, recuperación y definición de contraseña, invitaciones por correo.
- Superadministrador: alta de organizaciones con propietario, suspensión, activación de módulos, auditoría global.
- Portal empresarial: indicadores, usuarios e invitaciones, cambio de rol y estado, matriz de roles, configuración, auditoría y registro básico de terceros.
- Componentes reutilizables: AppShell responsive, DataTable, FormField, SubmitButton, StatCard, EmptyState, StatusBadge.
- Cabeceras de seguridad (CSP, HSTS, etc.) y endpoint `/api/health`.
- Pruebas: 45 unitarias/componentes (Vitest) y 43 aserciones de RLS sobre PostgreSQL.
- CI en GitHub Actions y documentación: README, AGENTS, ARCHITECTURE, ROADMAP, DATABASE, CHANGELOG, SECURITY.
