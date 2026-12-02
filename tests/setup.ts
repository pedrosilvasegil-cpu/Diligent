import "@testing-library/jest-dom/vitest";

// Los módulos marcados con "server-only" fallan fuera de un Server Component;
// en pruebas unitarias se sustituye por un módulo vacío.
vi.mock("server-only", () => ({}));
