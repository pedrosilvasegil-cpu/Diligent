import { AppError, ForbiddenError, toUserMessage } from "./errors";

describe("toUserMessage", () => {
  it("respeta los mensajes de errores de dominio", () => {
    expect(toUserMessage(new AppError("Mensaje propio", "CONFLICT"))).toBe("Mensaje propio");
    expect(toUserMessage(new ForbiddenError())).toMatch(/permisos/);
  });

  it("traduce códigos de Postgres sin exponer detalles", () => {
    expect(
      toUserMessage({
        code: "23505",
        message: 'duplicate key value violates unique constraint "x"',
      }),
    ).toBe("Ya existe un registro con esos datos.");
    expect(
      toUserMessage({ code: "42501", message: "new row violates row-level security policy" }),
    ).toMatch(/permisos/);
  });

  it("muestra los mensajes en español de las guardas de base de datos", () => {
    expect(
      toUserMessage({
        code: "42501",
        message: "Solo un propietario puede gestionar el rol Propietario",
      }),
    ).toBe("Solo un propietario puede gestionar el rol Propietario");
  });

  it("oculta errores desconocidos", () => {
    expect(toUserMessage(new Error("SELECT * FROM secret"))).toBe(
      "Ocurrió un error inesperado. Intente nuevamente.",
    );
  });

  it("muestra los mensajes en español de las excepciones propias de la base de datos", () => {
    expect(
      toUserMessage({ code: "P0001", message: "No puede cambiar el estado de su propia cuenta" }),
    ).toBe("No puede cambiar el estado de su propia cuenta");
  });
});
