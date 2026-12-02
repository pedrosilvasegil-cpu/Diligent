import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

const codeSchema = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z
      .string()
      .regex(/^[A-Za-z0-9._-]{1,20}$/, "Use hasta 20 letras, números, punto, guion o guion bajo")
      .nullable(),
  )
  .optional();

const nameSchema = z
  .string()
  .trim()
  .min(2, "Mínimo 2 caracteres")
  .max(120, "Máximo 120 caracteres");

const optionalUuid = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.uuid("Identificador no válido").nullable())
  .optional();

export const businessUnitSchema = z.object({
  name: nameSchema,
  code: codeSchema,
  description: optionalText(500),
});

export const updateBusinessUnitSchema = businessUnitSchema.extend({ id: z.uuid() });

export const areaSchema = z.object({
  kind: z.enum(["area", "department"], { error: "Seleccione el tipo" }),
  name: nameSchema,
  code: codeSchema,
  description: optionalText(500),
  businessUnitId: optionalUuid,
  parentId: optionalUuid,
});

export const updateAreaSchema = areaSchema.extend({ id: z.uuid() });

export const structureTargetSchema = z.object({
  entity: z.enum(["business_unit", "area"]),
  id: z.uuid(),
});

export const structureActiveSchema = structureTargetSchema.extend({
  active: z.enum(["true", "false"]).transform((v) => v === "true"),
});
