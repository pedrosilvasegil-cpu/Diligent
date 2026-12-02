# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y
[Versionado Semántico](https://semver.org/lang/es/).

## [Sin publicar]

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
