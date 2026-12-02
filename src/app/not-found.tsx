import { SearchX } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <SearchX className="text-primary size-10" aria-hidden />
      <h1 className="text-navy-900 text-xl font-semibold">Página no encontrada</h1>
      <p className="text-muted-foreground max-w-sm text-sm">
        El recurso no existe o no tiene acceso a él.
      </p>
      <Button asChild>
        <Link href="/inicio">Volver al inicio</Link>
      </Button>
    </div>
  );
}
