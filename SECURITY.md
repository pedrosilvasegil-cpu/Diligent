# Seguridad

## Reporte de vulnerabilidades

Reporte cualquier hallazgo de forma privada al responsable del repositorio (no abra un issue
público). Incluya pasos de reproducción e impacto. Se acusará recibo en un máximo de 3 días hábiles.

## Modelo de amenazas (resumen)

| Amenaza                                                      | Control                                                                                                                                                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Usuario de la empresa A accede a datos de la empresa B       | RLS por `organization_id` en todas las tablas; FKs compuestas; 404 en servidor; pruebas automáticas de aislamiento                                                                               |
| Escalamiento de privilegios dentro de una empresa            | Permisos por rol validados en servidor y en RLS; guardas: rol Propietario, roles de sistema, propia membresía                                                                                    |
| Usuario externo (tercero) accede a datos internos            | `third_party_users` limita a su tercero; Storage limitado a su carpeta                                                                                                                           |
| El superadministrador lee datos confidenciales de un cliente | `has_org_permission` limita al superadministrador a `organization.*` y `members.*`; sin acceso a terceros, documentos, Storage ni auditoría de negocio (pruebas SQL); métricas solo como conteos |
| Un cliente se quita sus límites o reactiva su cuenta         | Estado, slug, límites y administrador principal los cambia solo el superadministrador (trigger); los límites se aplican en la base de datos                                                      |
| Manipulación de la auditoría                                 | Sin políticas de escritura; trigger que bloquea UPDATE/DELETE incluso para roles privilegiados                                                                                                   |
| Fuga de la clave service_role                                | Solo en servidor (`server-only`), sin prefijo `NEXT_PUBLIC_`, uso restringido a Auth Admin y a eventos de sistema                                                                                |
| Adivinación de contraseñas (fuerza bruta)                    | Bloqueo temporal por correo (5 fallos / 15 min), mensaje genérico, eventos `sign_in_failed` y `lockout`                                                                                          |
| Robo de contraseña de un usuario                             | MFA (TOTP) exigido en la base de datos: sin sesión `aal2` el usuario con MFA no ve ningún dato                                                                                                   |
| Sesión abandonada o cookie robada                            | Cierre por inactividad (30 min) y duración máxima (12 h) con cookie firmada; cambio de contraseña cierra las demás                                                                               |
| Cuenta comprometida o dada de baja sigue operando            | Estado `blocked`/`inactive`: RLS niega todo de inmediato y Auth bloquea el inicio de sesión y la renovación                                                                                      |
| Escalamiento: editar el propio estado o correo               | Privilegios por columna (solo `full_name`, `avatar_url`); el estado solo cambia con `set_account_status`                                                                                         |
| Falsificación de eventos de autenticación                    | `auth_events` sin escritura directa; funciones de sistema solo para `service_role`; tabla inmutable                                                                                              |
| Redirección abierta tras login                               | `safeRedirectPath()` solo permite rutas internas                                                                                                                                                 |
| Enumeración de usuarios                                      | Recuperación de contraseña con respuesta idéntica exista o no la cuenta                                                                                                                          |
| XSS / clickjacking                                           | React escapa por defecto; CSP, `X-Frame-Options: DENY`, `frame-ancestors 'none'`                                                                                                                 |
| Entrada maliciosa                                            | Validación Zod en cada Server Action + `check` en base de datos                                                                                                                                  |
| Archivos maliciosos                                          | Bucket privado, tipos MIME permitidos y límite de 25 MB                                                                                                                                          |

## Controles implementados

- **Autenticación**: Supabase Auth, cookies httpOnly mediante `@supabase/ssr`, refresco de sesión
  en middleware, `getUser()` (verificación contra Auth, no solo lectura del JWT).
- **Autorización en dos capas**: servidor (`getOrgContext`, `assertPermission`, `assertPlatformAdmin`)
  y base de datos (RLS + funciones `SECURITY DEFINER` con `search_path` vacío).
- **Mínimo privilegio**: registro público deshabilitado; altas solo por invitación; superadmins solo por SQL.
- **RBAC granular y anti-escalada (v0.4.0)**: permisos `módulo.acción`; los permisos de plataforma son no
  asignables; nadie otorga, edita, elimina ni asigna roles con permisos que no posee (`validate_role_permissions`,
  `guard_system_roles`, `guard_membership_change`). Evaluar y aprobar terceros tienen permiso propio.
- **Control de acceso en tres puntos**: interfaz (menú y botones según permisos), servidor (`assertPermission` en
  acciones y rutas de exportación, consultas siempre acotadas por la empresa del espacio) y base de datos (RLS y
  triggers). Un ID, un slug o una URL de otra empresa responde 404/«no existe» y no escribe nada.
