import { requireUser } from "@/lib/auth/session";
import { UpdatePasswordForm } from "./update-password-form";

export const metadata = { title: "Definir contraseña" };

export default async function UpdatePasswordPage() {
  const user = await requireUser();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-navy-900 text-2xl font-semibold tracking-tight">Definir contraseña</h1>
        <p className="text-muted-foreground text-sm">Cuenta: {user.email}</p>
      </div>
      <UpdatePasswordForm />
    </div>
  );
}
