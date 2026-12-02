"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { idleState, type FormState } from "@/lib/action-result";
import type { ImportReport } from "../actions";

export function ImportForm({
  action,
}: {
  action: (prev: FormState<ImportReport>, formData: FormData) => Promise<FormState<ImportReport>>;
}) {
  const [state, formAction] = useActionState(action, idleState);
  const report = state?.ok ? state.data : null;
  return (
    <div className="space-y-6">
      <form action={formAction} className="space-y-4" noValidate>
        <FormMessage state={state} />
        <FormField
          id="imp-file"
          label="Archivo de Excel (.xlsx)"
          required
          hint="Máximo 1.000 filas y 5 MB"
          errors={fieldErrors(state, "file")}
        >
          <Input name="file" type="file" accept=".xlsx" required />
        </FormField>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="dryRun" defaultChecked className="size-4" />
          Solo validar (no guardar). Desmárquelo para importar las filas válidas.
        </label>
        <div className="flex justify-end">
          <SubmitButton pendingText="Procesando…">Procesar archivo</SubmitButton>
        </div>
      </form>
      {report ? (
        <div className="space-y-3">
          <p className="text-sm">
            {report.dryRun ? "Validación: " : "Importación: "}
            <strong>{report.total}</strong> filas · <strong>{report.imported}</strong> importadas ·{" "}
            <strong>{report.invalid}</strong> con errores · <strong>{report.duplicates}</strong>{" "}
            duplicadas
            {report.dryRun ? " (no se guardó nada)" : ""}
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fila</TableHead>
                <TableHead>Tercero</TableHead>
                <TableHead>Resultado</TableHead>
                <TableHead>Detalle</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.rows.map((r) => (
                <TableRow key={r.rowNumber}>
                  <TableCell>{r.rowNumber}</TableCell>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        r.status === "valid"
                          ? "success"
                          : r.status === "duplicate"
                            ? "warning"
                            : "destructive"
                      }
                    >
                      {r.status === "valid"
                        ? "Válida"
                        : r.status === "duplicate"
                          ? "Duplicada"
                          : "Con errores"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {r.errors.join(" ") || "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </div>
  );
}