- **Módulos (v0.5.0)**: activar/desactivar es exclusivo del superadministrador y se audita. Un módulo
  desactivado, en desarrollo o retirado no es accesible en ningún nivel (interfaz, servidor, RLS/Storage), pero sus
  datos se conservan. Los módulos en desarrollo no se activan en producción (`platform_settings`, sin acceso por API).
- **Terceros (v0.6.0)**: todas las tablas llevan `organization_id`, claves compuestas `(id, organization_id)`, RLS con
  `module_enabled` y permiso `módulo.acción`. Las acciones validan que el tercero pertenezca a la empresa del espacio
  antes de escribir (un ID ajeno responde «no existe»). Los duplicados solo se buscan dentro de la empresa. Las
  evaluaciones son inmutables; riesgo, vigencia y aprobación exigen `evaluate`/`approve`. Documentos: tipo y tamaño
  validados, bucket privado, descarga por URL firmada de 60 s y auditada. Importación Excel: 5 MB y 1.000 filas como
  máximo; cada fila se revalida en el servidor con las reglas del formulario. `exceljs` arrastra `uuid` con un aviso
  moderado de `npm audit` (límites de buffer en v3/v5/v6, que no se usan aquí); se revisará al actualizar la dependencia.
- **Cuestionarios (v0.7.0)**: solo administran quienes tienen `questionnaires.*` (administrador y oficial de
  cumplimiento); publicar y archivar exigen `questionnaires.approve` (verificado por trigger). Las versiones
  publicadas y archivadas son inmutables en la base de datos (secciones, preguntas y opciones), no se eliminan y no
  se pueden reabrir. Las evaluaciones guardan la versión usada con claves compuestas, por lo que ni una respuesta puede
  apuntar a otra versión ni una versión con evaluaciones puede borrarse. Todo con `organization_id`, RLS y auditoría.
- **Motor de riesgo (v0.8.0)**: el cálculo se ejecuta en el servidor. `risk.view/edit/approve/admin`: editar el
  borrador exige `risk.edit`, publicar `risk.admin` y aprobar `risk.approve` (oficial de cumplimiento y administrador).
  Los resultados guardan la metodología usada (`config_snapshot`, verificada contra la versión publicada), no se
  modifican ni se eliminan; la calificación final solo cambia con `approve_risk_result` y justificación, conservando el
  resultado automático. **Riesgo residual**: el puntaje numérico lo calcula el servidor de aplicaciones, de modo que
  un evaluador con acceso directo a la API podría insertar un puntaje falso (la base valida coherencia de nivel e
  integridad de la metodología, no recalcula). Se mitiga con la aprobación obligatoria del oficial, la auditoría de
  cada inserción y el recálculo de verificación en la pantalla del resultado. No se usa la clave de servicio para
  datos de negocio.
- **Logos**: bucket privado, tipo verificado por firma (PNG/JPEG/WebP; se rechaza SVG por riesgo de scripts), 2 MB,
  URL firmada de 1 hora generada en el servidor.
- **Exportaciones CSV**: exigen `audit.export` / `third_parties.export`, neutralizan fórmulas (`=`, `+`, `-`, `@`)
  y quedan registradas en la auditoría.
- **Superadministrador sin acceso automático al contenido**: administra empresas, usuarios, módulos, límites y
  suspensiones, pero no ve terceros, documentos ni archivos. Sus operaciones quedan en la auditoría (`organizations.*`,
  `organization_modules.*`, `memberships.*`). Si una investigación requiere acceso al contenido, debe hacerse con una
  membresía explícita en la empresa (queda auditada), nunca por el rol de plataforma.
- **Suspensión**: `organizations.status = 'suspended'` retira el acceso de miembros y terceros (RLS y Storage) sin
  eliminar registros; se guarda fecha y motivo. Reactivar restablece el acceso.
- **Estados de cuenta** (`profiles.status`): `invited`, `active`, `blocked`, `inactive`. Solo `active` accede a
  datos (`account_is_active()` dentro de todas las funciones de autorización). Solo un superadministrador
  cambia el estado (`set_account_status`), nunca sobre su propia cuenta; además se bloquea el inicio de
  sesión en Supabase Auth (`ban_duration`).
- **MFA (TOTP)**: se aplica en la base de datos (`mfa_ok()`): quien tiene un factor verificado solo accede con
  una sesión `aal2`. Es **obligatorio** para superadministradores (`is_platform_admin()` exige factor + `aal2`)
  y para los usuarios de organizaciones con `require_mfa`. No se puede desactivar el último factor si es obligatorio.
  Si un usuario pierde su dispositivo, un superadministrador restablece sus factores (`resetUserMfa`).
