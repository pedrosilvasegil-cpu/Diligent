# Arquitectura

## Visión general

Diligent es un **monolito modular**: una sola aplicación Next.js desplegada en Vercel, organizada en
módulos de negocio con fronteras explícitas, sobre una única base PostgreSQL (Supabase) compartida
por todas las empresas clientes y aislada por `organization_id` + Row Level Security.

```
 Navegador ──HTTPS──▶ Vercel (Next.js)
                        │  middleware.ts ─ refresca sesión, protege rutas
                        │  app/ ─ Server Components (lectura) / Server Actions (escritura)
                        │  modules/* ─ schemas → queries / service → actions
                        ▼
                  Supabase
                   ├─ Auth (sesiones JWT en cookies httpOnly vía @supabase/ssr)
                   ├─ PostgREST → PostgreSQL con RLS (aislamiento por organización)
                   └─ Storage (bucket privado "documents", políticas por ruta)
```

### Por qué monolito modular

- Un equipo pequeño entrega más rápido con un solo despliegue, un solo repositorio y transacciones locales.
- Los módulos tienen fronteras claras (carpetas, permisos, tablas, entradas de `modules`), lo que
  permite extraer servicios más adelante si la escala lo exige.
- Supabase concentra Auth, datos y archivos: menos piezas que operar.

## Capas

| Capa           | Ubicación                                                               | Responsabilidad                                          | Reglas                                            |
| -------------- | ----------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------- |
| Presentación   | `src/app`, `src/components`, `src/modules/*/components`                 | Rutas, layouts, UI                                       | Sin acceso directo a datos en componentes cliente |
| Aplicación     | `src/modules/*/actions.ts`                                              | Casos de uso: validar → autorizar → ejecutar → revalidar | Siempre vía `runAction()`                         |
| Dominio        | `src/modules/*/schemas.ts`, `service.ts`, `src/lib/auth/permissions.ts` | Reglas y validaciones puras                              | Sin dependencias de Next.js en `schemas.ts`       |
| Acceso a datos | `src/modules/*/queries.ts`, `src/lib/supabase/*`                        | Consultas tipadas con el cliente del usuario             | `server-only`; RLS siempre activo                 |
| Base de datos  | `supabase/migrations`                                                   | Esquema, RLS, triggers, funciones de autorización        | Fuente de verdad de la seguridad                  |

## Multiempresa (tenancy)

- **Modelo**: base compartida, esquema compartido, discriminador `organization_id` en cada tabla de negocio.
- **Aislamiento**: RLS con funciones `SECURITY DEFINER` (`is_org_member`, `has_org_permission`,
  `is_third_party_user`, `is_platform_admin`) que evitan recursión y centralizan la lógica.
- **Integridad entre empresas**: claves foráneas compuestas `(id, organization_id)` impiden, por
  ejemplo, asignar un rol de la empresa A a una membresía de la empresa B.
- **Servidor**: `getOrgContext(slug)` resuelve la organización (404 si no es accesible) y los permisos
  efectivos (`my_org_permissions`). Las acciones llaman `assertPermission()` antes de escribir.
- **Suspensión**: una organización `suspended` deja de ser visible para sus miembros (RLS).
- **Configuración y módulos por empresa**: `organization_settings` y `organization_modules`.

## Autenticación y autorización

- Supabase Auth con correo y contraseña; **registro público deshabilitado** (solo invitación).
- `@supabase/ssr` guarda la sesión en cookies; `middleware.ts` la refresca y redirige a `/login`
  cuando falta sesión en rutas privadas.
- **RBAC por organización**: tabla `roles` (5 roles de sistema creados al dar de alta la empresa,
  más roles personalizados) con un arreglo de `permissions` validado contra el catálogo.
- **Superadministrador**: tabla `platform_admins`, gestionada solo por SQL/service role.
- **Usuarios externos**: `third_party_users` vincula personas a un tercero concreto; ven solo ese tercero y sus documentos.

