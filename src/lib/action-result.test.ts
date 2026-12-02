import { z } from "zod";
import { formDataToObject, runAction } from "./action-result";
import { ForbiddenError } from "./errors";

const schema = z.object({ name: z.string().min(2, "Muy corto") });

describe("runAction", () => {
  it("devuelve errores por campo cuando la validación falla", async () => {
    const result = await runAction("test", schema, { name: "a" }, async () => "nunca");
    expect(result).toEqual({
      ok: false,
      error: "Revise los campos marcados.",
      fieldErrors: { name: ["Muy corto"] },
    });
  });

  it("devuelve los datos y el mensaje de éxito", async () => {
    const result = await runAction(
      "test",
      schema,
      { name: "Acme" },
      async ({ name }) => name.toUpperCase(),
      "Listo",
    );
    expect(result).toEqual({ ok: true, data: "ACME", message: "Listo" });
  });

  it("convierte excepciones en mensajes seguros y las registra", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runAction("test", schema, { name: "Acme" }, async () => {
      throw new ForbiddenError();
    });
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/permisos/) });
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });

  it("propaga las redirecciones de Next.js", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/x;307;",
    });
    await expect(
      runAction("test", schema, { name: "Acme" }, async () => {
        throw redirect;
      }),
    ).rejects.toBe(redirect);
  });
});

describe("formDataToObject", () => {
  it("ignora los campos internos de Server Actions", () => {
    const fd = new FormData();
    fd.set("name", "Acme");
    fd.set("$ACTION_ID_abc", "");
    expect(formDataToObject(fd)).toEqual({ name: "Acme" });
  });
});
