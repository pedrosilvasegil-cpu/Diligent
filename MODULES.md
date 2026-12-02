# Módulos de la plataforma

Cada capacidad de negocio (debida diligencia de terceros, cuestionarios, reportes…) es un **módulo**: se
describe una sola vez, el superadministrador lo activa **por empresa** y el menú, las pantallas, las rutas
API y la base de datos respetan ese estado.

## Catálogo

Fuente en base de datos: tabla `public.modules`. Su par en código: `src/modules/registry.ts` (una prueba,
`registry.test.ts`, falla si ambos se desalinean).

| Atributo             | Columna / campo       | Descripción                                                                |
| -------------------- | --------------------- | -------------------------------------------------------------------------- |
| Identificador único  | `key`                 | Texto estable en minúsculas (`third_party_dd`)                             |
| Nombre y descripción | `name`, `description` | Se muestran al superadministrador                                          |
| Icono                | `icon`                | Nombre de un icono del menú (`NavIcon`)                                    |
| Ruta                 | `route`               | Segmento bajo `/empresa/<slug>/` (`terceros`); `null` si no tiene pantalla |
| Versión              | `version`             | SemVer del módulo                                                          |
| Disponibilidad       | `availability`        | `available`, `in_development` o `disabled` (ver abajo)                     |
| Dependencias         | `dependencies`        | Claves de otros módulos que deben estar activos en la empresa              |
| Permisos asociados   | `permissions`         | Permisos `módulo.acción` que gobiernan el módulo                           |

### Disponibilidad (global, la define el equipo de desarrollo mediante migración)

- **available** — implementado; puede activarse por empresa.
- **in_development** — todavía no implementado; **no puede activarse en producción**. Solo un entorno de
  desarrollo puede permitirlo con `platform_settings.allow_in_development_modules = true` (por SQL; el panel
  muestra una alerta si está activo). Por defecto es `false`.
- **disabled** — retirado de la plataforma: deja de funcionar en todas las empresas, aunque lo tengan activo.

### Activación (por empresa, solo el superadministrador)

Tabla `organization_modules`. Las reglas viven en el trigger `guard_org_module_change`:

1. Solo se activa un módulo utilizable (`available`, o `in_development` si el entorno lo permite).
2. Todas sus dependencias deben estar activas en esa empresa (el núcleo siempre lo está).
3. No se desactiva un módulo del que depende otro módulo activo.
4. El núcleo (`is_core`) no se desactiva.

El panel `/admin/modulos` muestra el catálogo; el detalle de cada empresa (`/admin/organizaciones/<id>`)
permite activar o desactivar, y explica por qué una opción está bloqueada. Las mismas reglas se calculan en la
aplicación (`src/modules/module-rules.ts`) para dar mensajes claros, pero **la base de datos es la autoridad**.

### Desactivar no borra datos

Desactivar (o retirar) un módulo **no elimina nada**: terceros, documentos y archivos permanecen intactos. Lo
único que cambia es que dejan de ser accesibles; al reactivar el módulo la empresa recupera su historial.
Cada activación y desactivación queda en la auditoría (`modules.activated` / `modules.deactivated`, con quién,
cuándo, versión y estado previo), visible para el superadministrador y para quien tenga `audit.view` en la empresa.

## Control de acceso en tres niveles

| Nivel             | Qué hace                                                                                                                    | Dónde                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 1. Interfaz       | El menú lateral se **genera** desde el registro y se filtra por módulos activos y permisos del usuario                      | `organizationNavigation()` + `filterNavigation()` |
| 2. Servidor y API | `requireModule(ctx, key)` en páginas (404), `assertModule(ctx, key)` en acciones y comprobación en rutas API (`…/exportar`) | `src/lib/auth/session.ts`                         |
| 3. Base de datos  | `module_enabled(org, key)` forma parte de las políticas RLS y de Storage de los datos del módulo                            | migración 0009                                    |

`getOrgContext()` obtiene los módulos **efectivos** con `org_enabled_modules(org)`: activos en la empresa y
disponibles en la plataforma. Una prueba verifica que cada pantalla de un módulo llama a `requireModule`.

## Incorporar un módulo nuevo (sin tocar el núcleo)

1. **Migración** `supabase/migrations/YYYYMMDDHHMMSS_<modulo>.sql`:
   - `insert into public.modules (...)` con clave, nombre, descripción, icono, ruta, versión, dependencias y
     permisos. Empiece con `availability = 'in_development'`.
   - Permisos nuevos en `public.permissions` (`módulo.acción`), si hacen falta.
   - Tablas de negocio con `organization_id`, RLS (incluya `public.module_enabled(organization_id, '<clave>')`
     en las políticas), trigger de auditoría y pruebas SQL de aislamiento.
2. **Registro** `src/modules/registry.ts`: una entrada en `MODULES` con los mismos datos y su `menu`
   (sección y opciones con su permiso). El menú lateral aparece solo, sin editar `navigation.ts`.
3. **Código** en `src/modules/<carpeta>/` (`schemas.ts`, `queries.ts`, `actions.ts`, `components/`) y páginas en
   `src/app/empresa/[slug]/<ruta>/page.tsx`. Cada página y acción empieza con `getOrgContext` →
   `requireModule` / `assertModule` → `requirePermission` / `assertPermission`.
4. **Permisos**: si añadió permisos, también en `src/lib/auth/permissions.ts`.
5. **Pruebas**: SQL (aislamiento y módulo desactivado), unitarias de esquemas y acciones. `registry.test.ts`
   valida el alineamiento catálogo ↔ código, dependencias y permisos.
6. **Publicación**: cuando el módulo esté listo, otra migración lo pasa a `availability = 'available'`
   (y sube la versión). Recién entonces el superadministrador puede activarlo por empresa.
7. **Documentación**: `CHANGELOG.md`, `ARCHITECTURE.md` y, si aplica, `DATABASE.md`.

## Módulos actuales

| Clave                                            | Versión | Estado        | Depende de     |
| ------------------------------------------------ | ------- | ------------- | -------------- |
| `core` (Núcleo)                                  | 1.0.0   | disponible    | —              |
| `third_party_dd` (Debida diligencia de terceros) | 0.2.0   | disponible    | core           |
| `questionnaires` (Cuestionarios)                 | 0.1.0   | disponible    | third_party_dd |
| `risk_engine` (Evaluación de riesgos)            | 0.1.0   | disponible    | questionnaires |
| `reports` (Reportes y tableros)                  | 0.0.0   | en desarrollo | third_party_dd |

Los módulos «en desarrollo» (hoy solo `reports`) solo están declarados en el catálogo (no tienen pantallas ni datos) y no pueden activarse.
