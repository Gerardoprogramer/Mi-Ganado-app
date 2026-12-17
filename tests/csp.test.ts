// La CSP vive en csp.ts y se copia a netlify.toml. Estas pruebas evitan que las dos copias
// se separen y que vuelva algo que la política bloquearía (estilos o scripts en línea).
import TOML from "../netlify.toml?raw";
import INDEX from "../index.html?raw";
import { expect, test } from "vitest";
import { CSP, cspCabecera, cspMeta } from "../csp";

const FUENTES = import.meta.glob<string>("../src/**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});

test("netlify.toml manda exactamente la CSP de csp.ts", () => {
  const m = /Content-Security-Policy = "([^"]+)"/.exec(TOML);
  expect(m?.[1]).toBe(cspCabecera);
});

test("la política no abre puertas: sin unsafe-*, sin comodines, default-src 'none'", () => {
  expect(cspCabecera).not.toMatch(/unsafe-|\*|data:|https?:/);
  expect(CSP[0]).toEqual(["default-src", "'none'"]);
  expect(cspCabecera).toContain("frame-ancestors 'none'");
});

test("el <meta> lleva lo mismo menos frame-ancestors (que en <meta> no funciona)", () => {
  expect(cspMeta).not.toContain("frame-ancestors");
  expect(cspMeta.split("; ").length).toBe(cspCabecera.split("; ").length - 1);
});

test("ni el código ni index.html usan estilos o scripts en línea", () => {
  const todos = { "index.html": INDEX, ...FUENTES };
  expect(Object.keys(todos).length).toBeGreaterThan(30);
  for (const [f, t] of Object.entries(todos)) {
    expect(t, f).not.toMatch(/\sstyle=["'\\]/);
    expect(t, f).not.toMatch(/\son[a-z]+=["'\\]/);
    expect(t, f).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  }
});
