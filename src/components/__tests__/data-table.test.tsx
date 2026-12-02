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

describe("DataTable: filtros por columna", () => {
  it("filtra por el valor elegido y permite volver a todos", async () => {
    const cols: ColumnDef<Row>[] = [
      { accessorKey: "name", header: "Nombre" },
      { accessorKey: "country", header: "País", filterFn: "equalsString" },
    ];
    render(
      <DataTable
        columns={cols}
        data={data}
        pageSize={20}
        filters={[
          {
            columnId: "country",
            label: "País",
            options: [
              { value: "CO", label: "Colombia" },
              { value: "MX", label: "México" },
            ],
          },
        ]}
      />,
    );
    expect(screen.getByText("12 registros")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("País"), "CO");
    expect(screen.getByText("6 registros")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("País"), "");
    expect(screen.getByText("12 registros")).toBeInTheDocument();
  });

  it("ordena al hacer clic en el encabezado", async () => {
    render(<DataTable columns={columns} data={data.slice(0, 3)} />);
    await userEvent.click(screen.getByRole("button", { name: /Nombre/ }));
    await userEvent.click(screen.getByRole("button", { name: /Nombre/ }));
    expect(screen.getAllByRole("row")[1]).toHaveTextContent("Empresa 3");
  });
});
