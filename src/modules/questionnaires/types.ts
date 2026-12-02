import type { Enums } from "@/types/database";

export type QuestionType = Enums<"question_type">;

export const QUESTION_TYPES: Record<QuestionType, string> = {
  short_text: "Texto corto",
  long_text: "Texto largo",
  single_choice: "Selección única",
  multiple_choice: "Selección múltiple",
  dropdown: "Lista desplegable",
  yes_no: "Sí / No",
  number: "Numérico",
  date: "Fecha",
  email: "Correo electrónico",
  file: "Carga de archivos",
  shareholders_table: "Tabla de accionistas",
  representatives_table: "Tabla de representantes",
};

/** Tipos con opciones de respuesta (y, por tanto, calificables por respuesta). */
export const CHOICE_TYPES: readonly QuestionType[] = [
  "single_choice",
  "multiple_choice",
  "dropdown",
  "yes_no",
];
export const isChoiceType = (t: QuestionType) => CHOICE_TYPES.includes(t);

export const OPERATORS = {
  equals: "es igual a",
  not_equals: "es distinto de",
  in: "es alguno de (separe con comas)",
  not_in: "no es ninguno de (separe con comas)",
  gt: "es mayor que",
  lt: "es menor que",
  answered: "tiene respuesta",
  not_answered: "no tiene respuesta",
} as const;
export type Operator = keyof typeof OPERATORS;

export interface QuestionValidation {
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  minDate?: string;
  maxDate?: string;
  minSelections?: number;
  maxSelections?: number;
  minRows?: number;
  maxRows?: number;
}

export interface OptionDef {
  id: string;
  label: string;
  value: string;
  position: number;
  riskScore: number;
  isCritical: boolean;
  requiresDocument: boolean;
}

export interface QuestionDef {
  id: string;
  sectionId: string;
  type: QuestionType;
  title: string;
  description: string | null;
  required: boolean;
  position: number;
  category: string | null;
  isScored: boolean;
  weight: number;
  validation: QuestionValidation;
  requiresDocument: boolean;
  documentHint: string | null;
  condition: { questionId: string; operator: Operator; value: unknown } | null;
  options: OptionDef[];
}

export interface SectionDef {
  id: string;
  title: string;
  description: string | null;
  position: number;
}

export interface QuestionnaireDef {
  sections: SectionDef[];
  questions: QuestionDef[];
}
