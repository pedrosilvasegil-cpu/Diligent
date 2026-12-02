import type { Json, Tables } from "@/types/database";
import type {
  Operator,
  OptionDef,
  QuestionDef,
  QuestionnaireDef,
  QuestionValidation,
  SectionDef,
} from "./types";

/** Convierte las filas de la base de datos en la definición que usa el motor. */
export function toDefinition(
  sections: Tables<"questionnaire_sections">[],
  questions: Tables<"questionnaire_questions">[],
  options: Tables<"questionnaire_options">[],
): QuestionnaireDef {
  const optionsByQuestion = new Map<string, OptionDef[]>();
  for (const o of [...options].sort((a, b) => a.position - b.position)) {
    const list = optionsByQuestion.get(o.question_id) ?? [];
    list.push({
      id: o.id,
      label: o.label,
      value: o.value,
      position: o.position,
      riskScore: Number(o.risk_score),
      isCritical: o.is_critical,
      requiresDocument: o.requires_document,
    });
    optionsByQuestion.set(o.question_id, list);
  }
  return {
    sections: sections
      .map((s): SectionDef => ({
        id: s.id,
        title: s.title,
        description: s.description,
        position: s.position,
      }))
      .sort((a, b) => a.position - b.position),
    questions: questions
      .map((q): QuestionDef => ({
        id: q.id,
        sectionId: q.section_id,
        type: q.type,
        title: q.title,
        description: q.description,
        required: q.required,
        position: q.position,
        category: q.category,
        isScored: q.is_scored,
        weight: Number(q.weight),
        validation: (q.validation ?? {}) as QuestionValidation,
        requiresDocument: q.requires_document,
        documentHint: q.document_hint,
        condition:
          q.visible_if_question_id && q.visible_if_operator
            ? {
                questionId: q.visible_if_question_id,
                operator: q.visible_if_operator as Operator,
                value: q.visible_if_value as Json,
              }
            : null,
        options: optionsByQuestion.get(q.id) ?? [],
      }))
      .sort((a, b) => a.position - b.position),
  };
}
