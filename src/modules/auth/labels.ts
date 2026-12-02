import type { Enums } from "@/types/database";

/** Etiquetas legibles de los eventos de autenticación (sin dependencias de servidor). */
export const AUTH_EVENT_LABELS: Record<Enums<"auth_event_type">, string> = {
  sign_in: "Inicio de sesión",
  sign_in_failed: "Intento de inicio de sesión fallido",
  sign_out: "Cierre de sesión",
  session_expired: "Sesión expirada",
  sessions_revoked: "Sesiones cerradas",
  lockout: "Cuenta bloqueada temporalmente",
  password_reset_requested: "Recuperación de contraseña solicitada",
  password_changed: "Contraseña cambiada",
  email_change_requested: "Cambio de correo solicitado",
  invitation_sent: "Invitación enviada",
  invitation_accepted: "Invitación aceptada",
  mfa_enrolled: "MFA activado",
  mfa_unenrolled: "MFA desactivado",
  mfa_verified: "Segundo factor verificado",
  mfa_failed: "Segundo factor incorrecto",
  mfa_reset: "MFA restablecido por un administrador",
  account_status_changed: "Estado de la cuenta modificado",
};

export function describeAuthEvent(type: string): string {
  return AUTH_EVENT_LABELS[type as Enums<"auth_event_type">] ?? type;
}

export const ACCOUNT_STATUS_LABELS: Record<Enums<"account_status">, string> = {
  invited: "Invitado",
  active: "Activo",
  blocked: "Bloqueado",
  inactive: "Inactivo",
};
