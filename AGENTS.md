# AGENTS.md — Guía para agentes de IA y colaboradores

Instrucciones obligatorias para cualquier agente (Claude, Codex, Copilot…) o persona que modifique
este repositorio. Léalas completas antes de cambiar código.

## Contexto

- Producto: plataforma SaaS B2B **multiempresa** de cumplimiento; primer producto: debida diligencia de terceros.
- Idioma: **interfaz, mensajes y documentación en español**. Identificadores de código en inglés.
- Arquitectura: monolito modular Next.js + Supabase. Lea [ARCHITECTURE.md](ARCHITECTURE.md) y [DATABASE.md](DATABASE.md).

## Reglas no negociables

1. **Aislamiento multiempresa.** Toda tabla de negocio tiene `organization_id`, RLS habilitado y
   políticas basadas en `has_org_permission()`. Ninguna consulta de negocio usa el cliente admin.
2. **Autorización en dos capas.** Cada Server Action valida con Zod, verifica el permiso con
   `getOrgContext()` + `assertPermission()` (o `assertPlatformAdmin()`), y además RLS lo reconfirma.
3. **El cliente `service_role` (`src/lib/supabase/admin.ts`) solo se usa para Supabase Auth Admin**
   (invitar, bloquear, restablecer MFA) y para eventos de autenticación de sistema
   (`recordSystemAuthEvent`, `getLockStatus`), siempre después de verificar permisos. Nunca en el navegador.
4. **Migraciones versionadas.** Todo cambio de esquema es un archivo nuevo en `supabase/migrations/`
   con nombre `YYYYMMDDHHMMSS_descripcion.sql`. Nunca edite una migración ya aplicada en producción.
5. **Sin datos simulados.** No use mocks, datos de ejemplo ni arrays en duro como sustituto de una
   funcionalidad real. Si algo no está construido, muestre un estado vacío honesto.
6. **Auditoría.** Las tablas de negocio nuevas llevan trigger `audit_row_change`. Los eventos sin
   cambio de fila se registran con `logAuditEvent()`.
7. **Errores.** Nunca muestre mensajes técnicos al usuario: use `runAction()` / `toUserMessage()`.
8. **Secretos.** Nunca confirme `.env*` (salvo `.env.example`) ni registre claves en logs.
9. **Acceso = cuenta activa + MFA satisfecho.** Páginas privadas: `requireAccess()` (o `getOrgContext`,
   `requirePlatformAdmin`). No cambie `profiles.status` directamente: use `set_account_status`. Las rutas
   públicas se declaran solo en `src/lib/auth/route-policy.ts` (con prueba).
10. **Eventos de autenticación.** Todo flujo de sesión, contraseña, MFA o invitación registra su evento con
    `recordAuthEvent` / `recordSystemAuthEvent`; un fallo del registro no interrumpe al usuario.

11. **Módulos.** Toda capacidad de negocio es un módulo del catálogo (`MODULES.md`). Las pantallas llaman
    `requireModule()`, las acciones `assertModule()` y las políticas RLS incluyen `module_enabled()`. Un módulo
    nuevo nace `in_development`; desactivar un módulo nunca borra datos.

## Cómo agregar una funcionalidad de negocio

> Si es un módulo nuevo, siga primero la guía de [MODULES.md](MODULES.md).

1. Migración: tabla con `organization_id`, índices, RLS, políticas, trigger de auditoría.
2. Pruebas de RLS en `supabase/tests/rls_isolation.test.sql` (aislamiento entre empresas y por rol).
3. Tipos: `npm run db:types` (o actualice `src/types/database.ts` a mano si no hay proyecto enlazado).
4. Permisos nuevos: tabla `permissions` (migración) **y** `src/lib/auth/permissions.ts` (hay una prueba que los compara).
5. Módulo en `src/modules/<modulo>/`: `schemas.ts` → `queries.ts` → `actions.ts` → `components/`.
6. Página en `src/app/empresa/[slug]/<ruta>/page.tsx` con `getOrgContext` + `requirePermission`.
7. Navegación en `src/config/navigation.ts` (con `permission` y `module`).
8. Pruebas unitarias de esquemas y lógica pura junto al archivo (`*.test.ts`).
9. Actualice `CHANGELOG.md` y, si aplica, `DATABASE.md`, `ARCHITECTURE.md`, `ROADMAP.md`.

## Convenciones

- Server Components por defecto; `"use client"` solo para interactividad.
- Formularios: `useActionState` + `FormField` + `SubmitButton` + `FormMessage`.
- Tablas: `DataTable` con columnas definidas en un componente cliente del módulo.
- Estilos: tokens de `globals.css` (`navy-900`, `primary`, `muted`…). No use colores arbitrarios.
- Importaciones con alias `@/`. Archivos en `kebab-case`, componentes en `PascalCase`.
- Comentarios: explique el _porqué_, en español.

## Validación antes de entregar

```bash
npm run lint && npm run typecheck && npm test && npm run build
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres npm run test:db
```

Todo debe pasar. Si una verificación no se puede ejecutar, dígalo explícitamente en el PR.
