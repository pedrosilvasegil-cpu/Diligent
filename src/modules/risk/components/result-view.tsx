import { Badge } from "@/components/ui/badge";
import type { RiskConfig } from "../config";
import type { RiskComputation } from "../engine";

type Ok = Extract<RiskComputation, { status: "ok" }>;

const MAP_VARIANT = {
  low: "success",
  medium: "warning",
  high: "destructive",
  critical: "destructive",
} as const;

export function LevelBadge({ config, level }: { config: RiskConfig; level: string | null }) {
  const def = config.levels.find((l) => l.key === level);
  if (!def) return <Badge variant="outline">—</Badge>;
  return <Badge variant={MAP_VARIANT[def.map]}>{def.name}</Badge>;
}

/** Resultado detallado: qué respuestas, factores y reglas determinaron la calificación. */
export function ResultDetail({ detail, config }: { detail: Ok; config: RiskConfig }) {
  const name = (k: string) => config.levels.find((l) => l.key === k)?.name ?? k;
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h3 className="text-navy-900 font-semibold">Explicación</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {detail.explanation.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ol>
        {detail.warnings.map((w, i) => (
          <p key={i} className="text-sm text-amber-700">
            ⚠ {w}
          </p>
        ))}
      </section>

      <section className="space-y-2">
        <h3 className="text-navy-900 font-semibold">Respuestas calificables</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr>
                <th className="py-1 pr-3">Pregunta</th>
                <th className="pr-3">Respuesta</th>
                <th className="pr-3">Puntaje</th>
                <th className="pr-3">Peso</th>
                <th>Aporte</th>
              </tr>
            </thead>
            <tbody>
              {detail.questions.map((q) => (
                <tr key={q.id} className="border-t align-top">
                  <td className="py-1.5 pr-3">
                    {q.title}
                    {q.category ? (
                      <span className="text-muted-foreground"> · {q.category}</span>
                    ) : null}
                  </td>
                  <td className="pr-3">{q.state === "answered" ? q.answer : q.note}</td>
                  <td className="pr-3">{q.score ?? "—"}</td>
                  <td className="pr-3">{q.effectiveWeight}</td>
                  <td>{q.counted ? q.contribution : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {detail.categories.length ? (
        <section className="space-y-1">
          <h3 className="text-navy-900 font-semibold">Categorías</h3>
          <ul className="text-sm">
            {detail.categories.map((c) => (
              <li key={c.name}>
                {c.name}: {c.score} (peso {c.weight})
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-1">
        <h3 className="text-navy-900 font-semibold">Factores de riesgo</h3>
        {detail.factors.length ? (
          <ul className="text-sm">
            {detail.factors.map((f) => (
              <li key={`${f.kind}-${f.key}`}>
                {f.label}: +{f.points}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">Ningún factor aplicó.</p>
        )}
      </section>

      <section className="space-y-1">
        <h3 className="text-navy-900 font-semibold">Reglas y alertas aplicadas</h3>
        {detail.rules.length ? (
          <ul className="text-sm">
            {detail.rules.map((r) => (
              <li key={r.id}>
                <strong>{r.name}</strong> → mínimo {name(r.level)}. {r.reason}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">Ninguna regla elevó el nivel.</p>
        )}
      </section>
    </div>
  );
}
