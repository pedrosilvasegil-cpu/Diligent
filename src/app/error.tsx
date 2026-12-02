"use client";

import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 p-6 text-center">
      <TriangleAlert className="text-destructive size-10" aria-hidden />
      <h1 className="text-navy-900 text-xl font-semibold">Algo salió mal</h1>
      <p className="text-muted-foreground max-w-sm text-sm">
        No pudimos completar la solicitud. Si el problema persiste, comparta este código con
        soporte:
        <code className="bg-muted ml-1 rounded px-1.5 py-0.5 text-xs">
          {error.digest ?? "sin código"}
        </code>
      </p>
      <Button onClick={reset}>Reintentar</Button>
    </div>
  );
}
