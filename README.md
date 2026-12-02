# Diligent · Plataforma de cumplimiento empresarial

Plataforma web **SaaS B2B multiempresa** para la gestión del cumplimiento empresarial. Su primer
producto es la **gestión integral de debida diligencia de terceros** (proveedores, clientes, aliados).

Esta versión (0.8.0) suma el **motor configurable de evaluación de riesgos** (metodología versionada por empresa, puntajes, ponderaciones, factores, reglas y ajuste justificado) al **constructor de cuestionarios de debida diligencia** (versiones inmutables, reglas condicionales, puntajes y vista previa) a la **gestión de terceros** (registro de personas naturales y jurídicas, personas vinculadas, evaluaciones, documentos, planes de acción, importación y exportación Excel y detección de duplicados por empresa) a la **administración centralizada de módulos** (catálogo, activación por empresa, menú
dinámico; ver [MODULES.md](MODULES.md)) al **portal empresarial** (configuración de la empresa, estructura organizacional,
usuarios, RBAC granular con roles personalizados y selector de empresa) al **módulo de superadministrador**
(panel, empresas, límites, suspensión), al
**módulo de autenticación y seguridad** (MFA, estados de cuenta, sesiones
con expiración, bloqueo por intentos y eventos de acceso) a la **base técnica**: arquitectura de monolito
modular, aislamiento multiempresa con RLS, roles y permisos, auditoría, los tres entornos de la plataforma y
la documentación. Los flujos de negocio completos se construyen en las siguientes etapas
([ROADMAP.md](ROADMAP.md)).

| Documento                          | Contenido                                                   |
| ---------------------------------- | ----------------------------------------------------------- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Capas, módulos, flujo de una petición, decisiones           |
| [DATABASE.md](DATABASE.md)         | Modelo de datos, RLS, migraciones, pruebas de base de datos |
| [SECURITY.md](SECURITY.md)         | Modelo de amenazas, controles, configuración obligatoria    |
| [MODULES.md](MODULES.md)           | Catálogo de módulos, activación y cómo incorporar uno nuevo |
| [ROADMAP.md](ROADMAP.md)           | Etapas y backlog                                            |
| [AGENTS.md](AGENTS.md)             | Reglas para agentes de IA y colaboradores                   |
| [CHANGELOG.md](CHANGELOG.md)       | Historial de versiones                                      |

## Stack

- **Next.js 15** (App Router, Server Components, Server Actions) + **TypeScript** estricto
- **Tailwind CSS 4** + componentes **shadcn/ui** (Radix UI) + íconos **lucide-react**
- **Supabase**: PostgreSQL, Auth, Storage, Row Level Security
- **Zod 4** (validación), **TanStack Table** (tablas), **Sonner** (notificaciones)
- **Vitest** + Testing Library (unitarias) y pruebas SQL de RLS sobre Postgres real
- Despliegue en **Vercel**, código en **GitHub** (CI en `.github/workflows/ci.yml`)

## Entornos de la plataforma

| Entorno                     | Ruta                       | Quién accede                                    |
| --------------------------- | -------------------------- | ----------------------------------------------- |
| Panel de superadministrador | `/admin`                   | Operadores de la plataforma (`platform_admins`) |
| Portal empresarial          | `/empresa/<identificador>` | Usuarios de cada empresa cliente, según su rol  |
| Portal externo de terceros  | `/portal`                  | Personal de los terceros evaluados              |

### Portal empresarial (v0.4.0)

| Sección          | Ruta                               | Permiso mínimo       |
| ---------------- | ---------------------------------- | -------------------- |
| Configuración    | `/empresa/<id>/configuracion`      | `organization.view`  |
| Unidades y áreas | `/empresa/<id>/estructura`         | `org_structure.view` |
| Usuarios         | `/empresa/<id>/usuarios` (y ficha) | `members.view`       |
| Roles y permisos | `/empresa/<id>/roles`              | `roles.view`         |
| Auditoría        | `/empresa/<id>/auditoria`          | `audit.view`         |

Los usuarios con acceso a varias empresas ven un selector «Cambiar empresa» en la barra superior.

Tras iniciar sesión, `/inicio` muestra los espacios disponibles para el usuario (o redirige si solo hay uno).

## Requisitos

