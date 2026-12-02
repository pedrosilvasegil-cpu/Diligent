import type { Enums } from "@/types/database";
import { AUTH_EVENT_LABELS, describeAuthEvent } from "./labels";

describe("etiquetas de eventos de autenticación", () => {
  it("traduce todos los tipos de evento", () => {
    const types = Object.keys(AUTH_EVENT_LABELS) as Enums<"auth_event_type">[];
    expect(types).toHaveLength(17);
    types.forEach((type) => expect(describeAuthEvent(type)).not.toBe(type));
  });

  it("devuelve el valor original para tipos desconocidos", () => {
    expect(describeAuthEvent("futuro")).toBe("futuro");
  });
});
