import { redirect } from "next/navigation";
import { getAccessState } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/user";
import { signOut } from "@/modules/auth/actions";
import { MfaChallengeForm } from "@/modules/auth/components/mfa-challenge-form";
import { safeRedirectPath } from "@/modules/auth/schemas";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Verificación en dos pasos" };

export default async function MfaVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  await requireUser();
  const state = await getAccessState();
  const destination = safeRedirectPath(next);

  if (state.status !== "active") redirect("/acceso-denegado");
  // Sin MFA o ya verificado: no hay nada que comprobar.
  if (!state.hasMfa || state.aal === "aal2") redirect(destination);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-navy-900 text-2xl font-semibold tracking-tight">
          Verificación en dos pasos
        </h1>
        <p className="text-muted-foreground text-sm">Confirme que es usted para continuar.</p>
      </div>
      <MfaChallengeForm next={destination} />
      <form action={signOut} className="text-center">
        <Button type="submit" variant="link" size="sm">
          Cancelar y cerrar sesión
        </Button>
      </form>
    </div>
  );
}