- Node.js ≥ 20.18 (recomendado 22) y npm
- Una cuenta de Supabase (gratuita sirve para desarrollo)
- Opcional: [Supabase CLI](https://supabase.com/docs/guides/cli) para aplicar migraciones y generar tipos
- Opcional: PostgreSQL local o Docker para `npm run test:db`

## Puesta en marcha local

```bash
npm install
cp .env.example .env.local   # complete los valores (ver "Configuración de Supabase")
npm run dev                  # http://localhost:3000
```

Sin variables de Supabase la aplicación arranca y muestra la pantalla **Configuración pendiente**.

### Scripts

| Script                        | Descripción                                                           |
| ----------------------------- | --------------------------------------------------------------------- |
| `npm run dev`                 | Servidor de desarrollo                                                |
| `npm run build` / `npm start` | Build y servidor de producción                                        |
| `npm run lint`                | ESLint (reglas de Next.js + TypeScript)                               |
| `npm run typecheck`           | Verificación de tipos                                                 |
| `npm test`                    | Pruebas unitarias y de componentes (Vitest)                           |
| `npm run test:db`             | Migraciones + pruebas RLS y de seguridad (150 aserciones) en Postgres |
| `npm run validate`            | lint + typecheck + test + build                                       |
| `npm run db:push`             | Aplica migraciones al proyecto Supabase enlazado                      |
| `npm run db:types`            | Regenera `src/types/database.ts` desde el proyecto enlazado           |

## Configuración manual requerida (una sola vez)

Estos pasos requieren sus cuentas y **no** se pueden automatizar desde el repositorio.

### 1. GitHub

1. Cree un repositorio **privado** (por ejemplo `diligent-platform`) y suba el código:
   ```bash
   git remote add origin git@github.com:<usuario>/diligent-platform.git
   git push -u origin main
   ```
2. Opcional: proteja la rama `main` (Settings → Branches) exigiendo que pase el workflow **CI**.

### 2. Supabase

1. Cree un proyecto en [supabase.com](https://supabase.com) (región cercana a sus usuarios, p. ej. `sa-east-1` o `us-east-1`). Guarde la contraseña de la base de datos.
2. **Aplicar migraciones** (elija una opción):
   - Con CLI: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npm run db:push`.
   - Sin CLI: en **SQL Editor**, ejecute en orden los archivos de `supabase/migrations/`.
3. **Claves** (Project Settings → API): copie `Project URL`, la clave `anon`/`publishable` y la clave `service_role`/`secret` a `.env.local`.
4. **Authentication → Providers → Email**: deje habilitado Email, **deshabilite "Allow new users to sign up"** (el acceso es solo por invitación) y mantenga "Confirm email" activo.
5. **Authentication → URL Configuration**:
   - Site URL: `http://localhost:3000` en desarrollo; la URL de Vercel en producción.
   - Redirect URLs: `http://localhost:3000/**` y `https://<su-dominio>/**`.
6. **Authentication → Email Templates**: reemplace las plantillas **Invite user**, **Reset password** y **Change email address** por el contenido de `supabase/templates/invite.html`, `recovery.html` y `email_change.html` (usan `/auth/confirm` con `token_hash`, necesario para el flujo SSR).
7. **Authentication → Policies / Passwords**: longitud mínima 10 y requisitos de mayúsculas, minúsculas y dígitos. Active la protección de contraseñas filtradas si su plan lo permite.
8. **SMTP propio** (Project Settings → Auth → SMTP): el servidor de correo por defecto de Supabase tiene límites muy bajos y no es apto para producción. Configure Resend, SendGrid, SES, etc.
9. **Primer superadministrador**: cree el usuario en Authentication → Users → _Add user_ (Auto Confirm) y ejecute `scripts/sql/create-platform-admin.sql` en el SQL Editor con su correo.
10. **Storage**: la migración crea el bucket privado `documents` con sus políticas; verifique que exista.
11. Opcional: `npm run db:types` para regenerar los tipos desde el proyecto real.

### 3. Vercel

1. _Add New → Project_ e importe el repositorio de GitHub (framework detectado: Next.js; no cambie los comandos).
2. En _Environment Variables_ (Production y Preview):

   | Variable                        | Valor                                                     |
   | ------------------------------- | --------------------------------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`      | URL del proyecto Supabase                                 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave anon / publishable                                  |
   | `SUPABASE_SERVICE_ROLE_KEY`     | Clave service_role / secret (**solo servidor**)           |
   | `NEXT_PUBLIC_SITE_URL`          | `https://<su-dominio>` (sin barra final)                  |
   | `SESSION_SECRET`                | Secreto para firmar la cookie de sesión (≥ 20 caracteres) |
   | `SESSION_IDLE_MINUTES`          | Opcional: inactividad máxima (30 por defecto)             |
   | `SESSION_MAX_HOURS`             | Opcional: duración máxima de sesión (12 por defecto)      |

3. Despliegue. Luego actualice en Supabase la _Site URL_ y _Redirect URLs_ con el dominio final.
4. Verifique `https://<su-dominio>/api/health` → `{"status":"ok","supabaseConfigured":true}`.
5. Recomendado: use un proyecto Supabase distinto para _Preview_ y _Production_.

## Primer uso

1. Inicie sesión con el superadministrador. Su MFA es obligatorio: la plataforma le pedirá activarlo en `/cuenta/seguridad` en el primer acceso. Luego → `/admin` (panel y empresas).
2. _Organizaciones → Nueva organización_: cree la empresa e indique el correo del propietario.
3. El propietario recibe la invitación, define su contraseña y entra a `/empresa/<identificador>`.
4. En el detalle de la organización (superadmin) active el módulo **Debida diligencia de terceros**.
5. El propietario invita a su equipo con roles (Administrador, Oficial de cumplimiento, Analista, Consulta).
6. Si un usuario pierde su dispositivo MFA, el superadministrador restablece sus factores en `/admin/usuarios`.

## Estructura

```
supabase/
  migrations/          Migraciones SQL versionadas (fuente de verdad del esquema)
  tests/               Pruebas de RLS + stubs de Supabase para Postgres vanilla
  templates/           Plantillas de correo de Auth
  config.toml          Configuración de Supabase CLI local
scripts/               test-db.sh y SQL operativo
src/
  app/                 Rutas (App Router): (auth), admin, empresa/[slug], portal, auth, api
  components/
    ui/                Primitivas shadcn/ui
    layout/            AppShell, menú lateral, menú de usuario
    forms/             FormField, SubmitButton, FormMessage
    data-table/        Tabla interactiva reutilizable
    feedback/          PageHeader, StatCard, EmptyState, StatusBadge
  config/              Navegación y metadatos del sitio
  lib/                 env, errores, logger, auditoría, Server Action helpers
    auth/              Sesión, contexto de organización y permisos
    supabase/          Clientes (server, browser, admin) y middleware
  modules/             Módulos de negocio (auth, organizations, members, audit, third-parties)
  types/database.ts    Tipos de la base de datos
```

## Licencia

Propietaria. Todos los derechos reservados.
