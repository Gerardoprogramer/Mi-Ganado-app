// @vitest-environment jsdom
// axe-core sobre cada pantalla y cada hoja de la app, con datos de ejemplo: cero fallas WCAG A/AA.
import { beforeEach, expect, test } from "vitest";
import { montarApp, ir, tocar, tanda, fallasAxe, conVentasEjemplo } from "./a11y-entorno";

beforeEach(montarApp);

test.each([
  ["la lista del hato", ""],
  ["la ficha de un animal (con fotos, registros y recordatorios)", "animal-a1"],
  ["el formulario de animal nuevo", "nuevo"],
  ["el formulario para editar un animal", "editar-a1"],
  ["Pendientes", "pendientes"],
  ["Respaldo", "ajustes"],
  ["Potreros", "potreros"],
  ["Cuentas (rango con movimientos)", "cuentas"],
  ["Categorías", "categorias"],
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

test.each([
  ["Nuevo gasto", '[data-act=mov-nuevo][data-v="gasto"]'],
  ["Nuevo ingreso", '[data-act=mov-nuevo][data-v="ingreso"]'],
  ["Editar gasto (con Borrar)", "[data-act=mov-edit]"],
])("la hoja «%s» no tiene fallas", async (_, sel) => {
  await ir("cuentas");
  tocar(sel);
  await tanda();
  expect(document.querySelector(".overlay")).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
});

test("la hoja de gasto con errores (monto, categoría) y «Agregar categoría» abierto no tiene fallas", async () => {
  await ir("cuentas");
  tocar('[data-act=mov-nuevo][data-v="gasto"]');
  await tanda();
  (document.querySelector("#m-monto") as HTMLInputElement).value = "1500,50";
  document.querySelector<HTMLFormElement>(".sheet form")!.requestSubmit();
  await tanda();
  tocar('[data-x="cat-nueva"]');
  tocar('[data-x="cat-agregar"]');
  await tanda();
  expect(document.querySelector("#m-error")!.textContent).toContain("Sin céntimos");
  expect(await fallasAxe()).toEqual([]);
});

test("Cuentas con el rango al revés (error debajo) y sin movimientos no tiene fallas", async () => {
  const { ui } = await import("../src/state");
  ui.periodo = { tipo: "rango", desde: "2026-12-31", hasta: "2026-01-01" };
  await ir("cuentas");
  expect(document.querySelector("#c-error")).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
  ui.periodo = { tipo: "rango", desde: "2020-01-01", hasta: "2020-01-31" };
  await ir("cuentas");
  expect(document.querySelector(".empty")).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
});

test.each([
  ["Agregar categoría", "[data-act=cat-nueva]"],
  ["una categoría (renombrar, archivar, borrar)", "[data-act=cat-abrir]"],
])("la hoja «%s» no tiene fallas", async (_, sel) => {
  await ir("categorias");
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
  ["Cuentas", "cuentas"],
  ["Categorías", "categorias"],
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

test.each([
  ["Vender, paso 1 (elegir)", "venta", 1],
  ["Vender desde la ficha, paso 2 (pesos y precios)", "venta-a1", 2],
])("%s no tiene fallas", async (_, hash, paso) => {
  await ir(hash);
  const { ui } = await import("../src/state");
  expect(ui.venta?.paso).toBe(paso);
  expect(await fallasAxe()).toEqual([]);
});

test("la venta con errores en el paso 1 y en el paso 2, y el paso 3 (revisar) no tienen fallas", async () => {
  await ir("venta");
  tocar('[data-act="venta-paso"][data-v="2"]');
  await tanda();
  expect(document.querySelector<HTMLElement>("#v-error")!.hidden).toBe(false);
  expect(await fallasAxe()).toEqual([]);
  const casilla = document.querySelector<HTMLInputElement>(".v-elegir")!;
  casilla.click();
  tocar('[data-act="venta-paso"][data-v="2"]');
  await tanda();
  const peso = document.querySelector<HTMLInputElement>(".v-peso")!;
  peso.value = "1.200";
  peso.dispatchEvent(new Event("input", { bubbles: true }));
  tocar('[data-act="venta-paso"][data-v="3"]');
  await tanda();
  expect(document.querySelector('[aria-invalid="true"]')).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
  peso.value = "452,5";
  peso.dispatchEvent(new Event("input", { bubbles: true }));
  const precio = document.querySelector<HTMLInputElement>(".v-precio")!;
  precio.value = "1215";
  precio.dispatchEvent(new Event("input", { bubbles: true }));
  tocar('[data-act="venta-paso"][data-v="3"]');
  await tanda();
  expect(document.querySelector("#v-comprador")).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
  const { ui } = await import("../src/state");
  ui.venta = null;
});

test.each([
  ["una venta guardada (ganancia y «Sin precio de compra»)", "ver-venta-venta1"],
  ["la ficha de un animal vendido en una venta, con compra", "animal-a1"],
  ["el formulario de un animal vendido en una venta (estado fijo, precio de compra)", "editar-a1"],
  ["Cuentas con la venta y la compra", "cuentas"],
])("%s no tiene fallas", async (_, hash) => {
  await conVentasEjemplo();
  await ir(hash);
  expect(await fallasAxe()).toEqual([]);
});

test("la confirmación de «Borrar venta» no tiene fallas", async () => {
  await conVentasEjemplo();
  await ir("ver-venta-venta1");
  tocar('[data-act="venta-borrar"]');
  await tanda();
  expect(document.querySelector(".overlay")).not.toBeNull();
  expect(await fallasAxe()).toEqual([]);
});
