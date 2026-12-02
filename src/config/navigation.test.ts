import { filterNavigation, organizationNavigation } from "./navigation";

describe("filterNavigation", () => {
  const sections = organizationNavigation("acme");
  const titles = (s: ReturnType<typeof filterNavigation>) =>
    s.flatMap((x) => x.items.map((i) => i.title));

  it("muestra solo opciones permitidas y de módulos activos", () => {
    const result = filterNavigation(sections, (p) => p === "third_parties.view", [
      "third_party_dd",
    ]);
    expect(titles(result)).toEqual(["Inicio", "Terceros"]);
  });

  it("oculta módulos no contratados aunque haya permiso", () => {
    const result = filterNavigation(sections, () => true, ["core"]);
    expect(titles(result)).not.toContain("Terceros");
    expect(titles(result)).toContain("Auditoría");
  });

  it("elimina secciones vacías", () => {
    const result = filterNavigation(sections, () => false, []);
    expect(result).toHaveLength(1);
  });
});

describe("menú dinámico por módulos y permisos", () => {
  const titles = (s: ReturnType<typeof filterNavigation>) =>
    s.flatMap((x) => x.items.map((i) => i.title));

  it("se genera desde el registro: el núcleo siempre, los demás solo si están activos", () => {
    const sections = organizationNavigation("acme");
    const withDd = filterNavigation(sections, () => true, ["core", "third_party_dd"]);
    const withoutDd = filterNavigation(sections, () => true, ["core"]);
    expect(titles(withDd)).toContain("Terceros");
    expect(titles(withoutDd)).not.toContain("Terceros");
    expect(titles(withoutDd)).toEqual(
      expect.arrayContaining(["Usuarios", "Roles y permisos", "Configuración"]),
    );
  });

  it("combina módulo activo y permiso del usuario", () => {
    const sections = organizationNavigation("acme");
    const onlyView = filterNavigation(sections, (p) => p === "third_parties.view", [
      "core",
      "third_party_dd",
    ]);
    expect(titles(onlyView)).toEqual(["Inicio", "Terceros"]);
  });

  it("no muestra módulos en desarrollo (sin menú ni activación)", () => {
    const all = filterNavigation(organizationNavigation("acme"), () => true, [
      "core",
      "third_party_dd",
      "questionnaires",
      "reports",
    ]);
    expect(titles(all)).not.toContain("Cuestionarios");
    expect(titles(all)).not.toContain("Reportes");
  });
});