### Módulo de autenticación y seguridad

Ubicación: `src/modules/auth` (acciones, esquemas, consultas, componentes) y `src/lib/auth` (políticas puras).

```
 Petición ─▶ middleware ─▶ decideRoute() ─▶ next | redirect (+ signOut)
              │ getUser()  (Supabase valida el JWT)
              │ verifySessionToken()   cookie dd_session: inactividad / duración máxima / firma / usuario
              │ user.factors + aal     ¿MFA activado y sesión aún aal1? → /mfa/verificar
              ▼
        Layouts y acciones ─▶ requireAccess() / getOrgContext() ─▶ account_security_state() (cuenta + MFA)
              ▼
        PostgreSQL (RLS) ─▶ access_ok() = account_is_active() ∧ mfa_ok()   (+ org_mfa_ok(org))
```

| Pieza              | Archivo                                                    | Función                                                                         |
| ------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Política de sesión | `lib/auth/session-policy.ts`                               | Cookie firmada (HMAC, Web Crypto, apta para Edge) con inicio y última actividad |
| Decisión de rutas  | `lib/auth/route-policy.ts`                                 | Función pura: públicas, sin sesión, sesión caducada, MFA pendiente              |
| Middleware         | `lib/supabase/middleware.ts`                               | Aplica la decisión; renueva actividad; registra `session_expired`               |
| Acceso             | `lib/auth/access.ts`                                       | `requireAccess()`: cuenta activa y MFA obligatorio cumplido                     |
| Eventos            | `lib/auth/events.ts`                                       | `recordAuthEvent`, `recordSystemAuthEvent`, `getLockStatus`                     |
| Acciones           | `modules/auth/{actions,security-actions,admin-actions}.ts` | Inicio/cierre de sesión, MFA, perfil, contraseña, estado de cuentas             |

Flujos:

- **Inicio de sesión**: bloqueo por intentos → `signInWithPassword` → estado de la cuenta → aceptar invitaciones
  pendientes → evento `sign_in` → iniciar cookie de sesión → `/mfa/verificar` si tiene MFA, o
  `/cuenta/seguridad?mfa=obligatorio` si debe activarlo.
- **Invitación**: el administrador autorizado invita (`inviteUserByEmail`; cuenta `invited`) → el enlace llega a
  `/auth/confirm` (verifica el correo) → `/actualizar-clave` → `accept_pending_invitations()` activa cuenta y membresía.
- **Recuperación y cambio de correo**: enlaces por correo verificados en `/auth/confirm`; un cambio de correo exige
  confirmar en ambas direcciones.
- **MFA**: alta en `/cuenta/seguridad` (QR + código); la sesión pasa a `aal2`. Con MFA activo todo acceso requiere
  `aal2` (middleware, servidor y RLS).
- **Bloqueo / baja**: el superadministrador cambia el estado en `/admin/usuarios`; RLS corta el acceso al instante.

Estados de cuenta: `invited → active ⇄ blocked / inactive`. El superadministrador no puede cambiar su propio estado.
Además cada membresía conserva su estado por organización (`invited`, `active`, `disabled`) gestionado por los
administradores de la empresa.

### Motor de evaluación de riesgos (v0.8.0)

`src/modules/risk`: `config.ts` (tipos de la metodología, validación —incluye reglas contradictorias— y formato
de texto del editor), `engine.ts` (`computeRisk`: función pura y determinista), `schemas.ts`, `queries.ts`,
`actions.ts` y componentes. El cálculo se ejecuta **en el servidor** (Server Action) con la metodología publicada de
la empresa y el resultado se guarda con la metodología, los insumos y el detalle. La base de datos valida la
integridad (snapshot, coherencia de nivel, inmutabilidad, aprobación con permiso). La página del resultado recalcula
con lo guardado y avisa si no coincide. Rutas bajo `/empresa/[slug]/riesgo`.

### Constructor de cuestionarios (v0.7.0)

