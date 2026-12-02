import { RecoverForm } from "./recover-form";

export const metadata = { title: "Recuperar contraseña" };

export default function RecoverPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-navy-900 text-2xl font-semibold tracking-tight">
          Recuperar contraseña
        </h1>
        <p className="text-muted-foreground text-sm">
          Le enviaremos un enlace para definir una nueva contraseña.
        </p>
      </div>
      <RecoverForm />
    </div>
  );
}
