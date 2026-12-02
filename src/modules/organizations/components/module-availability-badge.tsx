import { Badge } from "@/components/ui/badge";

const LABELS = {
  available: { label: "Disponible", variant: "success" },
  in_development: { label: "En desarrollo", variant: "warning" },
  disabled: { label: "Deshabilitado", variant: "secondary" },
} as const;

export function ModuleAvailabilityBadge({ availability }: { availability: keyof typeof LABELS }) {
  const { label, variant } = LABELS[availability];
  return <Badge variant={variant}>{label}</Badge>;
}
