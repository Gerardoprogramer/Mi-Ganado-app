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
  ["un animal que no existe", "animal-zzz"],
])("%s no tiene fallas", async (_, hash) => {
  await ir(hash);
  expect(await fallasAxe()).toEqual([]);
});

test.each([
  ["Agregar foto", "[data-act=photo-sheet]"],
  ["Nuevo registro", "[data-act=ev-new]"],
  ["Nuevo recordatorio", "[data-act=rem-new]"],
  ["Editar registro", "[data-act=ev-edit]"],
  ["Editar recordatorio", "[data-act=rem-edit]"],
  ["Eliminar animal (confirmación)", "[data-act=del-animal]"],
])("la hoja «%s» no tiene fallas", async (_, sel) => {
  await ir("animal-a1");
  tocar(sel); await tanda();
  expect(document.querySelector(".overlay")).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
});

test("el visor de fotos no tiene fallas", async () => {
  await ir("animal-a1");
  tocar(".hero"); await tanda(); await tanda();
  expect(document.querySelector(".lb")).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
});
