import { Download } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/feedback/page-header";
import { StatusBadge } from "@/components/feedback/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { COUNTRIES } from "@/lib/countries";
import { cn, formatDate } from "@/lib/utils";
import { describeAuditAction } from "@/modules/audit/labels";
import {
  addActionPlan,
  addEvaluation,
  addRelatedPerson,
  changeThirdPartyStatus,
  deleteThirdPartyDocument,
  removeRelatedPerson,
  setActionPlanStatus,
  updateThirdParty,
  uploadThirdPartyDocument,
} from "@/modules/third-parties/actions";
import {
  ActionButton,
  ActionPlanForm,
  DocumentUploadForm,
  EvaluationForm,
  PlanStatusForm,
  RelatedPersonForm,
  StatusForm,
} from "@/modules/third-parties/components/detail-forms";
import { ThirdPartyForm } from "@/modules/third-parties/components/third-party-form";
import {
  getThirdParty,
  getThirdPartyHistory,
  getThirdPartyLookups,
  listActionPlans,
  listEvaluations,
  listRelatedPeople,
  listThirdPartyDocuments,
} from "@/modules/third-parties/queries";
import { PERSON_TYPES, RELATED_ROLES } from "@/modules/third-parties/schemas";

export const metadata = { title: "Ficha del tercero" };

const TABS = [
  { key: "general", label: "Información general" },
  { key: "evaluaciones", label: "Evaluaciones" },
  { key: "documentos", label: "Documentos" },
  { key: "personas", label: "Personas vinculadas" },
  { key: "planes", label: "Planes de acción" },
  { key: "historial", label: "Historial" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const STATUSES = [
  { value: "draft", label: "Borrador" },
  { value: "in_review", label: "En revisión" },
  { value: "approved", label: "Aprobado" },
  { value: "rejected", label: "Rechazado" },
  { value: "inactive", label: "Inactivo" },
];
const PLAN_LABEL: Record<string, string> = {
  open: "Abierto",
  in_progress: "En curso",
  completed: "Completado",
  cancelled: "Cancelado",
};

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm">{value || "—"}</dd>
    </div>
  );
}

