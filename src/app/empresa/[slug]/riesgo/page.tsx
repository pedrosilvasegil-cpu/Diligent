import { Activity } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/feedback/page-header";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getOrgContext, requireModule, requirePermission } from "@/lib/auth/session";
import { formatDate } from "@/lib/utils";
import { startRiskEvaluation } from "@/modules/risk/actions";
import { StartForm } from "@/modules/risk/components/start-form";
import { LevelBadge } from "@/modules/risk/components/result-view";
import { getPublishedMethodology, getRiskOverview, getStartOptions } from "@/modules/risk/queries";
import { asConfig } from "@/modules/risk/queries";

export const metadata = { title: "Evaluaciones de riesgo" };

export default async function RiskPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "risk_engine");
  requirePermission(ctx, "risk.view");
  const [overview, methodology, options] = await Promise.all([
    getRiskOverview(ctx.organization.id),
    getPublishedMethodology(ctx.organization.id),
    getStartOptions(ctx.organization.id),
  ]);
  const canEvaluate = ctx.permissions.has("third_parties.evaluate");

  return (
    <>
      <PageHeader
        title="Evaluaciones de riesgo"
        description="Calificación automática de la debida diligencia con la metodología de su empresa."
        actions={
          <Button asChild variant="outline">
            <Link href={`/empresa/${slug}/riesgo/metodologia`}>Metodología</Link>
          </Button>
        }
      />
      {!methodology ? (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          Aún no hay una metodología publicada. Configúrela en{" "}
          <Link className="underline" href={`/empresa/${slug}/riesgo/metodologia`}>
            Metodología
          </Link>{" "}
          antes de evaluar.
        </p>
      ) : null}
      {canEvaluate && methodology ? (
        <section className="mb-8 space-y-2">
          <h2 className="text-navy-900 font-semibold">Nueva evaluación</h2>
          <StartForm
            action={startRiskEvaluation.bind(null, slug)}
            thirdParties={options.thirdParties}
            questionnaires={options.questionnaires}
          />
        </section>
      ) : null}
      {overview.inProgress.length ? (
        <section className="mb-8 space-y-2">
          <h2 className="text-navy-900 font-semibold">En curso</h2>
          <ul className="text-sm">
            {overview.inProgress.map((a) => (
              <li key={a.id}>
                <Link className="underline" href={`/empresa/${slug}/riesgo/evaluaciones/${a.id}`}>
                  {overview.thirdPartyName.get(a.third_party_id) ?? "Tercero"} ·{" "}
                  {formatDate(a.created_at)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {overview.results.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="Aún no hay resultados"
          description="Inicie una evaluación para calcular el riesgo de un tercero."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tercero</TableHead>
              <TableHead>Puntaje</TableHead>
              <TableHead>Automático</TableHead>
              <TableHead>Aprobado</TableHead>
              <TableHead>Fecha</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {overview.results.map((r) => {
              const config = asConfig(r.config_snapshot);
              return (
                <TableRow key={r.id}>
                  <TableCell>
                    <Link
                      className="text-navy-900 font-medium hover:underline"
                      href={`/empresa/${slug}/riesgo/evaluaciones/${r.assessment_id}`}
                    >
                      {overview.thirdPartyName.get(r.third_party_id) ?? "Tercero"}
                    </Link>
                  </TableCell>
                  <TableCell>{r.auto_score}</TableCell>
                  <TableCell>
                    <LevelBadge config={config} level={r.auto_level} />
                  </TableCell>
                  <TableCell>
                    {r.approved_level ? (
                      <>
                        <LevelBadge config={config} level={r.approved_level} />
                        {r.adjusted ? <span className="ml-1 text-xs">ajustado</span> : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground text-xs">Pendiente</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">{formatDate(r.created_at)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </>
  );
}
