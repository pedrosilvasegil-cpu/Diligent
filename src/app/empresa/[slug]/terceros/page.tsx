import { Download, FileSpreadsheet, Plus, Settings2, Users } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/feedback/page-header";
import { StatusBadge } from "@/components/feedback/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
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
import { formatDate } from "@/lib/utils";
import { getThirdPartyLookups, listThirdPartiesPage } from "@/modules/third-parties/queries";
import { parseFilters } from "@/modules/third-parties/schemas";

export const metadata = { title: "Terceros" };

export default async function ThirdPartiesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "third_party_dd");
  requirePermission(ctx, "third_parties.view");
  const raw = await searchParams;
  const filters = parseFilters(raw);
  const [{ rows, total, pageSize }, lookups] = await Promise.all([
    listThirdPartiesPage(ctx.organization.id, filters),
    getThirdPartyLookups(ctx.organization.id),
  ]);
  const name = (list: { id: string; name: string }[], id: string | null) =>
    id ? (list.find((x) => x.id === id)?.name ?? "—") : "—";
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const today = new Date().toISOString().slice(0, 10);

  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v && k !== "page") query.set(k, String(v));
  const qs = query.toString();
  const pageHref = (p: number) => `/empresa/${slug}/terceros?${qs ? `${qs}&` : ""}page=${p}`;
  const hasFilters = qs.length > 0;
  const can = (p: Parameters<typeof ctx.permissions.has>[0]) => ctx.permissions.has(p);

  return (
    <>
      <PageHeader
        title="Terceros"
        description="Proveedores, clientes, socios comerciales, intermediarios y otros terceros de la empresa."
        actions={
          <>
            {can("third_parties.admin") ? (
              <Button asChild variant="ghost">
                <Link href={`/empresa/${slug}/terceros/tipos`}>
                  <Settings2 /> Tipos
                </Link>
              </Button>
            ) : null}
            {can("third_parties.export") ? (
              <>
                <Button asChild variant="outline">
                  <Link
                    href={`/empresa/${slug}/terceros/exportar?${qs}&format=xlsx`}
                    prefetch={false}
                  >
                    <Download /> Excel
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link
                    href={`/empresa/${slug}/terceros/exportar?${qs}&format=csv`}
                    prefetch={false}
                  >
                    CSV
                  </Link>
                </Button>
              </>
            ) : null}
            {can("third_parties.create") ? (
              <>
                <Button asChild variant="outline">
                  <Link href={`/empresa/${slug}/terceros/importar`}>
                    <FileSpreadsheet /> Importar
                  </Link>
                </Button>
                <Button asChild>
                  <Link href={`/empresa/${slug}/terceros/nuevo`}>
                    <Plus /> Nuevo tercero
                  </Link>
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <Card>
        <CardContent className="pt-6">
          <form
            method="get"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            aria-label="Filtros"
          >
            <Input
              name="q"
              defaultValue={filters.q}
              placeholder="Buscar por nombre o documento…"
              aria-label="Buscar"
              className="lg:col-span-2"
            />
            <NativeSelect
              name="type"
              defaultValue={filters.type ?? ""}
              aria-label="Tipo de tercero"
            >
              <option value="">Todos los tipos</option>
              {lookups.types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect name="status" defaultValue={filters.status ?? ""} aria-label="Estado">
              <option value="">Todos los estados</option>
              <option value="draft">Borrador</option>
              <option value="in_review">En revisión</option>
              <option value="approved">Aprobado</option>
              <option value="rejected">Rechazado</option>
              <option value="inactive">Inactivo</option>
            </NativeSelect>
            <NativeSelect
              name="risk"
              defaultValue={filters.risk ?? ""}
              aria-label="Nivel de riesgo"
            >
              <option value="">Todo riesgo</option>
              <option value="low">Bajo</option>
              <option value="medium">Medio</option>
              <option value="high">Alto</option>
              <option value="critical">Crítico</option>
            </NativeSelect>
            <NativeSelect name="country" defaultValue={filters.country ?? ""} aria-label="País">
              <option value="">Todos los países</option>
              {Object.entries(COUNTRIES).map(([code, n]) => (
                <option key={code} value={code}>
                  {n}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              name="person"
              defaultValue={filters.person ?? ""}
              aria-label="Tipo de persona"
            >
              <option value="">Natural y jurídica</option>
              <option value="legal">Persona jurídica</option>
              <option value="natural">Persona natural</option>
            </NativeSelect>
            <NativeSelect
              name="dd"
              defaultValue={filters.dd ?? ""}
              aria-label="Vigencia de la debida diligencia"
            >
              <option value="">Cualquier vigencia</option>
              <option value="valid">Debida diligencia vigente</option>
              <option value="expired">Debida diligencia vencida</option>
              <option value="none">Sin debida diligencia</option>
            </NativeSelect>
            <NativeSelect
              name="unit"
              defaultValue={filters.unit ?? ""}
              aria-label="Unidad de negocio"
            >
              <option value="">Todas las unidades</option>
              {lookups.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              name="area"
              defaultValue={filters.area ?? ""}
              aria-label="Área solicitante"
            >
              <option value="">Todas las áreas</option>
              {lookups.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              name="owner"
              defaultValue={filters.owner ?? ""}
              aria-label="Responsable interno"
            >
              <option value="">Todos los responsables</option>
              {lookups.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </NativeSelect>
            <div className="flex gap-2">
              <Button type="submit">Filtrar</Button>
              {hasFilters ? (
                <Button asChild variant="ghost">
                  <Link href={`/empresa/${slug}/terceros`}>Limpiar</Link>
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      {rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title={
            hasFilters
              ? "Ningún tercero coincide con los filtros"
              : "Aún no hay terceros registrados"
          }
          description={
            hasFilters
              ? "Pruebe con otros criterios de búsqueda."
              : "Registre el primero o importe un archivo de Excel."
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tercero</TableHead>
              <TableHead>Documento</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>País</TableHead>
              <TableHead>Unidad / área</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Riesgo</TableHead>
              <TableHead>Debida diligencia</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((t) => (
              <TableRow key={t.id}>
                <TableCell>
                  <Link
                    href={`/empresa/${slug}/terceros/${t.id}`}
                    className="text-navy-900 font-medium hover:underline"
                  >
                    {t.name}
                  </Link>
                  {t.trade_name ? (
                    <div className="text-muted-foreground text-xs">{t.trade_name}</div>
                  ) : null}
                </TableCell>
                <TableCell>{t.tax_id ?? "—"}</TableCell>
                <TableCell>{name(lookups.types, t.type_id)}</TableCell>
                <TableCell>{t.country ?? "—"}</TableCell>
                <TableCell className="text-xs">
                  {name(lookups.units, t.business_unit_id)} /{" "}
                  {name(lookups.areas, t.requesting_area_id)}
                </TableCell>
                <TableCell>
                  <StatusBadge status={t.status} />
                </TableCell>
                <TableCell>
                  <StatusBadge status={t.risk_level} />
                </TableCell>
                <TableCell className="text-xs">
                  {t.due_diligence_valid_until
                    ? t.due_diligence_valid_until >= today
                      ? `Vigente hasta ${formatDate(t.due_diligence_valid_until)}`
                      : `Vencida el ${formatDate(t.due_diligence_valid_until)}`
                    : "Sin evaluar"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <nav className="flex items-center justify-between text-sm" aria-label="Paginación">
        <span className="text-muted-foreground">
          {total} terceros · página {filters.page} de {pages}
        </span>
        <div className="flex gap-2">
          {filters.page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={pageHref(filters.page - 1)}>Anterior</Link>
            </Button>
          ) : null}
          {filters.page < pages ? (
            <Button asChild variant="outline" size="sm">
              <Link href={pageHref(filters.page + 1)}>Siguiente</Link>
            </Button>
          ) : null}
        </div>
      </nav>
    </>
  );
}
