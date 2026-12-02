import { notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/feedback/page-header";
import { Badge } from "@/components/ui/badge";
import { getOrgContext, requireModule, requirePermission } from "@/lib/auth/session";
import { formatDate } from "@/lib/utils";
import { getVersionDefinition } from "@/modules/questionnaires/queries";
import { approveRiskResult, submitRiskEvaluation } from "@/modules/risk/actions";
import { ApproveForm } from "@/modules/risk/components/approve-form";
import { EvaluationForm } from "@/modules/risk/components/evaluation-form";
import { LevelBadge, ResultDetail } from "@/modules/risk/components/result-view";
import { computeRisk } from "@/modules/risk/engine";
import { asConfig, getAssessment, getPublishedMethodology } from "@/modules/risk/queries";

export const metadata = { title: "Evaluación de riesgo" };

export default async function AssessmentPage({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}) {
  const { slug, id } = await params;
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "risk_engine");
  requirePermission(ctx, "risk.view");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getAssessment(ctx.organization.id, id);
  if (!data) notFound();
  const { assessment, thirdParty, result } = data;
  const { definition } = await getVersionDefinition(ctx.organization.id, assessment.version_id);
  const title = `${thirdParty.name} · ${data.questionnaireName} v${data.versionNumber}`;

  // Captura de respuestas
  if (!result) {
    const methodology = await getPublishedMethodology(ctx.organization.id);
    const canEvaluate = ctx.permissions.has("third_parties.evaluate");
    const initialAnswers = Object.fromEntries(
      data.answers.filter((a) => !a.not_applicable).map((a) => [a.question_id, a.value]),
    );
    return (
      <>
        <PageHeader
          title={title}
          description="Responda el cuestionario; el riesgo se calcula en el servidor."
        />
        {!methodology ? (
          <p className="text-sm">No hay una metodología publicada.</p>
        ) : !canEvaluate ? (
          <p className="text-sm">No tiene permiso para evaluar terceros.</p>
        ) : (
          <EvaluationForm
            action={submitRiskEvaluation.bind(null, slug, id)}
            definition={definition}
            initialAnswers={initialAnswers}
            initialNotApplicable={data.answers
              .filter((a) => a.not_applicable)
              .map((a) => a.question_id)}
            findings={asConfig(methodology.config).factors.findings.map((f) => ({
              key: f.key,
              name: f.name,
            }))}
          />
        )}
      </>
    );
  }

  // Resultado explicable
  const config = asConfig(result.config_snapshot);
  const inputs = result.inputs as unknown as {
    answers: Record<string, unknown>;
    notApplicable: string[];
    context: Parameters<typeof computeRisk>[0]["context"];
  };
  // Verificación independiente: se recalcula con la metodología y los insumos guardados.
  const recomputed = computeRisk(
    {
      definition,
      answers: inputs.answers,
      notApplicable: inputs.notApplicable,
      context: inputs.context,
    },
    config,
  );
  const verified =
    recomputed.status === "ok" &&
    recomputed.score === Number(result.auto_score) &&
    recomputed.level === result.auto_level;
  const detail = recomputed.status === "ok" ? recomputed : null;
  const canApprove = ctx.permissions.has("risk.approve") && !result.approved_at;

  return (
    <>
      <PageHeader
        title={title}
        description={`Calculado el ${formatDate(result.created_at)} con la metodología v${
          (await versionNumber(ctx.organization.id, result.methodology_version_id)) ?? "—"
        }.`}
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-3">
          <p className="text-muted-foreground text-xs">Puntaje automático</p>
          <p className="text-2xl font-semibold">{result.auto_score}</p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-muted-foreground text-xs">Nivel automático</p>
          <LevelBadge config={config} level={result.auto_level} />
        </div>
        <div className="rounded-md border p-3">
          <p className="text-muted-foreground text-xs">Calificación aprobada</p>
          {result.approved_level ? (
            <>
              <LevelBadge config={config} level={result.approved_level} />
              {result.adjusted ? (
                <Badge variant="warning" className="ml-1">
                  Ajustada
                </Badge>
              ) : null}
            </>
          ) : (
            <span className="text-sm">Pendiente de aprobación</span>
          )}
        </div>
      </div>
      {result.adjusted ? (
        <p className="mb-6 rounded-md border p-3 text-sm">
          <strong>Justificación del ajuste:</strong> {result.adjustment_justification}
        </p>
      ) : null}
      <p
        className={`mb-6 text-xs ${verified ? "text-muted-foreground" : "text-destructive font-medium"}`}
      >
        {verified
          ? "Verificación: al recalcular con la metodología e insumos guardados se obtiene el mismo resultado."
          : "Atención: al recalcular con la metodología e insumos guardados NO se obtiene el resultado almacenado. Escale al administrador."}
      </p>
      {detail ? <ResultDetail detail={detail} config={config} /> : null}
      {canApprove ? (
        <section className="mt-8 space-y-3 border-t pt-6">
          <h2 className="text-navy-900 font-semibold">Aprobación del oficial de cumplimiento</h2>
          <ApproveForm
            action={approveRiskResult.bind(null, slug, result.id)}
            levels={config.levels.map((l) => ({ key: l.key, name: l.name }))}
            autoLevel={result.auto_level}
          />
        </section>
      ) : null}
      <p className="mt-6 text-sm">
        <Link className="underline" href={`/empresa/${slug}/terceros/${thirdParty.id}`}>
          Ver tercero
        </Link>
      </p>
    </>
  );
}

async function versionNumber(organizationId: string, id: string) {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data } = await supabase
    .from("risk_methodology_versions")
    .select("version_number")
    .eq("organization_id", organizationId)
    .eq("id", id)
    .maybeSingle();
  return data?.version_number;
}