`src/modules/questionnaires`: `engine.ts` (motor puro: condiciones, validación, documentación, alertas, puntaje;
lo usan por igual el servidor y la vista previa), `schemas.ts` (Zod y formato de opciones), `mapping.ts` (filas →
definición), `queries.ts`, `actions.ts` (`guard`: módulo + permiso; `requireDraft` solo permite editar borradores
de la empresa) y componentes (constructor, formulario de pregunta, vista previa). Rutas bajo
`/empresa/[slug]/cuestionarios`: listado, `nuevo` y `[id]` (pestañas Constructor, Vista previa y Versiones, con `?v=`).
Las operaciones atómicas (`replace_question_options`, `reorder_questionnaire_items`, `clone_questionnaire_version`)
son funciones SECURITY INVOKER: rigen RLS y las guardas.

### Gestión de terceros (v0.6.0)

`src/modules/third-parties`: `schemas.ts` (Zod, filtros de URL), `normalize.ts` (equivale a `normalize_tax_id` /
`normalize_name` de la base), `excel.ts` (plantilla, lectura, validación pura y exportación con `exceljs`),
`queries.ts` (siempre acotadas por la empresa), `actions.ts` (`guard`: módulo + permiso + pertenencia del tercero) y
componentes. Rutas bajo `/empresa/[slug]/terceros`: listado, `nuevo`, `importar`, `tipos`, ficha `[id]?tab=`,
`exportar`, `plantilla` y `[id]/documentos/[docId]`. La ficha usa pestañas por parámetro de URL (renderizado en
servidor, sin estado en el cliente).

### Administración de módulos (v0.5.0)

Catálogo en `public.modules` + registro en `src/modules/registry.ts`; activación por empresa en
`organization_modules` con reglas en la base de datos; menú generado desde el registro y filtrado por módulos
efectivos (`org_enabled_modules`) y permisos; `requireModule`/`assertModule` en el servidor y `module_enabled()`
en RLS. Guía completa en [MODULES.md](MODULES.md).

### Portal empresarial (v0.4.0)

- **Permisos**: `src/lib/auth/permissions.ts` define la matriz módulo × acción (`PERMISSION_MATRIX`) y
  `PermissionSet`. La base de datos es la fuente de verdad (`permissions`, `system_role_definitions()`).
- **Contexto**: `getOrgContext(slug)` devuelve empresa, permisos, módulos activos y la clave de rol del usuario.
  El layout `/empresa/[slug]` arma el menú (permisos + módulos), el logo y el selector de empresa
  (`OrganizationSwitcher`, que solo navega: la pertenencia se reverifica en cada petición).
- **Módulos nuevos**: `structure` (unidades, áreas), `roles` (editor de matriz y acciones) y ampliaciones de
  `members` (unidades, ficha con actividad, roles asignables `assignableRoles`) y `organizations` (logo, preferencias).
- **Rutas API**: `…/auditoria/exportar` y `…/terceros/exportar` (CSV) verifican el permiso en el servidor.

### Módulo de superadministrador

Ubicación: `src/app/admin` (rutas), `src/modules/organizations` (acciones, consultas, componentes). El layout exige
`requirePlatformAdmin()` (cuenta activa + MFA + `aal2`) y cada acción repite `assertPlatformAdmin()`; la base de datos
vuelve a verificar con RLS y triggers.

- **Panel** (`/admin`): `platform_dashboard()` entrega solo conteos (empresas activas/suspendidas, usuarios, módulos,
  almacenamiento); la actividad reciente sale de `audit_logs` filtrada por `platform_visible_entity()`.
- **Empresas** (`/admin/organizaciones`): tabla con búsqueda, filtros (estado, país), orden y paginación; detalle con
  datos generales, límites, administrador principal, suspensión, módulos, usuarios e indicadores operativos
  (`platform_org_metrics()`).
- **Confidencialidad**: el rol de plataforma tiene un conjunto reducido de permisos (`platform_admin_permissions()`).
- **Límites**: `max_users` y `max_storage_mb` se aplican con triggers; la interfaz solo los muestra.

