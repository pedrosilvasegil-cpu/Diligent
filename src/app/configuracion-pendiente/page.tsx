import { Settings2 } from "lucide-react";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isPlatformConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata = { title: "Configuración pendiente" };

/** Pantalla mostrada mientras faltan las variables de entorno de Supabase. */
export default function ConfigurationPendingPage() {
  if (isPlatformConfigured()) redirect("/inicio");
  return (
    <div className="bg-navy-900 flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="bg-accent text-primary mb-2 flex size-10 items-center justify-center rounded-lg">
            <Settings2 className="size-5" />
          </div>
          <CardTitle>Configuración pendiente</CardTitle>
          <CardDescription>
            La aplicación está desplegada, pero aún no está conectada a Supabase.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>
            Defina estas variables de entorno (en <code>.env.local</code> o en Vercel) y reinicie:
          </p>
          <ul className="list-disc space-y-1 pl-5 font-mono text-xs">
            <li>NEXT_PUBLIC_SUPABASE_URL</li>
            <li>NEXT_PUBLIC_SUPABASE_ANON_KEY</li>
            <li>SUPABASE_SERVICE_ROLE_KEY</li>
            <li>NEXT_PUBLIC_SITE_URL</li>
            <li>SESSION_SECRET (opcional; por defecto usa la service role key)</li>
          </ul>
          <p className="text-muted-foreground">Los pasos completos están en README.md.</p>
        </CardContent>
      </Card>
    </div>
  );
}
