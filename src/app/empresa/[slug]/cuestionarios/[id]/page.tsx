import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/feedback/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ActionButton } from "@/components/forms/action-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getOrgContext, requireModule, requirePermission } from "@/lib/auth/session";
import { cn, formatDate } from "@/lib/utils";
import {
  addSection,
  archiveQuestionnaire,
  createDraftVersion,
  deleteQuestion,
  deleteQuestionnaire,
  deleteSection,
  discardDraft,
  duplicateQuestionnaire,
  moveItem,
  publishVersion,
  saveQuestion,
  updateQuestionnaire,
  updateSection,
  updateVersionNotes,
} from "@/modules/questionnaires/actions";
import { QuestionnairePreview } from "@/modules/questionnaires/components/preview";
import { QuestionForm } from "@/modules/questionnaires/components/question-form";
import {
  NotesForm,
  QuestionnaireForm,
  SectionForm,
} from "@/modules/questionnaires/components/simple-forms";
import { orderedQuestions } from "@/modules/questionnaires/engine";
import {
  getQuestionnaire,
  getVersionDefinition,
  listThirdPartyTypes,
  questionnaireStatus,
} from "@/modules/questionnaires/queries";
import { QUESTION_TYPES } from "@/modules/questionnaires/types";

export const metadata = { title: "Cuestionario" };

const TABS = [
  { key: "constructor", label: "Constructor" },
  { key: "vista-previa", label: "Vista previa" },
  { key: "versiones", label: "Versiones" },
] as const;
const VSTATUS = {
  draft: { label: "Borrador", variant: "secondary" },
  published: { label: "Publicada", variant: "success" },
  archived: { label: "Archivada", variant: "outline" },
} as const;

