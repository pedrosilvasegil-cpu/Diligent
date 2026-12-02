# Seguridad

## Reporte de vulnerabilidades

Reporte cualquier hallazgo de forma privada al responsable del repositorio (no abra un issue
público). Incluya pasos de reproducción e impacto. Se acusará recibo en un máximo de 3 días hábiles.

## Modelo de amenazas (resumen)

| Amenaza                                                | Control                                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Usuario de la empresa A accede a datos de la empresa B | RLS por `organization_id` en todas las tablas; FKs compuestas; 404 en servidor; pruebas automáticas de aislamiento |
| Escalamiento de privilegios dentro de una empresa      | Permisos por rol validados en servidor y en RLS; guardas: rol Propietario, roles de sistema, propia membresía      |
| Usuario externo (tercero) accede a datos internos      | `third_party_users` limita a su tercero; Storage limitado a su carpeta                                             |
| Manipulación de la auditoría                           | Sin políticas de escritura; trigger que bloquea UPDATE/DELETE incluso para roles privilegiados                     |
| Fuga de la clave service_role                          | Solo en servidor (`server-only`), sin prefijo `NEXT_PUBLIC_`, uso restringido a Auth Admin                         |
| Redirección abierta tras login                         | `safeRedirectPath()` solo permite rutas internas                                                                   |
| Enumeración de usuarios                                | Recuperación de contraseña con respuesta idéntica exista o no la cuenta                                            |
| XSS / clickjacking                                     | React escapa por defecto; CSP, `X-Frame-Options: DENY`, `frame-ancestors 'none'`                                   |
| Entrada maliciosa                                      | Validación Zod en cada Server Action + `check` en base de datos                                                    |
| Archivos maliciosos                                    | Bucket privado, tipos MIME permitidos y límite de 25 MB                                                            |

## Controles implementados

- **Autenticación**: Supabase Auth, cookies httpOnly mediante `@supabase/ssr`, refresco de sesión
  en middleware, `getUser()` (verificación contra Auth, no solo lectura del JWT).
- **Autorización en dos capas**: servidor (`getOrgContext`, `assertPermission`, `assertPlatformAdmin`)
  y base de datos (RLS + funciones `SECURITY DEFINER` con `search_path` vacío).
- **Mínimo privilegio**: registro público deshabilitado; altas solo por invitación; superadmins solo por SQL.
- **Auditoría**: cambios en organizaciones, configuración, módulos, roles, membresías, terceros y
  documentos; inicios de sesión, cambios de contraseña e invitaciones.
- **Cabeceras**: CSP, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; `X-Powered-By` desactivado.
- **Errores**: los mensajes al usuario nunca incluyen SQL ni trazas; el detalle va al log del servidor.

## Configuración obligatoria en producción

- [ ] Supabase: _Allow new users to sign up_ **desactivado**.
- [ ] Supabase: política de contraseñas (≥ 10, mayúsculas, minúsculas, dígitos) y protección de contraseñas filtradas.
- [ ] Supabase: Site URL y Redirect URLs limitadas al dominio de producción.
- [ ] Supabase: SMTP propio con SPF/DKIM configurados.
- [ ] Supabase: MFA disponible para superadministradores (roadmap: exigir `aal2` en `/admin`).
- [ ] Supabase: copias de seguridad / PITR según el plan contratado.
- [ ] Vercel: `SUPABASE_SERVICE_ROLE_KEY` solo en variables de servidor; nunca en el cliente.
- [ ] GitHub: repositorio privado, rama `main` protegida, Dependabot o `npm audit` periódico.
- [ ] Proyectos Supabase separados para Preview y Production.

## Reglas para desarrolladores

1. No desactive RLS ni cree políticas `using (true)` sobre datos de negocio.
2. No use `createAdminClient()` para leer o escribir datos de negocio.
3. No registre en logs contraseñas, tokens, claves ni documentos.
4. Toda tabla nueva con datos de clientes requiere pruebas en `rls_isolation.test.sql`.
5. Revise `npm audit` antes de cada versión.

## Pendientes conocidos

- MFA obligatorio para superadministradores y roles con `members.manage`.
- Limitación de intentos de inicio de sesión a nivel de aplicación (Supabase aplica límites propios).
- Escaneo antivirus de archivos subidos.
- CSP con _nonces_ en lugar de `'unsafe-inline'` para scripts.
- Política de retención y exportación de auditoría.
