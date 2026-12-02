import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

export function Brand({
  href = "/",
  subtitle,
  logoUrl,
  className,
}: {
  href?: string;
  subtitle?: string;
  /** Logo de la empresa (portal empresarial); sin él se usa el ícono de la plataforma. */
  logoUrl?: string | null;
  className?: string;
}) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5", className)}>
      {logoUrl ? (
        <span className="flex size-8 items-center justify-center overflow-hidden rounded-md bg-white">
          {/* URL firmada y temporal: next/image no aporta aquí. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl} alt="" className="max-h-full max-w-full object-contain" />
        </span>
      ) : (
        <span className="bg-sidebar-primary flex size-8 items-center justify-center rounded-md text-white">
          <ShieldCheck className="size-5" aria-hidden />
        </span>
      )}
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-semibold tracking-tight text-white">{siteConfig.name}</span>
        {subtitle ? (
          <span className="text-sidebar-muted max-w-[11rem] truncate text-xs">{subtitle}</span>
        ) : null}
      </span>
    </Link>
  );
}
