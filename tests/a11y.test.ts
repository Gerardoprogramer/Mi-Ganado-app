// @vitest-environment jsdom
// axe-core sobre cada pantalla y cada hoja de la app, con datos de ejemplo: cero fallas WCAG A/AA.
import { beforeEach, expect, test } from "vitest";
import { montarApp, ir, tocar, tanda, fallasAxe } from "./a11y-entorno";

beforeEach(montarApp);

test.each([
  ["la lista del hato", ""],
  ["la ficha de un animal (con fotos, registros y recordatorios)", "animal-a1"],
  ["el formulario de animal nuevo", "nuevo"],
  ["el formulario para editar un animal", "editar-a1"],
  ["Pendientes", "pendientes"],
  ["Respaldo", "ajustes"],
  ["Potreros", "potreros"],
  ["un animal que no existe", "animal-zzz"],
])("%s no tiene fallas", async (_, hash) => {
  await ir(hash);
  expect(await fallasAxe()).toEqual([]);
});

test.each([
  ["Nuevo registro", "[data-act=ev-new]"],
  ["Nuevo recordatorio", "[data-act=rem-new]"],
  ["Editar registro", "[data-act=ev-edit]"],
  ["Editar recordatorio", "[data-act=rem-edit]"],
  ["Eliminar animal (confirmación)", "[data-act=del-animal]"],
])("la hoja «%s» no tiene fallas", async (_, sel) => {
  await ir("animal-a1");
  tocar(sel);
  await tanda();
  expect(document.querySelector(".overlay")).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
});

test.each([
  ["Agregar potrero", "[data-act=pot-nuevo]"],
  ["un potrero (renombrar, unir, borrar)", "[data-act=pot-abrir]"],
])("la hoja «%s» no tiene fallas", async (_, sel) => {
  await ir("potreros");
  tocar(sel);
  await tanda();
  expect(document.querySelector(".overlay")).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
});

test("el visor de fotos no tiene fallas", async () => {
  await ir("animal-a1");
  tocar(".hero");
  await tanda();
  await tanda();
  expect(document.querySelector(".lb")).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
});

test.each([
  ["la lista", ""],
  ["la ficha", "animal-a1"],
  ["Pendientes", "pendientes"],
  ["Respaldo", "ajustes"],
  ["Potreros", "potreros"],
])(
  "en %s todo lo que se toca es un botón, enlace o campo, y ninguno está dentro de otro",
  async (_, hash) => {
    await ir(hash);
    const tocables = [...document.querySelectorAll<HTMLElement>("[data-act]")];
    expect(tocables.length).toBeGreaterThan(0);
    for (const el of tocables) {
      expect(["BUTTON", "A", "SELECT", "INPUT"], el.outerHTML.slice(0, 80)).toContain(el.tagName);
      expect(el.parentElement!.closest("button,a"), el.outerHTML.slice(0, 80)).toBeNull();
    }
  },
);

test("las filas del historial y de recordatorios, y la portada, se pueden enfocar", async () => {
  await ir("animal-a1");
  for (const sel of [
    ".hero",
    "[data-act=ev-edit]",
    "[data-act=rem-edit]",
    "[data-act=rem-toggle]",
  ]) {
    const el = document.querySelector<HTMLElement>(sel)!;
    el.focus();
    expect(document.activeElement, sel).toBe(el);
  }
});
