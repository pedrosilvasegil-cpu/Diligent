import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table/data-table";

type Row = { name: string; country: string };
const columns: ColumnDef<Row>[] = [
  { accessorKey: "name", header: "Nombre" },
  { accessorKey: "country", header: "País" },
];
const data: Row[] = Array.from({ length: 12 }, (_, i) => ({
  name: `Empresa ${i + 1}`,
  country: i % 2 ? "CO" : "MX",
}));

describe("DataTable", () => {
  it("pagina, busca y muestra el total", async () => {
    render(<DataTable columns={columns} data={data} pageSize={5} />);
    expect(screen.getByText("12 registros")).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 3")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Buscar…"), "Empresa 12");
    expect(screen.getByText("1 registro")).toBeInTheDocument();
    expect(screen.getByText("Empresa 12")).toBeInTheDocument();
  });

  it("muestra el mensaje vacío", () => {
    render(<DataTable columns={columns} data={[]} emptyMessage="Nada aquí" />);
    expect(screen.getByText("Nada aquí")).toBeInTheDocument();
  });
});