## Flujo de una escritura

1. El formulario (`useActionState`) envía `FormData` a una Server Action.
2. `runAction()` valida con Zod → devuelve errores por campo si falla.
3. La acción obtiene el contexto (`getOrgContext`) y verifica el permiso.
4. Se escribe con el cliente del usuario: **RLS** vuelve a verificar la autorización.
5. Triggers de base de datos registran la **auditoría** y `updated_at`.
6. `revalidatePath()` refresca la vista; el resultado tipado vuelve a la UI (toast / alerta).

## Módulos

| Clave (`modules.key`) | Carpeta                                                           | Estado                                     |
| --------------------- | ----------------------------------------------------------------- | ------------------------------------------ |
| `core`                | `organizations`, `members`, `roles`, `structure`, `audit`, `auth` | Base disponible                            |
| `third_party_dd`      | `third-parties`                                                   | Registro básico; flujo completo en roadmap |

Plantilla de un módulo: `schemas.ts` (Zod, sin servidor) · `queries.ts` (lecturas `server-only`) ·
`service.ts` (reglas compartidas) · `actions.ts` (`"use server"`) · `components/` (UI).
El registro está en `src/modules/registry.ts`; la navegación del portal se genera de él (`src/config/navigation.ts`).

## Manejo de errores y observabilidad

- `AppError` y subclases para errores de dominio; `toUserMessage()` traduce errores de Postgres
  (23505, 42501…) a mensajes en español sin filtrar detalles internos.
- `logger` emite JSON por línea (visible en Vercel Logs); preparado para conectar Sentry/Axiom.
- `app/error.tsx` y `app/not-found.tsx` cubren fallos de renderizado y recursos inaccesibles.
- `/api/health` para monitoreo de disponibilidad.

## Interfaz

- Tailwind 4 con tokens en `globals.css`: azul marino (`navy-900`) para navegación y marca, azul medio
  (`primary`) para acciones, blanco para superficies y gris claro para fondos.
- shadcn/ui (Radix) como primitivas accesibles; `components.json` permite `npx shadcn add <componente>`.
- `AppShell` compartido por los tres entornos: menú lateral fijo en escritorio y deslizable en móvil.
- `DataTable` (TanStack Table) con búsqueda, orden y paginación. Para tablas grandes, migrar a
  paginación en servidor con `searchParams` + `range()` de Supabase.

## Decisiones registradas

| #   | Decisión                                                              | Motivo                                                                                           |
| --- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 1   | RLS como control principal, servidor como segunda capa                | La base protege incluso ante errores de código                                                   |
| 2   | Server Actions en lugar de API REST propia                            | Menos superficie, tipado extremo a extremo                                                       |
| 3   | Permisos como texto en arreglo por rol                                | Simple, consultable, validado por trigger                                                        |
| 4   | Auditoría por triggers                                                | Imposible de olvidar en el código de aplicación                                                  |
| 5   | Rutas en español (`/empresa`, `/portal`)                              | Interfaz y URLs coherentes con el público objetivo                                               |
| 6   | Select nativo estilizado para formularios                             | Accesible y funciona sin JavaScript                                                              |
| 7   | MFA y estado de cuenta aplicados dentro de las funciones de RLS       | Un token robado o una cuenta bloqueada no obtienen datos aunque falle el código de la aplicación |
| 8   | Política de sesión propia con cookie firmada                          | Supabase solo ofrece `timebox`/inactividad en planes de pago; así es portable y verificable      |
| 9   | Bloqueo por intentos calculado desde `auth_events`                    | Sin estado extra que sincronizar; auditable; se reinicia con el siguiente acierto                |
| 10  | El superadministrador administra cuentas pero no lee datos de negocio | Confidencialidad por diseño: lo impone la base de datos, no la interfaz                          |
| 11  | Límites de uso en triggers                                            | Ninguna ruta de código puede saltárselos                                                         |
