import { LoginForm } from "./login-form";

export const metadata = { title: "Iniciar sesión" };

const LOGIN_ERRORS: Record<string, string> = {
  enlace: "El enlace no es válido o expiró.",
  "sesion-expirada": "Su sesión expiró por seguridad. Inicie sesión nuevamente.",
  "sesion-invalida": "No pudimos validar su sesión. Inicie sesión nuevamente.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-navy-900 text-2xl font-semibold tracking-tight">Iniciar sesión</h1>
        <p className="text-muted-foreground text-sm">
          Ingrese con la cuenta que le asignó su organización.
        </p>
      </div>
      <LoginForm next={next} linkError={LOGIN_ERRORS[error ?? ""]} />
    </div>
  );
}
