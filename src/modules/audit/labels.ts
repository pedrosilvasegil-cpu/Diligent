/** Etiquetas legibles para eventos de auditoría (sin dependencias de servidor). */
const ACTION_LABELS: Record<string, string> = {
  insert: "Creación",
  update: "Modificación",
  delete: "Eliminación",
  sign_in: "Inicio de sesión",
  password_changed: "Cambio de contraseña",
  invited: "Invitación",
  exported: "Exportación",
  imported: "Importación",
  downloaded: "Descarga",
  activated: "Activación",
  deactivated: "Desactivación",
};

const ENTITY_LABELS: Record<string, string> = {
  organizations: "Organización",
  organization_settings: "Configuración",
  organization_modules: "Módulo",
  roles: "Rol",
  memberships: "Membresía",
  third_parties: "Tercero",
  third_party_users: "Usuario de tercero",
  third_party_types: "Tipo de tercero",
  third_party_related_people: "Persona vinculada",
  third_party_evaluations: "Evaluación",
  third_party_action_plans: "Plan de acción",
  documents: "Documento",
  questionnaires: "Cuestionario",
  questionnaire_versions: "Versión de cuestionario",
  questionnaire_sections: "Sección de cuestionario",
  questionnaire_questions: "Pregunta",
  questionnaire_options: "Opción de respuesta",
  questionnaire_assessments: "Evaluación con cuestionario",
  questionnaire_answers: "Respuesta",
  risk_methodology_versions: "Metodología de riesgo",
  risk_results: "Resultado de riesgo",
  business_units: "Unidad de negocio",
  areas: "Área o departamento",
  membership_business_units: "Unidad del usuario",
  audit: "Auditoría",
  members: "Usuarios",
  modules: "Módulo",
  auth: "Autenticación",
  user: "Usuario",
};

/** "memberships.update" → "Membresía · Modificación" */
export function describeAuditAction(action: string): string {
  const [entity = "", verb = ""] = action.split(".");
  return `${ENTITY_LABELS[entity] ?? entity} · ${ACTION_LABELS[verb] ?? verb}`;
}
