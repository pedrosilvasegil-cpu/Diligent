-- =============================================================================
-- 20261202000700_hardening_grants_indexes.sql
-- Endurecimiento detectado por los advisors de Supabase en un proyecto real:
--  · Las funciones SECURITY DEFINER eran invocables por RPC (/rest/v1/rpc) por
--    `anon` (y las de trigger también por `authenticated`). Se revoca.
--  · Índices para claves foráneas sin cobertura.
-- =============================================================================

-- Funciones de trigger: nadie las invoca por RPC.
revoke execute on function
  public.audit_row_change(), public.bootstrap_organization(), public.enforce_storage_limit(),
  public.enforce_user_limit(), public.guard_membership_change(), public.guard_organization_update(),
  public.handle_auth_user_email_change(), public.handle_new_auth_user(), public.release_primary_admin()
  from public, anon, authenticated;

-- Funciones de apoyo de RLS y RPC de la aplicación: solo usuarios autenticados.
revoke execute on function
  public.accept_pending_invitations(), public.access_ok(), public.account_is_active(),
  public.account_security_state(), public.can_access_document_path(text, boolean),
  public.has_org_permission(uuid, text), public.has_org_role(uuid, text), public.has_verified_mfa(),
  public.is_org_member(uuid), public.is_platform_admin(), public.is_platform_admin_account(),
  public.is_third_party_user(uuid), public.log_audit_event(uuid, text, text, text, jsonb),
  public.log_auth_event(public.auth_event_type, boolean, text, text, jsonb), public.mfa_ok(),
  public.my_org_permissions(uuid), public.org_mfa_ok(uuid),
  public.set_account_status(uuid, public.account_status, text),
  public.platform_dashboard(), public.platform_org_metrics()
  from public, anon;

grant execute on function
  public.accept_pending_invitations(), public.access_ok(), public.account_is_active(),
  public.account_security_state(), public.can_access_document_path(text, boolean),
  public.has_org_permission(uuid, text), public.has_org_role(uuid, text), public.has_verified_mfa(),
  public.is_org_member(uuid), public.is_platform_admin(), public.is_platform_admin_account(),
  public.is_third_party_user(uuid), public.log_audit_event(uuid, text, text, text, jsonb),
  public.log_auth_event(public.auth_event_type, boolean, text, text, jsonb), public.mfa_ok(),
  public.my_org_permissions(uuid), public.org_mfa_ok(uuid),
  public.set_account_status(uuid, public.account_status, text),
  public.platform_dashboard(), public.platform_org_metrics()
  to authenticated;

-- Índices para claves foráneas sin cobertura.
create index if not exists documents_tp_org_idx on public.documents (third_party_id, organization_id);
create index if not exists documents_uploaded_by_idx on public.documents (uploaded_by);
create index if not exists memberships_invited_by_idx on public.memberships (invited_by);
create index if not exists memberships_role_org_idx on public.memberships (role_id, organization_id);
create index if not exists organization_modules_module_idx on public.organization_modules (module_key);
create index if not exists organizations_created_by_idx on public.organizations (created_by);
create index if not exists organizations_primary_admin_idx on public.organizations (primary_admin_id);
create index if not exists profiles_status_changed_by_idx on public.profiles (status_changed_by);
create index if not exists third_parties_created_by_idx on public.third_parties (created_by);
create index if not exists third_party_users_tp_org_idx on public.third_party_users (third_party_id, organization_id);
