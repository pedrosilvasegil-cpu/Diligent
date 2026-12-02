"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { removeOrganizationLogo, uploadOrganizationLogo } from "../actions";

export function OrganizationLogoForm({ slug, logoUrl }: { slug: string; logoUrl: string | null }) {
  const [state, action] = useActionState(uploadOrganizationLogo.bind(null, slug), idleState);
  const [removeState, removeAction, removing] = useActionState(
    removeOrganizationLogo.bind(null, slug),
    idleState,
  );
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <div className="bg-muted/50 flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
        {logoUrl ? (
          // URL firmada y temporal: next/image no aporta aquí.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt="Logo de la empresa"
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <span className="text-muted-foreground text-xs">Sin logo</span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <FormMessage state={state} />
        <FormMessage state={removeState} />
        <form action={action} className="flex flex-wrap items-center gap-3">
          <Input
            name="logo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            required
            aria-label="Archivo del logo"
            className="max-w-xs"
          />
          <SubmitButton pendingText="Subiendo…">Subir logo</SubmitButton>
        </form>
        <p className="text-muted-foreground text-xs">PNG, JPG o WebP de hasta 2 MB.</p>
        {logoUrl ? (
          <form action={removeAction}>
            <Button variant="ghost" size="sm" disabled={removing}>
              Quitar logo
            </Button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
