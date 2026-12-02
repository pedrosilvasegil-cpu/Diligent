import { ShieldAlert } from "lucide-react";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAccessState } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/user";
import { signOut } from "@/modules/auth/actions";

export const metadata = { title: "Acceso restringido" };

const MESSAGES = {
  blocked: {
    title: "Cuenta bloqueada",
    text: "Su cuenta fue bloqueada por un administrador de la plataforma. Contacte a soporte para revisar su caso.",
  },
  inactive: {
    title: "Cuenta inactiva",
    text: "Su cuenta está inactiva. Solicite a su administrador que la reactive.",
  },
  invited: {
    title: "Invitación pendiente",
    text: "Aún no completó su invitación. Use el enlace del correo de invitación para definir su contraseña.",
  },
} as const;

export default async function AccessDeniedPage() {
  await requireUser();
  const state = await getAccessState();
  if (state.status === "active") redirect("/inicio");
  const message =
    MESSAGES[
      state.status === "blocked" || state.status === "inactive" || state.status === "invited"
        ? state.status
        : "blocked"
    ];

  return (
    <div className="bg-navy-900 flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="bg-destructive/10 text-destructive mb-2 flex size-10 items-center justify-center rounded-lg">
            <ShieldAlert className="size-5" />
          </div>
          <CardTitle>{message.title}</CardTitle>
          <CardDescription>{message.text}</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={signOut}>
            <Button type="submit" variant="navy">
              Cerrar sesión
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
