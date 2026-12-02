import { ClipboardList, Plus } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/feedback/page-header";
import { Badge } from "@/components/ui/badge";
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
import { listQuestionnaires, listThirdPartyTypes } from "@/modules/questionnaires/queries";

export const metadata = { title: "Cuestionarios" };

const STATUS = {
  draft: { label: "Borrador", variant: "secondary" },
  published: { label: "Publicado", variant: "success" },
  archived: { label: "Archivado", variant: "outline" },
} as const;

export default async function QuestionnairesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "questionnaires");
  requirePermission(ctx, "questionnaires.view");
  const [items, types] = await Promise.all([
    listQuestionnaires(ctx.organization.id),
    listThirdPartyTypes(ctx.organization.id),
  ]);
  const typeName = new Map(types.map((t) => [t.id, t.name]));

  return (
    <>
      <PageHeader
        title="Cuestionarios de debida diligencia"
        description="Plantillas versionadas por tipo de tercero. Las versiones publicadas son inmutables."
        actions={
          ctx.permissions.has("questionnaires.create") ? (
            <Button asChild>
              <Link href={`/empresa/${slug}/cuestionarios/nuevo`}>
                <Plus /> Nuevo cuestionario
              </Link>
            </Button>
          ) : undefined
        }
      />
      {items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Aún no hay cuestionarios"
          description="Cree el primero para empezar a evaluar terceros."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cuestionario</TableHead>
              <TableHead>Aplica a</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Versión vigente</TableHead>
              <TableHead>Versiones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((q) => {
              const published = q.versions.find((v) => v.status === "published");
              const s = STATUS[q.status];
              return (
                <TableRow key={q.id}>
                  <TableCell>
                    <Link
                      href={`/empresa/${slug}/cuestionarios/${q.id}`}
                      className="text-navy-900 font-medium hover:underline"
                    >
                      {q.name}
                    </Link>
                    {q.description ? (
                      <div className="text-muted-foreground text-xs">{q.description}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-xs">
                    {q.typeIds.length
                      ? q.typeIds.map((id) => typeName.get(id) ?? "—").join(", ")
                      : "Todos los tipos"}
                  </TableCell>
                  <TableCell>
                    <Badge variant={s.variant}>{s.label}</Badge>
                    {q.versions.some((v) => v.status === "draft") ? (
                      <Badge variant="warning" className="ml-1">
                        Borrador abierto
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-xs">
                    {published
                      ? `v${published.version_number} · ${published.published_at ? formatDate(published.published_at) : ""}`
                      : "—"}
                  </TableCell>
                  <TableCell>{q.versions.length}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </>
  );
}
