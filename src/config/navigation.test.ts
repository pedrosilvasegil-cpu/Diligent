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
    const result = filterNavigation(sections, () => true, []);
    expect(titles(result)).not.toContain("Terceros");
    expect(titles(result)).toContain("Auditoría");
  });

  it("elimina secciones vacías", () => {
    const result = filterNavigation(sections, () => false, []);
    expect(result).toHaveLength(1);
  });
});