export default async function QuestionnaireDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ tab?: string; v?: string }>;
}) {
  const { slug, id } = await params;
  const { tab: rawTab, v } = await searchParams;
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "questionnaires");
  requirePermission(ctx, "questionnaires.view");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const questionnaire = await getQuestionnaire(ctx.organization.id, id);
  if (!questionnaire) notFound();

  const tab = TABS.some((t) => t.key === rawTab)
    ? (rawTab as (typeof TABS)[number]["key"])
    : "constructor";
  const can = (p: Parameters<typeof ctx.permissions.has>[0]) => ctx.permissions.has(p);
  // Versión mostrada: la pedida (si es de este cuestionario), el borrador, la publicada o la última.
  const versions = questionnaire.versions;
  const version =
    versions.find((x) => x.id === v) ??
    versions.find((x) => x.status === "draft") ??
    versions.find((x) => x.status === "published") ??
    versions[0];
  if (!version) notFound();
  const { definition, problems } = await getVersionDefinition(ctx.organization.id, version.id);
  const types = await listThirdPartyTypes(ctx.organization.id);
  const editable = version.status === "draft" && can("questionnaires.edit");
  const status = questionnaireStatus(versions.map((x) => x.status));
  const hasDraft = versions.some((x) => x.status === "draft");
  const href = (t: string) => `/empresa/${slug}/cuestionarios/${id}?tab=${t}&v=${version.id}`;
  const questions = orderedQuestions(definition);

  return (
    <>
      <PageHeader
        title={questionnaire.name}
        description={questionnaire.description ?? undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                status === "published" ? "success" : status === "archived" ? "outline" : "secondary"
              }
            >
              {status === "published"
                ? "Publicado"
                : status === "archived"
                  ? "Archivado"
                  : "Borrador"}
            </Badge>
            {can("questionnaires.create") ? (
              <ActionButton
                action={duplicateQuestionnaire.bind(null, slug, id)}
                label="Duplicar"
                pendingText="Duplicando…"
              />
            ) : null}
            {can("questionnaires.edit") && !hasDraft ? (
              <ActionButton
                action={createDraftVersion.bind(null, slug, id)}
                label="Nueva versión"
                pendingText="Creando…"
              />
            ) : null}
            {can("questionnaires.approve") && versions.some((x) => x.status === "published") ? (
              <ActionButton
                action={archiveQuestionnaire.bind(null, slug, id)}
                label="Archivar"
                variant="ghost"
              />
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Versión:</span>
        {versions.map((x) => (
          <Link
            key={x.id}
            href={`/empresa/${slug}/cuestionarios/${id}?tab=${tab}&v=${x.id}`}
            aria-current={x.id === version.id ? "true" : undefined}
            className={cn(
              "rounded-md border px-2 py-0.5",
              x.id === version.id && "bg-navy-900 border-navy-900 text-white",
            )}
          >
            v{x.version_number} · {VSTATUS[x.status].label}
          </Link>
        ))}
      </div>

      <nav className="flex gap-1 border-b" aria-label="Secciones del cuestionario">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={href(t.key)}
            aria-current={t.key === tab ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
              t.key === tab
                ? "border-navy-900 text-navy-900"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "constructor" ? (
        <div className="space-y-6">
          {version.status !== "draft" ? (
            <Alert>
              <AlertDescription>
                La versión {version.version_number} está{" "}
                {version.status === "published" ? "publicada" : "archivada"} y es inmutable.
                {can("questionnaires.edit") && !hasDraft
                  ? " Use «Nueva versión» para modificarla sin afectar las evaluaciones existentes."
                  : ""}
              </AlertDescription>
            </Alert>
          ) : null}

          {editable ? (
            <Card>
              <CardHeader>
                <CardTitle>Datos del cuestionario</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <QuestionnaireForm
                  action={updateQuestionnaire.bind(null, slug, id)}
                  types={types}
                  values={{
                    name: questionnaire.name,
                    description: questionnaire.description ?? "",
                    typeIds: questionnaire.typeIds,
                  }}
                  submitLabel="Guardar datos"
                />
                <NotesForm
                  action={updateVersionNotes.bind(null, slug, version.id)}
                  value={version.change_notes ?? ""}
                />
              </CardContent>
            </Card>
          ) : null}

          {definition.sections.map((section, si) => {
            const own = definition.questions.filter((q) => q.sectionId === section.id);
            return (
              <Card key={section.id}>
                <CardHeader className="flex-row items-start justify-between gap-2">
                  <div>
                    <CardTitle>
                      {si + 1}. {section.title}
                    </CardTitle>
                    {section.description ? (
                      <CardDescription>{section.description}</CardDescription>
                    ) : null}
                  </div>
                  {editable ? (
                    <div className="flex gap-1">
                      <ActionButton
                        action={moveItem.bind(null, slug, version.id, "section", section.id, "up")}
                        label={<ArrowUp />}
                        title="Subir sección"
                        variant="ghost"
                      />
                      <ActionButton
                        action={moveItem.bind(
                          null,
                          slug,
                          version.id,
                          "section",
                          section.id,
                          "down",
                        )}
                        label={<ArrowDown />}
                        title="Bajar sección"
                        variant="ghost"
                      />
                      {can("questionnaires.edit") ? (
                        <ActionButton
                          action={deleteSection.bind(null, slug, version.id, section.id)}
                          label={<Trash2 />}
                          title="Eliminar sección"
                          variant="ghost"
                        />
                      ) : null}
                    </div>
                  ) : null}
                </CardHeader>
                <CardContent className="space-y-3">
                  {editable ? (
                    <details className="rounded-md border p-3">
                      <summary className="cursor-pointer text-sm font-medium">
                        Editar sección
                      </summary>
                      <div className="mt-3">
                        <SectionForm
                          action={updateSection.bind(null, slug, version.id, section.id)}
                          values={{ title: section.title, description: section.description ?? "" }}
                          submitLabel="Guardar sección"
                        />
                      </div>
                    </details>
                  ) : null}
                  {own.length === 0 ? (
                    <p className="text-muted-foreground text-sm">Sin preguntas.</p>
                  ) : null}
                  {own.map((q, qi) => {
                    const idx = questions.findIndex((x) => x.id === q.id);
                    return (
                      <div key={q.id} className="rounded-md border p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <p className="text-sm font-medium">
                              {si + 1}.{qi + 1} {q.title}
                              {q.required ? <span className="text-destructive"> *</span> : null}
                            </p>
                            <div className="flex flex-wrap gap-1 text-xs">
                              <Badge variant="outline">{QUESTION_TYPES[q.type]}</Badge>
                              {q.isScored ? (
                                <Badge variant="secondary">Pondera {q.weight}</Badge>
                              ) : null}
                              {q.category ? <Badge variant="outline">{q.category}</Badge> : null}
                              {q.options.some((o) => o.isCritical) ? (
                                <Badge variant="destructive">Alerta crítica</Badge>
                              ) : null}
                              {q.requiresDocument || q.options.some((o) => o.requiresDocument) ? (
                                <Badge variant="warning">Requiere documento</Badge>
                              ) : null}
                              {q.condition ? <Badge variant="secondary">Condicional</Badge> : null}
                            </div>
                          </div>
                          {editable ? (
                            <div className="flex gap-1">
                              <ActionButton
                                action={moveItem.bind(
                                  null,
                                  slug,
                                  version.id,
                                  "question",
                                  q.id,
                                  "up",
                                )}
                                label={<ArrowUp />}
                                title="Subir pregunta"
                                variant="ghost"
                              />
                              <ActionButton
                                action={moveItem.bind(
                                  null,
                                  slug,
                                  version.id,
                                  "question",
                                  q.id,
                                  "down",
                                )}
                                label={<ArrowDown />}
                                title="Bajar pregunta"
                                variant="ghost"
                              />
                              <ActionButton
                                action={deleteQuestion.bind(null, slug, version.id, q.id)}
                                label={<Trash2 />}
                                title="Eliminar pregunta"
                                variant="ghost"
                              />
                            </div>
                          ) : null}
                        </div>
                        {editable ? (
                          <details className="mt-3">
                            <summary className="cursor-pointer text-sm font-medium">
                              Editar pregunta
                            </summary>
                            <div className="mt-3">
                              <QuestionForm
                                action={saveQuestion.bind(null, slug, version.id, q.id)}
                                sections={definition.sections}
                                sectionId={section.id}
                                question={q}
                                earlier={questions
                                  .slice(0, idx)
                                  .map((e) => ({ id: e.id, title: e.title }))}
                                submitLabel="Guardar pregunta"
                              />
                            </div>
                          </details>
                        ) : null}
                      </div>
                    );
                  })}
                  {editable ? (
                    <details className="rounded-md border border-dashed p-3">
                      <summary className="cursor-pointer text-sm font-medium">
                        Agregar pregunta
                      </summary>
                      <div className="mt-3">
                        <QuestionForm
                          action={saveQuestion.bind(null, slug, version.id, null)}
                          sections={definition.sections}
                          sectionId={section.id}
                          earlier={questions.map((e) => ({ id: e.id, title: e.title }))}
                          submitLabel="Agregar pregunta"
                        />
                      </div>
                    </details>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}

          {editable ? (
            <Card>
              <CardHeader>
                <CardTitle>Nueva sección</CardTitle>
              </CardHeader>
              <CardContent>
                <SectionForm
                  action={addSection.bind(null, slug, version.id)}
                  submitLabel="Agregar sección"
                />
              </CardContent>
            </Card>
          ) : null}

          {version.status === "draft" ? (
            <Card>
              <CardHeader>
                <CardTitle>Publicación</CardTitle>
                <CardDescription>
                  Al publicar, la versión queda inmutable y reemplaza a la publicada anterior.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {problems.length ? (
                  <Alert variant="destructive">
                    <AlertDescription>
                      <ul className="list-disc pl-4">
                        {problems.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    </AlertDescription>
                  </Alert>
                ) : (
                  <p className="text-sm">La versión está lista para publicarse.</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {can("questionnaires.approve") ? (
                    <ActionButton
                      action={publishVersion.bind(null, slug, version.id)}
                      label="Publicar versión"
                      variant="default"
                      size="default"
                      pendingText="Publicando…"
                    />
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      Publicar requiere el permiso de aprobar cuestionarios.
                    </p>
                  )}
                  {can("questionnaires.delete") && versions.length > 1 ? (
                    <ActionButton
                      action={discardDraft.bind(null, slug, version.id)}
                      label="Descartar borrador"
                      variant="ghost"
                      size="default"
                    />
                  ) : null}
                  {can("questionnaires.delete") && versions.every((x) => x.status === "draft") ? (
                    <ActionButton
                      action={deleteQuestionnaire.bind(null, slug, id)}
                      label="Eliminar cuestionario"
                      variant="ghost"
                      size="default"
                    />
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "vista-previa" ? (
        <QuestionnairePreview key={version.id} definition={definition} />
      ) : null}

      {tab === "versiones" ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Versión</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Publicada</TableHead>
              <TableHead>Archivada</TableHead>
              <TableHead>Notas</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {versions.map((x) => (
              <TableRow key={x.id}>
                <TableCell>
                  <Link
                    href={`/empresa/${slug}/cuestionarios/${id}?tab=constructor&v=${x.id}`}
                    className="font-medium hover:underline"
                  >
                    v{x.version_number}
                  </Link>
                </TableCell>
                <TableCell>
                  <Badge variant={VSTATUS[x.status].variant}>{VSTATUS[x.status].label}</Badge>
                </TableCell>
                <TableCell>{x.published_at ? formatDate(x.published_at) : "—"}</TableCell>
                <TableCell>{x.archived_at ? formatDate(x.archived_at) : "—"}</TableCell>
                <TableCell className="max-w-md text-sm">{x.change_notes ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </>
  );
}
