// @vitest-environment jsdom
// Filtros de la lista: todos a la vista, sin deslizar de lado (antes el de potrero quedaba fuera de la pantalla).
import APP from "../src/styles/app.css?raw";
import { expect, test } from "vitest";
import { ir, montarApp } from "./a11y-entorno";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;

const CSS = APP.replace(/\/\*[\s\S]*?\*\//g, "");
const decl = (sel: string) =>
  [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].trim() === sel)
    .map((m) => m[2])
    .join(";");

test("los filtros no se deslizan: se acomodan en columnas y bajan de fila si no caben", () => {
  expect(decl(".chips")).not.toMatch(/overflow-x/);
  expect(decl(".chips")).toContain("display:grid");
  expect(decl(".chips")).toContain("repeat(auto-fit,minmax(min(100%,4.9rem),1fr))");
  expect(decl(".chip")).not.toContain("white-space:nowrap");
  expect(decl(".chip")).toContain("min-height:44px");
});

test("el filtro de potrero va en su propia fila, a todo lo ancho, con la flecha de lista", () => {
  expect(decl("select.chip")).toContain("grid-column:1/-1");
  expect(decl("select.chip")).not.toContain("appearance:none");
});

test("el filtro de potrero está en la lista, después de los de estado, y dice qué filtra", async () => {
  await montarApp();
  await ir("");
  const grupo = $(".chips");
  const sel = $<HTMLSelectElement>("#fpot");
  expect(sel.parentElement).toBe(grupo);
  expect(grupo.lastElementChild).toBe(sel);
  expect(sel.getAttribute("aria-label")).toBe("Filtrar por potrero");
  expect([...sel.options].map((o) => o.text)).toContain("Todos los potreros");
});
