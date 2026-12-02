/**
 * Metodología de riesgo por empresa (se guarda como JSON versionado e inmutable al publicar).
 * Este módulo es puro (sin servidor ni base de datos): lo usan el motor, las acciones y las pruebas.
 */
export const LEVEL_MAPS = {
  low: "Bajo",
  medium: "Medio",
  high: "Alto",
  critical: "Crítico",
} as const;
export type LevelMap = keyof typeof LEVEL_MAPS;

export interface RiskLevelDef {
  key: string;
  name: string;
  /** Puntaje mínimo (0-100) desde el que aplica el nivel. */
  min: number;
  /** Equivalencia con el nivel de riesgo del tercero (bajo, medio, alto, crítico). */
  map: LevelMap;
}

export type RuleCondition =
  | { type: "critical" }
  | { type: "score_gte"; value: number }
  | { type: "category_gte"; category: string; value: number }
  | { type: "factor"; kind: FactorKind; key: string };

export type FactorKind = "country" | "activity" | "type" | "finding";

export interface RiskRule {
  id: string;
  name: string;
  condition: RuleCondition;
  /** Nivel mínimo al que eleva la calificación automática. */
  level: string;
}

export interface RiskConfig {
  levels: RiskLevelDef[];
  category_weights: Record<string, number>;
  /** Respuesta «no aplica»: se excluye, cuenta como 0 o como el máximo. */
  na_policy: "exclude" | "zero" | "max";
  /** Pregunta calificable sin responder: se excluye, cuenta como máximo o se bloquea el cálculo. */
  missing_policy: "exclude" | "max" | "block";
  /** Proporción mínima (0-1) del peso calificable que debe estar respondida. */
  min_coverage: number;
  /** Tope de puntos que pueden sumar los factores de riesgo. */
  max_factor_points: number;
  /** Nivel al que escala una alerta crítica (null = solo se informa). */
  critical_min_level: string | null;
  factors: {
    country: { code: string; points: number }[];
    activity: { match: string; points: number }[];
    type: { key: string; points: number }[];
    findings: { key: string; name: string; points: number }[];
  };
  rules: RiskRule[];
  /** Vigencia (días) de la debida diligencia aprobada. */
  validity_days: number;
}

export const DEFAULT_CONFIG: RiskConfig = {
  levels: [
    { key: "low", name: "Bajo", min: 0, map: "low" },
    { key: "medium", name: "Medio", min: 34, map: "medium" },
    { key: "high", name: "Alto", min: 67, map: "high" },
  ],
  category_weights: {},
  na_policy: "exclude",
  missing_policy: "exclude",
  min_coverage: 0.6,
  max_factor_points: 30,
  critical_min_level: "high",
  factors: { country: [], activity: [], type: [], findings: [] },
  rules: [],
  validity_days: 365,
};

export interface ConfigIssues {
  errors: string[];
  warnings: string[];
}