export default async function ThirdPartyDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { slug, id } = await params;
  const { tab: rawTab } = await searchParams;
  const tab: TabKey = TABS.some((t) => t.key === rawTab) ? (rawTab as TabKey) : "general";
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "third_party_dd");
  requirePermission(ctx, "third_parties.view");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tp = await getThirdParty(ctx.organization.id, id);
  if (!tp) notFound();

  const can = (p: Parameters<typeof ctx.permissions.has>[0]) => ctx.permissions.has(p);
  const lookups = await getThirdPartyLookups(ctx.organization.id);
  const nameOf = (list: { id: string; name: string }[], x: string | null) =>
    x ? (list.find((i) => i.id === x)?.name ?? "—") : "—";
  const today = new Date().toISOString().slice(0, 10);
  const canChangeStatus =
    can("third_parties.edit") || can("third_parties.evaluate") || can("third_parties.approve");

  return (
    <>
      <PageHeader
        title={tp.name}
        description={`${nameOf(lookups.types, tp.type_id)} · ${PERSON_TYPES[tp.person_type]}${tp.tax_id ? ` · ${tp.tax_id}` : ""}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={tp.status} />
            <StatusBadge status={tp.risk_level} />
          </div>
        }
      />

      <nav className="flex flex-wrap gap-1 border-b" aria-label="Secciones de la ficha">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/empresa/${slug}/terceros/${id}?tab=${t.key}`}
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

      {tab === "general" ? <GeneralTab /> : null}
      {tab === "evaluaciones" ? await EvaluationsTab() : null}
      {tab === "documentos" ? await DocumentsTab() : null}
      {tab === "personas" ? await PeopleTab() : null}
      {tab === "planes" ? await PlansTab() : null}
      {tab === "historial" ? await HistoryTab() : null}
    </>
  );

  function GeneralTab() {
    const values = {
      personType: tp!.person_type,
      typeId: tp!.type_id,
      country: tp!.country ?? "",
      taxIdType: tp!.tax_id_type ?? "",
      taxId: tp!.tax_id ?? "",
      name: tp!.name,
      tradeName: tp!.trade_name ?? "",
      economicActivity: tp!.economic_activity ?? "",
      address: tp!.address ?? "",
      city: tp!.city ?? "",
      contactName: tp!.contact_name ?? "",
      contactEmail: tp!.contact_email ?? "",
      contactPhone: tp!.contact_phone ?? "",
      businessUnitId: tp!.business_unit_id ?? "",
      requestingAreaId: tp!.requesting_area_id ?? "",
      ownerMembershipId: tp!.owner_membership_id ?? "",
    };
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Resumen</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Estado" value={<StatusBadge status={tp!.status} />} />
              <Field
                label="Nivel de riesgo"
                value={tp!.risk_level ? <StatusBadge status={tp!.risk_level} /> : "Sin evaluar"}
              />
              <Field
                label="Última debida diligencia"
                value={tp!.last_due_diligence_at ? formatDate(tp!.last_due_diligence_at) : null}
              />
              <Field
                label="Vigencia"
                value={
                  tp!.due_diligence_valid_until
                    ? `${tp!.due_diligence_valid_until >= today ? "Vigente" : "Vencida"} · ${formatDate(tp!.due_diligence_valid_until)}`
                    : null
                }
              />
              <Field
                label="País"
                value={tp!.country ? (COUNTRIES[tp!.country] ?? tp!.country) : null}
              />
              <Field
                label="Unidad de negocio"
                value={nameOf(lookups.units, tp!.business_unit_id)}
              />
              <Field
                label="Área solicitante"
                value={nameOf(lookups.areas, tp!.requesting_area_id)}
              />
              <Field
                label="Responsable interno"
                value={nameOf(lookups.members, tp!.owner_membership_id)}
              />
            </dl>
            {canChangeStatus ? (
              <div className="mt-6">
                <StatusForm
                  action={changeThirdPartyStatus.bind(null, slug, id)}
                  current={tp!.status}
                  allowed={STATUSES}
                />
                <p className="text-muted-foreground mt-1 text-xs">
                  Aprobar, rechazar o reabrir requiere el permiso de aprobar; el riesgo y la
                  vigencia los define la última evaluación.
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>
        {can("third_parties.edit") ? (
          <Card>
            <CardHeader>
              <CardTitle>Datos del tercero</CardTitle>
            </CardHeader>
            <CardContent>
              <ThirdPartyForm
                action={updateThirdParty.bind(null, slug, id)}
                lookups={lookups}
                values={values}
                submitLabel="Guardar cambios"
              />
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="pt-6">
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Nombre comercial" value={tp!.trade_name} />
                <Field label="Actividad económica" value={tp!.economic_activity} />
                <Field
                  label="Dirección"
                  value={[tp!.address, tp!.city].filter(Boolean).join(", ")}
                />
                <Field label="Contacto" value={tp!.contact_name} />
                <Field label="Correo" value={tp!.contact_email} />
                <Field label="Teléfono" value={tp!.contact_phone} />
              </dl>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  async function EvaluationsTab() {
    const evaluations = await listEvaluations(ctx.organization.id, id);
    return (
      <div className="space-y-6">
        {can("third_parties.evaluate") ? (
          <Card>
            <CardHeader>
              <CardTitle>Registrar evaluación</CardTitle>
              <CardDescription>
                Define el nivel de riesgo y la vigencia de la debida diligencia.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <EvaluationForm action={addEvaluation.bind(null, slug, id)} today={today} />
            </CardContent>
          </Card>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Riesgo</TableHead>
              <TableHead>Vigente hasta</TableHead>
              <TableHead>Resumen</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {evaluations.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="text-muted-foreground">
                  Aún no hay evaluaciones.
                </TableCell>
              </TableRow>
            ) : (
              evaluations.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>{formatDate(e.evaluated_at)}</TableCell>
                  <TableCell>
                    <StatusBadge status={e.risk_level} />
                  </TableCell>
                  <TableCell>{formatDate(e.valid_until)}</TableCell>
                  <TableCell className="max-w-md text-sm whitespace-pre-wrap">
                    {e.summary ?? "—"}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    );
  }

  async function DocumentsTab() {
    const docs = await listThirdPartyDocuments(ctx.organization.id, id);
    return (
      <div className="space-y-6">
        {can("documents.create") ? (
          <Card>
            <CardHeader>
              <CardTitle>Cargar documento</CardTitle>
            </CardHeader>
            <CardContent>
              <DocumentUploadForm action={uploadThirdPartyDocument.bind(null, slug, id)} />
            </CardContent>
          </Card>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Archivo</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Tamaño</TableHead>
              <TableHead>Cargado</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {docs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  Aún no hay documentos.
                </TableCell>
              </TableRow>
            ) : (
              docs.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="font-medium">{d.file_name}</TableCell>
                  <TableCell>{d.doc_type ?? "—"}</TableCell>
                  <TableCell>{(d.size_bytes / 1024).toFixed(0)} KB</TableCell>
                  <TableCell>{formatDate(d.created_at)}</TableCell>
                  <TableCell className="space-x-2 text-right">
                    {can("documents.view") ? (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          href={`/empresa/${slug}/terceros/${id}/documentos/${d.id}`}
                          prefetch={false}
                        >
                          <Download /> Descargar
                        </Link>
                      </Button>
                    ) : null}
                    {can("documents.delete") ? (
                      <ActionButton
                        action={deleteThirdPartyDocument.bind(null, slug, id, d.id)}
                        label="Eliminar"
                        variant="ghost"
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    );
  }

  async function PeopleTab() {
    const people = await listRelatedPeople(ctx.organization.id, id);
    const total = people
      .filter((p) => p.role === "shareholder")
      .reduce((s, p) => s + Number(p.ownership_percentage ?? 0), 0);
    return (
      <div className="space-y-6">
        {can("third_parties.edit") ? (
          <Card>
            <CardHeader>
              <CardTitle>Vincular persona</CardTitle>
              <CardDescription>
                Puede registrar varios representantes legales, accionistas y beneficiarios finales.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <RelatedPersonForm action={addRelatedPerson.bind(null, slug, id)} />
            </CardContent>
          </Card>
        ) : null}
        <p className="text-muted-foreground text-sm">
          Participación accionaria registrada: {total.toFixed(2)} %
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>Documento</TableHead>
              <TableHead>Cargo</TableHead>
              <TableHead>Participación</TableHead>
              <TableHead>PEP</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-muted-foreground">
                  Aún no hay personas vinculadas.
                </TableCell>
              </TableRow>
            ) : (
              people.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.full_name}</TableCell>
                  <TableCell>{RELATED_ROLES[p.role]}</TableCell>
                  <TableCell>
                    {[p.document_type, p.document_number].filter(Boolean).join(" ") || "—"}
                  </TableCell>
                  <TableCell>{p.position ?? "—"}</TableCell>
                  <TableCell>
                    {p.ownership_percentage != null ? `${p.ownership_percentage} %` : "—"}
                  </TableCell>
                  <TableCell>{p.is_pep ? <Badge variant="warning">PEP</Badge> : "—"}</TableCell>
                  <TableCell className="text-right">
                    {can("third_parties.edit") ? (
                      <ActionButton
                        action={removeRelatedPerson.bind(null, slug, id, p.id)}
                        label="Quitar"
                        variant="ghost"
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    );
  }

  async function PlansTab() {
    const [plans, evaluations] = await Promise.all([
      listActionPlans(ctx.organization.id, id),
      listEvaluations(ctx.organization.id, id),
    ]);
    return (
      <div className="space-y-6">
        {can("third_parties.evaluate") ? (
          <Card>
            <CardHeader>
              <CardTitle>Nuevo plan de acción</CardTitle>
            </CardHeader>
            <CardContent>
              <ActionPlanForm
                action={addActionPlan.bind(null, slug, id)}
                members={lookups.members}
                evaluations={evaluations.map((e) => ({
                  id: e.id,
                  label: `${formatDate(e.evaluated_at)} · ${e.risk_level}`,
                }))}
              />
            </CardContent>
          </Card>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Acción</TableHead>
              <TableHead>Responsable</TableHead>
              <TableHead>Fecha límite</TableHead>
              <TableHead>Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {plans.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="text-muted-foreground">
                  Aún no hay planes de acción.
                </TableCell>
              </TableRow>
            ) : (
              plans.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="font-medium">{p.title}</div>
                    {p.description ? (
                      <div className="text-muted-foreground text-xs">{p.description}</div>
                    ) : null}
                  </TableCell>
                  <TableCell>{nameOf(lookups.members, p.owner_membership_id)}</TableCell>
                  <TableCell>{p.due_date ? formatDate(p.due_date) : "—"}</TableCell>
                  <TableCell>
                    {can("third_parties.evaluate") ? (
                      <PlanStatusForm
                        action={setActionPlanStatus.bind(null, slug, id, p.id)}
                        current={p.status}
                      />
                    ) : (
                      PLAN_LABEL[p.status]
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    );
  }

  async function HistoryTab() {
    const history = await getThirdPartyHistory(id);
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Fecha (UTC)</TableHead>
            <TableHead>Usuario</TableHead>
            <TableHead>Evento</TableHead>
            <TableHead>Entidad</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {history.length === 0 ? (
            <TableRow>
              <TableCell colSpan={4} className="text-muted-foreground">
                Sin movimientos.
              </TableCell>
            </TableRow>
          ) : (
            history.map((h) => (
              <TableRow key={h.id}>
                <TableCell className="text-xs whitespace-nowrap">
                  {new Date(h.created_at).toISOString().replace("T", " ").slice(0, 19)}
                </TableCell>
                <TableCell>{h.actor}</TableCell>
                <TableCell>{describeAuditAction(h.action)}</TableCell>
                <TableCell className="text-muted-foreground text-xs">{h.entity_type}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    );
  }
}
