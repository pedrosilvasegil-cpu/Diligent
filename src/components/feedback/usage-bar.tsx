import { cn } from "@/lib/utils";

/** Barra de consumo frente a un límite. Sin límite (null) solo muestra el uso. */
export function UsageBar({
  label,
  usedLabel,
  limitLabel,
  ratio,
}: {
  label: string;
  usedLabel: string;
  limitLabel: string | null;
  /** 0–1+ ; null cuando no hay límite. */
  ratio: number | null;
}) {
  const percent = ratio === null ? 0 : Math.min(100, Math.round(ratio * 100));
  const over = ratio !== null && ratio >= 1;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-navy-900 font-medium tabular-nums">
          {usedLabel}
          {limitLabel ? ` / ${limitLabel}` : " · sin límite"}
        </span>
      </div>
      {ratio !== null ? (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="bg-muted h-2 overflow-hidden rounded-full"
        >
          <div
            className={cn("h-full rounded-full", over ? "bg-destructive" : "bg-primary")}
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
