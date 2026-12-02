import { PageHeader } from "@/components/feedback/page-header";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/forms/action-button";
import { getOrgContext, requireModule, requirePermission } from "@/lib/auth/session";
import { formatDate } from "@/lib/utils";
import {
  createMethodologyDraft,
  discardMethodologyDraft,
  publishMethodology,
  saveMethodologyDraft,
} from "@/modules/risk/actions";
import { formatMethodology, validateMethodology } from "@/modules/risk/config";
import { MethodologyForm } from "@/modules/risk/components/methodology-form";
import { asConfig, listMethodologyVersions } from "@/modules/risk/queries";

export const metadata = { title: "Metodología de riesgo" };

const STATUS = { draft: "Borrador", published: "Publicada", archived: "Archivada" } as const;

export default async function MethodologyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "risk_engine");
  requirePermission(ctx, "risk.view");
  const versions = await listMethodologyVersions(ctx.organization.id);
  const draft = versions.find((v) => v.status === "draft");
  const published = versions.find((v) => v.status === "published");
  const shown = draft ?? published;
  const canEdit = ctx.permissions.has("risk.edit");
  const canPublish = ctx.permissions.has("risk.admin");
  const issues = draft ? validateMethodology(asConfig(draft.config)) : null;

  return (
    <>
      <PageHeader
        title="Metodología de riesgo"
        description="Puntajes, ponderaciones, umbrales, factores y reglas de su empresa. Cada versión publicada es inmutable y cada evaluación conserva la que usó."
        actions={
          canEdit && !draft ? (
            <ActionButton
              action={createMethodologyDraft.bind(null, slug)}
              label={published ? "Nueva versión (borrador)" : "Crear metodología"}
              variant="default"
            />
          ) : undefined
        }
      />
      {!shown ? (
        <p className="text-muted-foreground text-sm">
          Aún no hay una metodología.{" "}
          {canEdit ? "Cree el primer borrador con los niveles Bajo, Medio y Alto." : ""}
        </p>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={draft ? "warning" : "success"}>
              v{shown.version_number} · {STATUS[shown.status]}
            </Badge>
            {published && draft ? (
              <span className="text-muted-foreground">
                Vigente: v{published.version_number}
                {published.published_at ? ` (${formatDate(published.published_at)})` : ""}
              </span>
            ) : null}
          </div>
          {issues?.errors.length ? (
            <ul className="border-destructive/40 list-disc rounded-md border p-3 pl-7 text-sm">
              {issues.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          ) : null}
          {issues?.warnings.length ? (
            <ul className="list-disc rounded-md border border-amber-300 bg-amber-50 p-3 pl-7 text-sm">
              {issues.warnings.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          ) : null}
          <MethodologyForm
            key={shown.id + shown.updated_at}
            action={saveMethodologyDraft.bind(null, slug)}
            fields={formatMethodology(asConfig(shown.config))}
            changeNotes={shown.change_notes}
            readOnly={!draft || !canEdit}
          />
          {draft && (canPublish || canEdit) ? (
            <div className="flex flex-wrap justify-end gap-2">
              {canEdit ? (
                <ActionButton
                  action={discardMethodologyDraft.bind(null, slug)}
                  label="Descartar borrador"
                  variant="outline"
                />
              ) : null}
              {canPublish ? (
                <ActionButton
                  action={publishMethodology.bind(null, slug)}
                  label="Publicar versión"
                  variant="default"
                  title="Guarde antes de publicar: se publica lo último guardado"
                />
              ) : null}
            </div>
          ) : null}
          <section className="space-y-1">
            <h2 className="text-navy-900 font-semibold">Historial de versiones</h2>
            <ul className="text-sm">
              {versions.map((v) => (
                <li key={v.id}>
                  v{v.version_number} · {STATUS[v.status]}
                  {v.published_at ? ` · publicada ${formatDate(v.published_at)}` : ""}
                  {v.change_notes ? ` · ${v.change_notes}` : ""}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
