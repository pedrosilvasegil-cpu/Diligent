import { render, screen } from "@testing-library/react";
import { Inbox } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { UsageBar } from "@/components/feedback/usage-bar";
import { StatusBadge } from "@/components/feedback/status-badge";
import { FormField } from "@/components/forms/form-field";
import { Input } from "@/components/ui/input";

describe("StatusBadge", () => {
  it("traduce estados al español", () => {
    render(<StatusBadge status="in_review" />);
    expect(screen.getByText("En revisión")).toBeInTheDocument();
  });
});

describe("EmptyState", () => {
  it("muestra título y descripción", () => {
    render(<EmptyState icon={Inbox} title="Sin datos" description="Nada que mostrar" />);
    expect(screen.getByText("Sin datos")).toBeInTheDocument();
    expect(screen.getByText("Nada que mostrar")).toBeInTheDocument();
  });
});

describe("FormField", () => {
  it("asocia etiqueta y errores al control de forma accesible", () => {
    render(
      <FormField id="email" label="Correo" errors={["Correo no válido"]}>
        <Input name="email" />
      </FormField>,
    );
    const input = screen.getByLabelText("Correo");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "email-error");
    expect(screen.getByText("Correo no válido")).toBeInTheDocument();
  });
});

describe("UsageBar", () => {
  it("muestra el consumo frente al límite y alerta al superarlo", () => {
    const { rerender } = render(
      <UsageBar label="Usuarios" usedLabel="3" limitLabel="10" ratio={0.3} />,
    );
    expect(screen.getByRole("progressbar", { name: "Usuarios" })).toHaveAttribute(
      "aria-valuenow",
      "30",
    );
    rerender(<UsageBar label="Usuarios" usedLabel="12" limitLabel="10" ratio={1.2} />);
    expect(screen.getByRole("progressbar", { name: "Usuarios" })).toHaveAttribute(
      "aria-valuenow",
      "100",
    );
  });

  it("sin límite no dibuja barra", () => {
    render(<UsageBar label="Almacenamiento" usedLabel="1 MB" limitLabel={null} ratio={null} />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText(/sin límite/)).toBeInTheDocument();
  });
});