- **Política de sesión**: cookie `dd_session` httpOnly, `SameSite=Lax`, firmada con HMAC-SHA256 y ligada al
  usuario. El middleware cierra la sesión por inactividad (`SESSION_IDLE_MINUTES`, 30) o al superar la duración
  máxima (`SESSION_MAX_HOURS`, 12), y rechaza sesiones de Supabase sin esa cookie (cookies robadas parcialmente).
- **Bloqueo por intentos**: 5 contraseñas (o códigos MFA) incorrectos en 15 min bloquean temporalmente ese
  correo; un acierto reinicia el contador. Falla cerrado si no se puede consultar.
- **Contraseñas**: ≥ 10 caracteres con mayúsculas, minúsculas y números; el cambio exige la contraseña actual,
  cierra las demás sesiones y queda registrado. La recuperación no revela si la cuenta existe.
- **Eventos de autenticación** (`auth_events`, inmutable): inicios de sesión y fallos, cierres, expiraciones,
  bloqueos, recuperación y cambio de contraseña, cambio de correo, invitaciones, MFA y cambios de estado,
  con IP y agente de usuario. Cada usuario ve los suyos; el superadministrador, todos.
- **Auditoría**: cambios en organizaciones, configuración, módulos, roles, membresías, terceros, documentos y
  perfiles (incluido el estado de la cuenta).
- **Cabeceras**: CSP, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; `X-Powered-By` desactivado.
- **Errores**: los mensajes al usuario nunca incluyen SQL ni trazas; el detalle va al log del servidor.

## Configuración obligatoria en producción

- [ ] Supabase: _Allow new users to sign up_ **desactivado**.
- [ ] Supabase: política de contraseñas (≥ 10, mayúsculas, minúsculas, dígitos) y protección de contraseñas filtradas.
- [ ] Supabase: Site URL y Redirect URLs limitadas al dominio de producción.
- [ ] Supabase: SMTP propio con SPF/DKIM configurados.
- [ ] Supabase: MFA TOTP habilitado (Authentication → Multi-Factor; viene activo por defecto).
- [ ] Supabase: plantillas de correo (invitación, recuperación y cambio de correo) con `/auth/confirm`.
- [ ] Vercel: `SESSION_SECRET` definido (≥ 20 caracteres) y política `SESSION_IDLE_MINUTES` / `SESSION_MAX_HOURS` revisada.
- [ ] El primer superadministrador activa su MFA en su primer acceso (la plataforma se lo exige).
- [ ] Supabase: copias de seguridad / PITR según el plan contratado.
- [ ] Vercel: `SUPABASE_SERVICE_ROLE_KEY` solo en variables de servidor; nunca en el cliente.
- [ ] GitHub: repositorio privado, rama `main` protegida, Dependabot o `npm audit` periódico.
- [ ] Proyectos Supabase separados para Preview y Production.

## Reglas para desarrolladores

1. No desactive RLS ni cree políticas `using (true)` sobre datos de negocio.
2. No use `createAdminClient()` para leer o escribir datos de negocio. Usos permitidos: Auth Admin
   (invitar, banear, restablecer MFA) y registrar/consultar eventos de autenticación de sistema
   (`recordSystemAuthEvent`, `getLockStatus`).
3. No registre en logs contraseñas, tokens, claves ni documentos.
4. Toda tabla nueva con datos de clientes requiere pruebas en `supabase/tests/*.test.sql`.
5. Una función `SECURITY DEFINER` con `search_path = ''` no ve los operadores de `citext`: compare con
   `operator(extensions.=)` o `lower()`. Las funciones solo para el servidor se revocan a `public`, `anon`
   y `authenticated` y se conceden a `service_role`.
6. Revise `npm audit` antes de cada versión.

## Pendientes conocidos

- Alcance por unidad de negocio: hoy la asociación usuario–unidad es informativa; filtrar datos de negocio por unidad llega con la debida diligencia (Etapa 1).
- Protección de «último propietario»: evitar que una empresa se quede sin propietario/administrador activo.

- Códigos de recuperación de MFA autogestionados (hoy los restablece un superadministrador).
- MFA con WebAuthn / llaves de seguridad (hoy solo TOTP).
- Lista de dispositivos/sesiones activas con cierre individual (hoy: cerrar otras / todas).
- Limitación de intentos por IP además de por correo.
- Conservar la expiración de sesión también en la capa de Supabase (requiere plan Pro: `timebox` e `inactivity_timeout`).
- Escaneo antivirus de archivos subidos.
- CSP con _nonces_ en lugar de `'unsafe-inline'` para scripts.
- Política de retención y exportación de auditoría.
