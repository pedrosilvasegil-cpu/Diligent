import { ShieldCheck } from "lucide-react";
import { siteConfig } from "@/config/site";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <section className="bg-navy-900 relative hidden flex-col justify-between overflow-hidden p-10 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="bg-sidebar-primary flex size-9 items-center justify-center rounded-md">
            <ShieldCheck className="size-5" />
          </span>
          <span className="text-lg font-semibold">{siteConfig.name}</span>
        </div>
        <div className="max-w-md space-y-4">
          <h2 className="text-3xl leading-tight font-semibold">
            Cumplimiento empresarial con trazabilidad completa.
          </h2>
          <p className="text-sidebar-foreground">
            Gestione la debida diligencia de sus terceros, centralice evidencias y conserve un
            registro de auditoría de cada decisión.
          </p>
        </div>
        <p className="text-sidebar-muted text-xs">
          © {new Date().getFullYear()} {siteConfig.name}
        </p>
        <div className="bg-sidebar-primary/20 pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full blur-3xl" />
      </section>
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="bg-navy-900 flex size-9 items-center justify-center rounded-md text-white">
              <ShieldCheck className="size-5" />
            </span>
            <span className="text-navy-900 text-lg font-semibold">{siteConfig.name}</span>
          </div>
          {children}
        </div>
      </section>
    </div>
  );
}