const KEY = /^[a-z0-9_]{1,30}$/;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Validación completa de la metodología: ponderaciones, umbrales, factores y reglas contradictorias. */
export function validateMethodology(config: RiskConfig): ConfigIssues {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Niveles y umbrales
  const levels = config.levels ?? [];
  if (levels.length < 2 || levels.length > 6)
    errors.push("Debe haber entre 2 y 6 niveles de riesgo.");
  const keys = new Set<string>();
  levels.forEach((l, i) => {
    if (!KEY.test(l.key))
      errors.push(`Nivel ${i + 1}: la clave solo admite minúsculas, números y guion bajo.`);
    if (keys.has(l.key)) errors.push(`El nivel «${l.key}» está repetido.`);
    keys.add(l.key);
    if (!l.name?.trim()) errors.push(`Nivel ${i + 1}: falta el nombre.`);
    if (!finite(l.min) || l.min < 0 || l.min >= 100)
      errors.push(`Nivel «${l.name}»: el umbral debe estar entre 0 y 100.`);
    if (!(l.map in LEVEL_MAPS)) errors.push(`Nivel «${l.name}»: la equivalencia no es válida.`);
    const prev = levels[i - 1];
    if (prev && finite(l.min) && finite(prev.min) && l.min <= prev.min) {
      errors.push("Los umbrales deben ser estrictamente crecientes.");
    }
    if (prev && l.map in LEVEL_MAPS && prev.map in LEVEL_MAPS) {
      const order = Object.keys(LEVEL_MAPS);
      if (order.indexOf(l.map) < order.indexOf(prev.map))
        errors.push("Las equivalencias no pueden disminuir al subir de nivel.");
    }
  });
  if (levels[0] && levels[0].min !== 0) errors.push("El primer nivel debe comenzar en 0.");

  // Ponderaciones
  const weights = Object.entries(config.category_weights ?? {});
  for (const [category, w] of weights) {
    if (!finite(w) || w < 0 || w > 100)
      errors.push(`La ponderación de «${category}» debe estar entre 0 y 100.`);
  }
  if (weights.length > 0 && weights.every(([, w]) => w === 0)) {
    errors.push("Todas las categorías tienen ponderación 0: el puntaje no podría calcularse.");
  }

  if (!["exclude", "zero", "max"].includes(config.na_policy))
    errors.push("Política de «no aplica» no válida.");
  if (!["exclude", "max", "block"].includes(config.missing_policy))
    errors.push("Política de datos faltantes no válida.");
  if (!finite(config.min_coverage) || config.min_coverage < 0 || config.min_coverage > 1) {
    errors.push("La cobertura mínima debe estar entre 0 y 100 %.");
  }
  if (
    !finite(config.max_factor_points) ||
    config.max_factor_points < 0 ||
    config.max_factor_points > 100
  ) {
    errors.push("El tope de puntos de los factores debe estar entre 0 y 100.");
  }
  if (
    !Number.isInteger(config.validity_days) ||
    config.validity_days < 1 ||
    config.validity_days > 1825
  ) {
    errors.push("La vigencia debe estar entre 1 y 1.825 días.");
  }
  if (config.critical_min_level !== null && !keys.has(config.critical_min_level)) {
    errors.push("El nivel de las alertas críticas no existe.");
  }

  // Factores
  const f = config.factors;
  const checkPoints = (label: string, points: number) => {
    if (!finite(points) || points < 0 || points > 100)
      errors.push(`${label}: los puntos deben estar entre 0 y 100.`);
  };
  const dup = (label: string, list: string[]) => {
    if (new Set(list).size !== list.length) errors.push(`${label}: hay valores repetidos.`);
  };
  f.country.forEach((c) => {
    if (!/^[A-Z]{2}$/.test(c.code)) errors.push(`País «${c.code}»: use el código ISO de 2 letras.`);
    checkPoints(`País ${c.code}`, c.points);
  });
  dup(
    "Países",
    f.country.map((c) => c.code),
  );
  f.activity.forEach((a) => {
    if (a.match.trim().length < 3)
      errors.push("Actividad: escriba al menos 3 caracteres para coincidir.");
    checkPoints(`Actividad «${a.match}»`, a.points);
  });
  f.type.forEach((t) => checkPoints(`Tipo «${t.key}»`, t.points));
  dup(
    "Tipos de tercero",
    f.type.map((t) => t.key),
  );
  f.findings.forEach((h) => {
    if (!KEY.test(h.key))
      errors.push(`Hallazgo «${h.key}»: la clave solo admite minúsculas, números y guion bajo.`);
    checkPoints(`Hallazgo «${h.name}»`, h.points);
  });
  dup(
    "Hallazgos",
    f.findings.map((h) => h.key),
  );

  // Reglas: identificadores, niveles, condiciones y contradicciones
  const ids = new Set<string>();
  const byCondition = new Map<string, RiskRule>();
  for (const rule of config.rules) {
    if (!KEY.test(rule.id))
      errors.push(
        `Regla «${rule.id}»: el identificador solo admite minúsculas, números y guion bajo.`,
      );
    if (ids.has(rule.id)) errors.push(`La regla «${rule.id}» está repetida.`);
    ids.add(rule.id);
    if (!keys.has(rule.level))
      errors.push(`Regla «${rule.name}»: el nivel «${rule.level}» no existe.`);
    const c = rule.condition;
    if (c.type === "score_gte" && (!finite(c.value) || c.value < 0 || c.value > 100)) {
      errors.push(`Regla «${rule.name}»: el puntaje debe estar entre 0 y 100.`);
    }
    if (c.type === "category_gte") {
      if (!c.category.trim()) errors.push(`Regla «${rule.name}»: falta la categoría.`);
      if (!finite(c.value) || c.value < 0 || c.value > 100)
        errors.push(`Regla «${rule.name}»: el puntaje debe estar entre 0 y 100.`);
    }
    if (c.type === "factor") {
      const known =
        c.kind === "country"
          ? f.country.some((x) => x.code === c.key)
          : c.kind === "activity"
            ? f.activity.some((x) => x.match === c.key)
            : c.kind === "type"
              ? f.type.some((x) => x.key === c.key)
              : f.findings.some((x) => x.key === c.key);
      if (!known)
        errors.push(`Regla «${rule.name}»: el factor ${c.kind} «${c.key}» no está definido.`);
    }
    const fingerprint = JSON.stringify(c);
    const other = byCondition.get(fingerprint);
    if (other && other.level !== rule.level) {
      errors.push(
        `Reglas contradictorias: «${other.name}» y «${rule.name}» tienen la misma condición pero elevan a niveles distintos.`,
      );
    }
    byCondition.set(fingerprint, rule);
    // Una regla que no supera el nivel que ya da su propio umbral nunca cambia nada.
    if (c.type === "score_gte" && keys.has(rule.level)) {
      const own = [...levels].reverse().find((l) => l.min <= c.value);
      if (
        own &&
        levels.findIndex((l) => l.key === rule.level) <= levels.findIndex((l) => l.key === own.key)
      ) {
        warnings.push(
          `La regla «${rule.name}» no tiene efecto: el puntaje ya produce ese nivel o uno superior.`,
        );
      }
    }
  }
  if (config.critical_min_level === null)
    warnings.push("Las alertas críticas solo se informan: no elevan el nivel de riesgo.");
  return { errors, warnings };
}

