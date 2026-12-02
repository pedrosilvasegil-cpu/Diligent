import { isPublicPath } from "./middleware";

describe("isPublicPath", () => {
  it.each([
    ["/", true],
    ["/login", true],
    ["/auth/callback", true],
    ["/api/health", true],
    ["/admin", false],
    ["/empresa/acme", false],
    ["/loginx", false],
  ])("%s → %s", (path, expected) => {
    expect(isPublicPath(path)).toBe(expected);
  });
});
