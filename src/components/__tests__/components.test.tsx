import { render, screen } from "@testing-library/react";
import { Inbox } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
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