export function levelIndex(config: Pick<RiskConfig, "levels">, key: string): number {
  return config.levels.findIndex((l) => l.key === key);
}

/** Nivel que corresponde a un puntaje según los umbrales (mismo criterio que risk_level_for_score en SQL). */
export function levelForScore(config: Pick<RiskConfig, "levels">, score: number): RiskLevelDef {
  let chosen = config.levels[0] as RiskLevelDef;
  for (const level of config.levels) if (level.min <= score) chosen = level;
  return chosen;
}

// Formato de texto de los formularios (una línea por elemento, columnas separadas por «|») -----------
const cols = (line: string) => line.split("|").map((c) => c.trim());
const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
const num = (v: string | undefined) =>
  v === undefined || v === "" ? NaN : Number(v.replace(",", "."));

export interface MethodologyFields {
  levels: string;
  categories: string;
  countries: string;
  activities: string;
  types: string;
  findings: string;
  rules: string;
  naPolicy: string;
  missingPolicy: string;
  minCoverage: string;
  maxFactorPoints: string;
  criticalMinLevel: string;
  validityDays: string;
}

/** Convierte los campos del formulario en la metodología; devuelve los errores de formato. */
export function parseMethodology(fields: MethodologyFields): {
  config: RiskConfig;
  errors: string[];
} {
  const errors: string[] = [];
  const levels: RiskLevelDef[] = lines(fields.levels).map((l, i) => {
    const [key = "", name = "", min = "", map = ""] = cols(l);
    if (!min || !Number.isFinite(num(min)))
      errors.push(`Niveles, línea ${i + 1}: el umbral debe ser un número.`);
    return { key: key.toLowerCase(), name, min: num(min), map: map.toLowerCase() as LevelMap };
  });
  const category_weights: Record<string, number> = {};
  lines(fields.categories).forEach((l, i) => {
    const [name = "", w = ""] = cols(l);
    if (!name || !Number.isFinite(num(w)))
      errors.push(`Categorías, línea ${i + 1}: use «Categoría | peso».`);
    else if (name in category_weights) errors.push(`Categorías: «${name}» está repetida.`);
    else category_weights[name] = num(w);
  });
  const points = (label: string, i: number, v: string | undefined) => {
    if (!Number.isFinite(num(v)))
      errors.push(`${label}, línea ${i + 1}: los puntos deben ser un número.`);
    return num(v);
  };
  const country = lines(fields.countries).map((l, i) => {
    const [code = "", p] = cols(l);
    return { code: code.toUpperCase(), points: points("Países", i, p) };
  });
  const activity = lines(fields.activities).map((l, i) => {
    const [match = "", p] = cols(l);
    return { match, points: points("Actividades", i, p) };
  });
  const type = lines(fields.types).map((l, i) => {
    const [key = "", p] = cols(l);
    return { key, points: points("Tipos", i, p) };
  });
  const findings = lines(fields.findings).map((l, i) => {
    const [key = "", name = "", p] = cols(l);
    return { key: key.toLowerCase(), name, points: points("Hallazgos", i, p) };
  });
  const rules: RiskRule[] = [];
  lines(fields.rules).forEach((l, i) => {
    const [id = "", name = "", cond = "", level = ""] = cols(l);
    const condition = parseCondition(cond);
    if (!condition) {
      errors.push(`Reglas, línea ${i + 1}: condición no reconocida («${cond}»).`);
      return;
    }
    rules.push({ id: id.toLowerCase(), name, condition, level: level.toLowerCase() });
  });
  const pct = num(fields.minCoverage);
  const config: RiskConfig = {
    levels,
    category_weights,
    na_policy: fields.naPolicy as RiskConfig["na_policy"],
    missing_policy: fields.missingPolicy as RiskConfig["missing_policy"],
    min_coverage: Number.isFinite(pct) ? pct / 100 : NaN,
    max_factor_points: num(fields.maxFactorPoints),
    critical_min_level: fields.criticalMinLevel ? fields.criticalMinLevel : null,
    factors: { country, activity, type, findings },
    rules,
    validity_days: Math.trunc(num(fields.validityDays)),
  };
  return { config, errors };
}

