"use client";

import { ShieldCheck, ShieldOff } from "lucide-react";
import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { formatDate } from "@/lib/utils";
import { enrollMfa, unenrollMfa, verifyMfaEnrollment } from "../security-actions";

export interface MfaFactorView {
  id: string;
  name: string;
  createdAt: string;
}

function EnrollFlow() {
  const [enrollState, enrollAction] = useActionState(enrollMfa, idleState);
  const [verifyState, verifyAction] = useActionState(verifyMfaEnrollment, idleState);
  const enrollment = enrollState?.ok ? enrollState.data : null;

  if (!enrollment) {
    return (
      <form action={enrollAction} className="space-y-3">
        <FormMessage state={enrollState} />
        <p className="text-muted-foreground text-sm">
          Proteja su cuenta con un código temporal generado por una aplicación como Google
          Authenticator, Microsoft Authenticator o 1Password.
        </p>
        <SubmitButton pendingText="Preparando…">Activar autenticación en dos pasos</SubmitButton>
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <ol className="text-muted-foreground list-decimal space-y-1 pl-5 text-sm">
        <li>Escanee el código QR con su aplicación de autenticación.</li>
        <li>Si no puede escanearlo, ingrese la clave manualmente.</li>
        <li>Escriba el código de 6 dígitos que muestra la aplicación.</li>
      </ol>
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL SVG generada por Supabase */}
        <img
          src={enrollment.qrCode}
          alt="Código QR para configurar la autenticación en dos pasos"
          className="size-44 rounded-lg border bg-white p-2"
        />
        <div className="space-y-1 text-sm">
          <p className="text-navy-900 font-medium">Clave manual</p>
          <code className="bg-muted block rounded px-2 py-1 text-xs break-all select-all">
            {enrollment.secret}
          </code>
          <p className="text-muted-foreground text-xs">
            Trátela como una contraseña: no la comparta.
          </p>
        </div>
      </div>
      <form action={verifyAction} className="space-y-3" noValidate>
        <FormMessage state={verifyState} />
        <input type="hidden" name="factorId" value={enrollment.factorId} />
        <div className="grid gap-3 sm:max-w-xs">
          <FormField
            id="enroll-code"
            label="Código de verificación"
            errors={fieldErrors(verifyState, "code")}
          >
            <Input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              required
            />
          </FormField>
          <SubmitButton pendingText="Verificando…">Confirmar y activar</SubmitButton>
        </div>
      </form>
    </div>
  );
}

function FactorRow({ factor, canRemove }: { factor: MfaFactorView; canRemove: boolean }) {
  const [state, action] = useActionState(unenrollMfa, idleState);
  return (
    <form
      action={action}
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
    >
      <input type="hidden" name="factorId" value={factor.id} />
      <div className="space-y-0.5">
        <p className="text-sm font-medium">{factor.name}</p>
        <p className="text-muted-foreground text-xs">Agregado el {formatDate(factor.createdAt)}</p>
      </div>
      <div className="flex items-center gap-3">
        <FormMessage state={state} />
        <SubmitButton variant="outline" size="sm" disabled={!canRemove} pendingText="Desactivando…">
          Desactivar
        </SubmitButton>
      </div>
    </form>
  );
}

export function MfaPanel({ factors, required }: { factors: MfaFactorView[]; required: boolean }) {
  const enabled = factors.length > 0;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        {enabled ? (
          <Badge variant="success">
            <ShieldCheck /> Activada
          </Badge>
        ) : (
          <Badge variant="warning">
            <ShieldOff /> No activada
          </Badge>
        )}
        {required ? <Badge variant="navy">Obligatoria para su cuenta</Badge> : null}
      </div>
      {enabled ? (
        <div className="space-y-3">
          {factors.map((factor) => (
            <FactorRow
              key={factor.id}
              factor={factor}
              canRemove={!required || factors.length > 1}
            />
          ))}
          {required ? (
            <Alert variant="info">
              <AlertDescription>
                Su rol u organización exigen MFA. Para cambiar de dispositivo, active primero el
                nuevo factor y luego desactive el anterior. Si perdió su dispositivo, solicite a un
                administrador de la plataforma que restablezca su segundo factor.
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      ) : (
        <EnrollFlow />
      )}
    </div>
  );
}
