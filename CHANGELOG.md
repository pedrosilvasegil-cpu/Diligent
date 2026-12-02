# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y
[Versionado Semántico](https://semver.org/lang/es/).

## [0.8.0] - 2026-12-02

### Agregado

- **Motor configurable de evaluación de riesgos** (módulo `risk_engine`, disponible 0.1.0, depende de
  `questionnaires`). Cada empresa define su **metodología**: niveles y umbrales (por defecto Bajo, Medio y Alto,
  personalizables entre 2 y 6 niveles), ponderación por pregunta y por categoría, política para respuestas «no
  aplica» (excluir, 0 o máximo) y para datos faltantes (excluir, máximo o bloquear), cobertura mínima, factores de
  riesgo por **país, actividad, tipo de tercero y hallazgos** con tope de puntos, **alerta crítica** con nivel mínimo
  y **reglas que elevan** automáticamente el nivel (por alerta, puntaje, categoría o factor). Las reglas nunca bajan
  el nivel.
- **Preguntas informativas vs. calificables**: solo puntúan las marcadas como calificables con ponderación > 0.
- **Metodología versionada**: borrador → publicada → archivada, inmutable al publicar (publicar exige `risk.admin`);
  una sola versión publicada por empresa. La validación detecta ponderaciones inválidas, umbrales no ascendentes,
  niveles o factores inexistentes, identificadores repetidos y **reglas contradictorias**.
- **Cálculo en el servidor** (`src/modules/risk/engine.ts`, puro y determinista) y **resultado explicable**: detalle
  por pregunta (respuesta, puntaje, peso, aporte), categorías, factores, reglas y alertas aplicadas, y una
  explicación en texto. Cada resultado conserva la **metodología completa, los insumos y el detalle** usados.
- **Aprobación del oficial de cumplimiento** (`risk.approve`): confirma o ajusta el nivel final; el ajuste exige
  justificación (≥ 20 caracteres). Se conservan el resultado automático y el aprobado; la aprobación registra una
  evaluación en el tercero (riesgo y vigencia).
- **Interfaz**: `/empresa/[slug]/riesgo` (resultados, evaluaciones en curso, inicio de evaluación),
  `/riesgo/metodologia` (editor y versiones) y `/riesgo/evaluaciones/[id]` (captura con «no aplica» y hallazgos, o
  resultado detallado con verificación por recálculo y formulario de aprobación).
- Migración `20261202001200_risk_engine.sql`, permisos `risk.{view,edit,approve,admin}` y columna
  `questionnaire_answers.not_applicable`.
- Pruebas: 40 aserciones SQL (`risk_engine.test.sql`: publicación, inmutabilidad, integridad del resultado,
  aprobación, aislamiento entre dos empresas, módulo desactivado, auditoría) y 34 pruebas unitarias de escenarios
  (riesgo bajo/medio/alto, alertas críticas, reglas, factores y tope, «no aplica», datos faltantes y cobertura,
  determinismo).

### Seguridad

- La base de datos garantiza que el resultado usa la metodología **publicada** y la copia exacta, que el nivel
  automático no es inferior al que corresponde al puntaje, y que el resultado no se modifica ni elimina; solo cambia
  mediante `approve_risk_result` con permiso y justificación. Riesgo residual documentado en SECURITY.md.

## [0.7.0] - 2026-12-02

### Agregado

- **Constructor dinámico de cuestionarios** (módulo `questionnaires`, ahora disponible): crear, editar, duplicar,
  publicar, archivar y versionar cuestionarios por tipo de tercero. Solo administran quienes tienen
  `questionnaires.*` (administrador empresarial y oficial de cumplimiento; los demás roles solo consultan).
- **12 tipos de pregunta**: texto corto y largo, selección única y múltiple, lista desplegable, sí/no, numérico,
  fecha, correo, carga de archivos y tablas dinámicas de accionistas y representantes.
- **Configuración por pregunta**: título, descripción, obligatoria, sección y orden, opciones con puntaje de riesgo,
  ponderación, categoría, alerta crítica por opción, documentación requerida, validaciones (longitud, rango,
  enteros, fechas, selecciones, filas) y visualización condicional (8 operadores).
- **Versiones inmutables**: borrador → publicado → archivado. Una versión publicada no se edita (triggers en la base
  de datos); para cambiarla se crea una nueva versión en borrador, que al publicarse archiva la anterior. Publicar
  valida el contenido (opciones suficientes, condiciones hacia preguntas anteriores, secciones con preguntas).
- **Evaluaciones que conservan su versión** (`questionnaire_assessments` / `questionnaire_answers`): FK compuestas
  garantizan que las respuestas pertenecen a la versión con la que se creó la evaluación, que solo se crea sobre
  versiones publicadas y que una versión con evaluaciones no se elimina.
- **Interfaz**: listado, constructor con secciones, reordenamiento (subir/bajar), edición de preguntas, vista
  previa interactiva (condiciones, validaciones, documentación requerida, alertas críticas y puntaje estimado) e
  historial de versiones.
- **Motor puro** `src/modules/questionnaires/engine.ts` (visibilidad, validación, documentación, alertas, puntaje).
- Permisos nuevos `questionnaires.{view,create,edit,delete,approve}` y migración
  `20261202001100_questionnaires.sql`; el módulo pasa de «en desarrollo» a disponible (0.1.0).
- Pruebas: `questionnaires.test.sql` (50 aserciones: versionado, inmutabilidad, permisos, evaluaciones y dos
  empresas) y pruebas unitarias del motor, esquemas y aislamiento de acciones.

### Cambiado

- Las pruebas de módulos usan `reports` como módulo en desarrollo; el catálogo de permisos se valida contra todas las
  migraciones desde la 0008.

## [0.6.0] - 2026-12-02

### Agregado

- **Gestión de terceros** sobre la tabla existente `third_parties` (sin duplicarla): tipo de persona (natural o
  jurídica), tipo de tercero, país, tipo y número de documento tributario, razón social, nombre comercial,
  actividad económica, dirección, contacto, unidad de negocio, área solicitante, responsable interno, estado,
  nivel de riesgo y vigencia de la última debida diligencia.
- **Tipos de tercero configurables por empresa** (`third_party_types`): proveedor, cliente, socio comercial,
  intermediario y otro (de sistema, solo se desactivan) más los que cree la empresa (`third_parties.admin`).
- **Personas vinculadas** (`third_party_related_people`): múltiples representantes legales, accionistas y
  beneficiarios finales con relación de base de datos; la participación accionaria no supera el 100 %.
- **Evaluaciones** (`third_party_evaluations`, registro inmutable que actualiza riesgo y vigencia) y **planes de
  acción** (`third_party_action_plans`).
- **Documentos** del tercero con tipo documental, carga validada (formato y tamaño), descarga por URL firmada
  auditada y eliminación con permiso propio.
- **Duplicados dentro de cada empresa**: índice único por país + documento normalizado y función
  `find_third_party_duplicates` (nombre normalizado y similitud con `pg_trgm`); el formulario bloquea el documento
  duplicado y pide confirmación ante nombres parecidos.
- **Búsqueda, filtros y paginación** (tipo, estado, riesgo, país, unidad, área, responsable, persona y vigencia).
- **Importación masiva desde Excel** con plantilla, validación fila por fila, modo «solo validar», detección de
  duplicados contra la empresa y dentro del archivo, informe por fila y auditoría (`third_parties.imported`).
- **Exportación Excel y CSV** que respeta los filtros y neutraliza fórmulas.
- **Ficha con pestañas**: información general, evaluaciones, documentos, personas vinculadas, planes de acción e
  historial (`third_party_history`, que no exige `audit.view`).
- Migración `20261202001000_third_party_management.sql`; el módulo `third_party_dd` sube a 0.2.0.
- Pruebas: `third_parties.test.sql` (31 aserciones con dos empresas ficticias) y pruebas unitarias de
  normalizadores, esquemas, lectura/validación/exportación de Excel y aislamiento de acciones.

### Cambiado

- El flujo de terceros (`guard_third_party_workflow`) ahora también exige `third_parties.evaluate` para asignar
  riesgo y vigencia a mano; el campo libre `category` queda en desuso (se conserva el dato).
- Dependencia nueva: `exceljs` (importación y exportación .xlsx).

## [0.5.0] - 2026-12-02

### Agregado

- **Catálogo central de módulos** (`public.modules`): identificador, nombre, descripción, icono, ruta, versión,
  disponibilidad (`available`, `in_development`, `disabled`), dependencias y permisos asociados. Registro
  equivalente en código (`src/modules/registry.ts`) con prueba de alineamiento.
- **Activación por empresa** con reglas en la base de datos (`guard_org_module_change`): solo módulos
  disponibles, con dependencias activas; sin desactivar un módulo del que otro depende; el núcleo siempre activo.
  Los módulos en desarrollo no se activan en producción (`platform_settings.allow_in_development_modules`).
- **Menú lateral dinámico**: se genera desde el registro y se filtra por módulos efectivos de la empresa y
  permisos del usuario (`org_enabled_modules`).
- **Control en tres niveles**: interfaz, servidor/API (`requireModule`, `assertModule`) y base de datos
  (`module_enabled()` en RLS y Storage de terceros y documentos).
- Panel `/admin/modulos` y detalle de empresa con versión, estado, dependencias y motivos de bloqueo.
- Auditoría de activación y desactivación (`modules.activated` / `modules.deactivated`).
- `MODULES.md`: guía para incorporar módulos sin modificar el núcleo.
- Migración `20261202000900_module_catalog.sql`; módulos declarados en desarrollo: `questionnaires` y `reports`.
- Pruebas: `modules.test.sql` (44 aserciones: activación, dependencias, disponibilidad, aislamiento, datos
  históricos intactos y auditoría; 273 SQL en total) y 18 pruebas unitarias nuevas (203 en total).

### Cambiado

- Terceros y documentos solo son accesibles si el módulo de debida diligencia está activo para la empresa;
  desactivarlo conserva todos los datos. Las pruebas SQL activan el módulo en sus empresas ficticias.

## [0.4.0] - 2026-12-02

### Agregado

- **Portal empresarial** (`/empresa/<id>`):
  - Configuración: nombre comercial, razón social, RUC o documento tributario (con validación por país),
    **logo** (bucket privado `org-logos`, validado por firma de archivo, URL firmada), país, zona horaria
    validada en base de datos, formato de fecha, moneda, inicio del año fiscal, color de marca y MFA obligatorio.
  - **Unidades de negocio, áreas y departamentos** (`/estructura`): crear, editar, activar/desactivar y eliminar;
    jerarquía área → departamento; asociación de usuarios a unidades (también al invitar).
  - **Usuarios**: invitar, cambiar rol, activar/desactivar, reenviar invitación, ficha con unidades y
    **actividad reciente** del usuario (auditoría filtrada por actor).
  - **RBAC granular** módulo × acción (ver, crear, editar, eliminar, evaluar, aprobar, exportar, administrar),
    **roles personalizados** (crear, editar, duplicar, eliminar) con editor de matriz.
  - Roles de sistema: Propietario, Administrador empresarial, Oficial de cumplimiento, Analista de cumplimiento,
    Aprobador, Solicitante y Auditor / consulta.
  - **Selector de empresa** para usuarios con acceso a varias.
  - Exportación CSV de auditoría (`audit.export`) y de terceros (`third_parties.export`), con neutralización de
    fórmulas y registro en auditoría.
- Migración `20261202000800_enterprise_portal_rbac.sql` (ver DATABASE.md).
- Pruebas: `enterprise_portal.test.sql` (79 aserciones con dos empresas ficticias, incluida la manipulación de
  identificadores) y 29 pruebas unitarias nuevas (185 en total; 229 aserciones SQL).

### Cambiado

- **Catálogo de permisos**: `recurso.read/manage` se reemplaza por `módulo.acción` (p. ej. `third_parties.approve`).
  La migración convierte los roles personalizados existentes y rehace los de sistema.
- Aprobar/rechazar y asignar riesgo a un tercero exigen `third_parties.approve` / `third_parties.evaluate`
  (trigger `guard_third_party_workflow`); aprobar o evaluar no autoriza a editar los datos.
- Cambiar el rol o el estado de una cuenta exige `members.admin`; invitar, `members.create`.
- El rol de consulta pasó a «Auditor / consulta» y ahora ve la auditoría y los usuarios de su empresa.

### Seguridad

- **Anti-escalada**: un rol de empresa nunca contiene permisos de plataforma (`assignable = false`, p. ej.
  `platform.admin`); nadie otorga permisos que no posee, edita o elimina un rol con permisos superiores a los
  suyos, ni asigna un rol con permisos que no tiene. Solo un propietario gestiona el rol Propietario.
- Claves compuestas `(id, organization_id)` en unidades, áreas y asociaciones: no se pueden vincular registros
  de dos empresas. Las acciones del servidor acotan toda consulta por la empresa del espacio de trabajo.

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