/** Sintaxis: `critical`, `score>=80`, `category:Integridad>=70`, `factor:country=PE`, `finding=pep`. */
export function parseCondition(text: string): RuleCondition | null {
  const t = text.trim();
  if (t.toLowerCase() === "critical" || t.toLowerCase() === "critica") return { type: "critical" };
  let m = /^score\s*>=\s*([\d.,]+)$/i.exec(t);
  if (m) return { type: "score_gte", value: num(m[1]) };
  m = /^category:(.+?)\s*>=\s*([\d.,]+)$/i.exec(t);
  if (m) return { type: "category_gte", category: (m[1] ?? "").trim(), value: num(m[2]) };
  m = /^factor:(country|activity|type|finding)\s*=\s*(.+)$/i.exec(t);
  if (m)
    return {
      type: "factor",
      kind: (m[1] ?? "").toLowerCase() as FactorKind,
      key: normalizeKey((m[1] ?? "").toLowerCase() as FactorKind, (m[2] ?? "").trim()),
    };
  m = /^finding\s*=\s*(.+)$/i.exec(t);
  if (m) return { type: "factor", kind: "finding", key: (m[1] ?? "").trim().toLowerCase() };
  return null;
}
const normalizeKey = (kind: FactorKind, key: string) =>
  kind === "country" ? key.toUpperCase() : kind === "finding" ? key.toLowerCase() : key;

export function formatCondition(c: RuleCondition): string {
  switch (c.type) {
    case "critical":
      return "critical";
    case "score_gte":
      return `score>=${c.value}`;
    case "category_gte":
      return `category:${c.category}>=${c.value}`;
    case "factor":
      return `factor:${c.kind}=${c.key}`;
  }
}

export function formatMethodology(config: RiskConfig): MethodologyFields {
  const join = (rows: (string | number)[][]) => rows.map((r) => r.join(" | ")).join("\n");
  return {
    levels: join(config.levels.map((l) => [l.key, l.name, l.min, l.map])),
    categories: join(Object.entries(config.category_weights)),
    countries: join(config.factors.country.map((c) => [c.code, c.points])),
    activities: join(config.factors.activity.map((a) => [a.match, a.points])),
    types: join(config.factors.type.map((t) => [t.key, t.points])),
    findings: join(config.factors.findings.map((h) => [h.key, h.name, h.points])),
    rules: join(config.rules.map((r) => [r.id, r.name, formatCondition(r.condition), r.level])),
    naPolicy: config.na_policy,
    missingPolicy: config.missing_policy,
    minCoverage: String(Math.round(config.min_coverage * 100)),
    maxFactorPoints: String(config.max_factor_points),
    criticalMinLevel: config.critical_min_level ?? "",
    validityDays: String(config.validity_days),
  };
}
