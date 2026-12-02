import {
  activationBlockers,
  activationOrder,
  deactivationBlockers,
  type CatalogEntry,
} from "./module-rules";

const catalog: CatalogEntry[] = [
  { key: "core", name: "Núcleo", is_core: true, availability: "available", dependencies: [] },
  {
    key: "dd",
    name: "Debida diligencia",
    is_core: false,
    availability: "available",
    dependencies: ["core"],
  },
  {
    key: "q",
    name: "Cuestionarios",
    is_core: false,
    availability: "available",
    dependencies: ["dd"],
  },
  {
    key: "r",
    name: "Reportes",
    is_core: false,
    availability: "in_development",
    dependencies: ["dd"],
  },
  { key: "old", name: "Retirado", is_core: false, availability: "disabled", dependencies: [] },
];
const ctx = (enabled: string[], allowInDevelopment = false) => ({
  catalog,
  enabled: new Set(enabled),
  allowInDevelopment,
});

describe("activación de módulos", () => {
  it("permite activar un módulo disponible cuya dependencia es el núcleo", () => {
    expect(activationBlockers("dd", ctx([]))).toEqual([]);
  });
  it("exige activar antes las dependencias", () => {
    expect(activationBlockers("q", ctx([]))).toEqual([
      "Requiere activar antes: Debida diligencia.",
    ]);
    expect(activationBlockers("q", ctx(["dd"]))).toEqual([]);
  });
  it("no activa módulos en desarrollo (producción) ni deshabilitados", () => {
    expect(activationBlockers("r", ctx(["dd"]))[0]).toMatch(/en desarrollo/);
    expect(activationBlockers("r", ctx(["dd"], true))).toEqual([]);
    expect(activationBlockers("old", ctx([]))[0]).toMatch(/deshabilitado/);
    expect(activationBlockers("nope", ctx([]))).toEqual(["El módulo no existe."]);
  });
});

describe("desactivación de módulos", () => {
  it("no desactiva el núcleo", () => {
    expect(deactivationBlockers("core", ctx(["core"]))[0]).toMatch(/núcleo/);
  });
  it("no desactiva un módulo del que depende otro activo", () => {
    expect(deactivationBlockers("dd", ctx(["dd", "q"]))[0]).toMatch(/Cuestionarios/);
    expect(deactivationBlockers("dd", ctx(["dd"]))).toEqual([]);
  });
});

describe("orden de activación", () => {
  it("respeta dependencias y detecta ciclos", () => {
    const order = activationOrder(catalog);
    expect(order.indexOf("core")).toBeLessThan(order.indexOf("dd"));
    expect(order.indexOf("dd")).toBeLessThan(order.indexOf("q"));
    const cyclic: CatalogEntry[] = [
      { key: "a", name: "A", is_core: false, availability: "available", dependencies: ["b"] },
      { key: "b", name: "B", is_core: false, availability: "available", dependencies: ["a"] },
    ];
    expect(() => activationOrder(cyclic)).toThrow(/circular/);
  });
});
