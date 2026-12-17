// Teclado sobre las hojas: en iPhone la hoja se pone en la parte visible (visualViewport) solo si
// los números tienen sentido; si no, queda el plan B (altura máxima y desplazable). En Android lo
// resuelve interactive-widget=resizes-content.
import { expect, test } from "vitest";
import { zonaVisible, escribe, MIN_TECLADO, AJUSTE_TECLADO } from "../src/ui/teclado";
import APP from "../src/styles/app.css?raw";
import INDEX from "../index.html?raw";

test("teclado de iPhone abierto: la hoja va en la parte visible", () => {
  expect(zonaVisible(844, { height: 508, offsetTop: 0 })).toEqual({ arriba: 0, alto: 508 });
  expect(zonaVisible(844, { height: 508.4, offsetTop: 120.6 })).toEqual({ arriba: 121, alto: 508 }); // Safari movió la página
});

test("sin teclado o con números raros no se toca nada (plan B)", () => {
  expect(zonaVisible(844, null)).toBeNull(); // sin visualViewport
  expect(zonaVisible(844, { height: 844, offsetTop: 0 })).toBeNull(); // sin teclado
  expect(zonaVisible(844, { height: 844 - MIN_TECLADO + 1, offsetTop: 0 })).toBeNull(); // barra del navegador
  expect(zonaVisible(400, { height: 400, offsetTop: 0 })).toBeNull(); // Android: la página ya se achicó
  expect(zonaVisible(844, { height: 100, offsetTop: 0 })).toBeNull(); // demasiado chico
  expect(zonaVisible(844, { height: 500, offsetTop: -10 })).toBeNull();
  expect(zonaVisible(844, { height: 500, offsetTop: 400 })).toBeNull(); // se sale de la pantalla
  expect(zonaVisible(844, { height: NaN, offsetTop: 0 })).toBeNull();
  expect(zonaVisible(0, { height: 500, offsetTop: 0 })).toBeNull();
});

test("qué campos abren el teclado", () => {
  for (const t of ["text", "number", "search", "date", "tel", ""])
    expect(escribe({ tagName: "INPUT", type: t }), t).toBe(true);
  for (const t of ["button", "checkbox", "file", "submit", "radio"])
    expect(escribe({ tagName: "INPUT", type: t }), t).toBe(false);
  expect(escribe({ tagName: "TEXTAREA" })).toBe(true);
  expect(escribe({ tagName: "SELECT" })).toBe(true);
  expect(escribe({ tagName: "BUTTON" })).toBe(false);
  expect(escribe({ tagName: "DIV", isContentEditable: true })).toBe(true);
  expect(escribe(null)).toBe(false);
});

test("CSS: plan B siempre (92 % y desplazable), ajuste solo con la clase teclado, y nada flotando al escribir", () => {
  expect(APP).toMatch(/\.sheet\{[^}]*max-height:92vh;max-height:92dvh;overflow:auto/);
  expect(APP).toContain(
    "html.teclado .overlay{top:var(--vv-arriba);bottom:auto;height:var(--vv-alto)}",
  );
  expect(APP).toContain("html.teclado .sheet{max-height:calc(var(--vv-alto) - 8px)}");
  expect(APP).toContain(
    "body.escribiendo .tabs,body.escribiendo .fab,body.escribiendo .aviso-version{display:none}",
  );
  expect(AJUSTE_TECLADO).toBe(true);
});

test("Android: el teclado achica la página", () => {
  expect(INDEX).toContain("interactive-widget=resizes-content");
});
