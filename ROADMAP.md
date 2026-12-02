# Roadmap

## Etapa 0 — Base técnica ✅ (v0.1.0)

- [x] Next.js + TypeScript + Tailwind + shadcn/ui, despliegue preparado para Vercel
- [x] Supabase: clientes SSR, middleware, Auth por invitación, recuperación de contraseña
- [x] Multiempresa: organizaciones, configuración, módulos por empresa, RLS + validación en servidor
- [x] RBAC por organización (5 roles de sistema, catálogo de permisos)
- [x] Auditoría inmutable automática
- [x] Panel de superadministrador: organizaciones, estado, módulos, auditoría global
- [x] Portal empresarial: inicio, usuarios e invitaciones, matriz de roles, configuración, auditoría, registro básico de terceros
- [x] Portal externo de terceros: acceso y listado de solicitudes
- [x] Storage: bucket privado de documentos con políticas por organización y tercero
- [x] Pruebas unitarias, pruebas de RLS, CI en GitHub Actions, documentación

## Etapa 0.5 — Autenticación y seguridad ✅ (v0.2.0)

- [x] Inicio y cierre de sesión, recuperación de contraseña, invitaciones y confirmación de correo
- [x] Política de sesión: inactividad, duración máxima, cookie firmada, cierre de otras sesiones
- [x] Protección de rutas (middleware + servidor + RLS)
- [x] MFA (TOTP): obligatorio para superadministradores y por organización; restablecimiento por superadmin
- [x] Estados de cuenta: invitado, activo, bloqueado, inactivo (aplicados en RLS)
- [x] Perfil personal, cambio de contraseña y de correo
- [x] Eventos de autenticación, bloqueo por intentos fallidos y auditoría de perfiles
- [x] Pruebas: sesión, rutas, acciones de autenticación y 61 aserciones SQL de seguridad

## Etapa 0.6 — Módulo de superadministrador ✅ (v0.3.0)

- [x] Panel con empresas (totales, activas, suspendidas), usuarios, módulos habilitados, almacenamiento y actividad reciente
- [x] Alta y edición de empresas con identificador único (uuid) y slug de espacio de trabajo
- [x] Activación y suspensión con motivo, sin eliminar registros
- [x] Administrador principal, límites de usuarios y almacenamiento (aplicados en base de datos)
- [x] Habilitar y deshabilitar módulos, indicadores operativos por empresa
- [x] Confidencialidad: el superadministrador no accede a terceros ni documentos de clientes
- [x] Tablas con búsqueda, filtros, orden y paginación; pruebas con dos empresas ficticias

## Etapa 0.7 — Portal empresarial ✅ (v0.4.0)

- [x] Configuración de la empresa (razón social, nombre comercial, RUC, logo, país, zona horaria, preferencias)
- [x] Unidades de negocio, áreas y departamentos; asociación de usuarios a unidades
- [x] Usuarios: invitar, asignar rol, activar/desactivar, actividad
- [x] RBAC granular módulo × acción y roles personalizados sin permisos de plataforma
- [x] Selector de empresa, exportación CSV y pruebas de aislamiento entre dos empresas

## Etapa 0.8 — Administración de módulos ✅ (v0.5.0)

- [x] Catálogo central (id, nombre, descripción, icono, ruta, versión, disponibilidad, dependencias, permisos)
- [x] Activación por empresa con dependencias y estados disponible / en desarrollo / deshabilitado
- [x] Menú dinámico y control en tres niveles (interfaz, servidor/API, base de datos)
- [x] Auditoría de activación y guía para nuevos módulos ([MODULES.md](MODULES.md))

## Etapa 0.9 — Gestión de terceros ✅ (v0.6.0)

- [x] Registro y edición de personas naturales y jurídicas con tipos configurables por empresa
- [x] Representantes legales, accionistas y beneficiarios finales (relaciones múltiples)
- [x] Búsqueda, filtros, paginación, importación Excel, exportación y duplicados por empresa
- [x] Ficha con pestañas: general, evaluaciones, documentos, personas vinculadas, planes de acción e historial

## Etapa 0.10 — Constructor de cuestionarios ✅ (v0.7.0)

- [x] Cuestionarios por tipo de tercero con secciones, 12 tipos de pregunta y reglas condicionales
- [x] Puntaje por respuesta, ponderación, alertas críticas y documentación requerida
- [x] Versiones inmutables (borrador, publicado, archivado) y evaluaciones ligadas a su versión
- [x] Reordenamiento, vista previa e historial de versiones

## Etapa 0.11 — Motor de evaluación de riesgos ✅ (v0.8.0)

- [x] Metodología por empresa, versionada e inmutable al publicar
- [x] Puntajes, ponderaciones por pregunta y categoría, niveles y umbrales personalizables
- [x] Factores por país, actividad, tipo de tercero y hallazgos; alertas críticas y reglas de elevación
- [x] Resultado explicable, con metodología e insumos conservados
- [x] Ajuste justificado del oficial de cumplimiento conservando el resultado automático

## Etapa 1 — Debida diligencia de terceros (MVP de negocio)

- [x] Ficha del tercero: datos, contactos, historial y documentos
- [x] Carga y descarga de documentos (Storage + tabla `documents`) con URLs firmadas
- [ ] Vincular e invitar usuarios externos a un tercero (`third_party_users`)
- [x] Cuestionarios configurables por empresa (plantillas, secciones, preguntas, versiones)
- [ ] Respuesta de cuestionarios desde el portal de terceros
- [ ] Flujo de estados: borrador → en revisión → aprobado / rechazado, con comentarios
- [x] Matriz de riesgo configurable y cálculo de nivel de riesgo (motor v0.8.0)
- [ ] Notificaciones por correo (solicitudes, vencimientos, aprobaciones)

## Etapa 2 — Operación y gobierno

- [ ] Vencimiento de documentos y re-evaluaciones periódicas (tareas programadas)
- [ ] Consulta en listas restrictivas / sanciones (integración con proveedor externo)
- [ ] Reportes y exportación (CSV/PDF) con registro en auditoría
- [ ] Paginación y filtros en servidor para tablas grandes
- [ ] MFA obligatorio también para roles con `members.manage` (hoy opt-in por organización)
- [ ] Códigos de recuperación de MFA y llaves WebAuthn
- [ ] Gestión de dispositivos/sesiones con cierre individual
- [ ] Monitoreo de errores (Sentry) y métricas de uso

## Etapa 3 — Plataforma modular de cumplimiento

- [ ] Nuevos módulos: gestión de riesgos, políticas y capacitaciones, canal de denuncias, SARLAFT/AML
- [ ] Personalización de marca por empresa (logo, colores, dominio)
- [ ] Facturación y planes por módulo
- [ ] API pública con claves por organización y webhooks
- [ ] Soporte multilenguaje (es/en/pt)
