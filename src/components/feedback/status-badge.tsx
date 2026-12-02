import { Badge } from "@/components/ui/badge";
import type { Enums } from "@/types/database";

type Variant = React.ComponentProps<typeof Badge>["variant"];

const LABELS: Record<string, { label: string; variant: Variant }> = {
  // organization_status / membership_status
  active: { label: "Activo", variant: "success" },
  suspended: { label: "Suspendido", variant: "destructive" },
  invited: { label: "Invitado", variant: "warning" },
  disabled: { label: "Desactivado", variant: "secondary" },
  // account_status
  blocked: { label: "Bloqueado", variant: "destructive" },
  inactive: { label: "Inactivo", variant: "secondary" },
  // third_party_status
  draft: { label: "Borrador", variant: "secondary" },
  in_review: { label: "En revisión", variant: "warning" },
  approved: { label: "Aprobado", variant: "success" },
  rejected: { label: "Rechazado", variant: "destructive" },
  // risk_level
  low: { label: "Bajo", variant: "success" },
  medium: { label: "Medio", variant: "warning" },
  high: { label: "Alto", variant: "destructive" },
  critical: { label: "Crítico", variant: "destructive" },
};

type KnownStatus =
  | Enums<"organization_status">
  | Enums<"membership_status">
  | Enums<"account_status">
  | Enums<"third_party_status">
  | Enums<"risk_level">;

export function StatusBadge({ status }: { status: KnownStatus | null }) {
  if (!status) return <span className="text-muted-foreground">—</span>;
  const config = LABELS[status] ?? { label: status, variant: "outline" as Variant };
  return <Badge variant={config.variant}>{config.label}</Badge>;
}
