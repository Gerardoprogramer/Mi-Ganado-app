// @vitest-environment jsdom
// axe-core sobre cada pantalla y cada hoja de la app, con datos de ejemplo: cero fallas WCAG A/AA.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  montarApp,
  ir,
  tocar,
  fallasAxe,
  conVentasEjemplo,
  conAlquilerEjemplo,
} from "./a11y-entorno";
import { LOMA, NORTE } from "./alquiler-ejemplo";
import { hastaQue, hojaAbierta } from "./helpers";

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
  ["Reportes (resultado por mes)", "reportes"],
  ["Registrar a varios, paso 1 (elegir)", "registrar"],
  ["Registrar a todos los de un potrero", "registrar-" + NORTE],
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
  await hastaQue(hojaAbierta, "abrir la hoja");
  expect(await fallasAxe()).toEqual([]);
});

test("la hoja «Agregar potrero» no tiene fallas", async () => {
  await ir("potreros");
  tocar("[data-act=pot-nuevo]");
  await hastaQue(hojaAbierta, "abrir la hoja");
  expect(await fallasAxe()).toEqual([]);
});

test("la pantalla de un potrero propio, y con el error de nombre, no tiene fallas", async () => {
  await ir("potrero-" + NORTE);
  expect(await fallasAxe()).toEqual([]);
  (document.querySelector("#p-nom") as HTMLInputElement).value = "";
  (document.querySelector("#fp") as HTMLFormElement).requestSubmit();
  await hastaQue(
    () => document.querySelector("#p-nom-error:not([hidden])"),
    "marcar el nombre vacío",
  );
  expect(await fallasAxe()).toEqual([]);
});

test("la pantalla de un potrero alquilado con errores (tarifa, tipo) no tiene fallas", async () => {
  await ir("potrero-" + NORTE);
  tocar('input[name="tipo"][value="alquilado"]');
  document
    .querySelector('input[name="tipo"][value="alquilado"]')!
    .dispatchEvent(new Event("change", { bubbles: true }));
  (document.querySelector("#fp") as HTMLFormElement).requestSubmit();
  await hastaQue(() => document.querySelector("#p-tarifa-error:not([hidden])"), "marcar la tarifa");
  expect(document.querySelector("#alq")!.hasAttribute("hidden")).toBe(false);
  expect(document.querySelector("#p-tarifa-error")!.hasAttribute("hidden")).toBe(false);
  expect(await fallasAxe()).toEqual([]);
});

describe("con alquileres", () => {
  beforeEach(async () => {
    // Hoy, 5 ene 2027: el pago del 31 dic de «Potrero norte» ya venció.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 0, 5, 12) });
    await conAlquilerEjemplo();
  });
  afterEach(() => vi.useRealTimers());

  test.each([
    ["un potrero alquilado con pagos", "potrero-" + NORTE],
    ["un potrero archivado", "potrero-" + LOMA],
    ["Potreros (con archivados)", "potreros"],
    ["Pendientes con pagos de alquiler", "pendientes"],
    ["Cuentas con gastos de alquiler", "cuentas"],
    ["Reportes con alquileres", "reportes"],
  ])("%s no tiene fallas", async (_, hash) => {
    await ir(hash);
    expect(await fallasAxe()).toEqual([]);
  });

  test.each([
    ["Pagar alquiler", "pendientes", "[data-act=alq-pagar]"],
    ["un pago (desde el potrero)", "potrero-" + NORTE, "[data-act=pago-edit]"],
    ["un pago (desde Cuentas)", "cuentas", '[data-act=mov-edit][data-id^="alq_"]'],
  ])("la hoja «%s» no tiene fallas", async (_, hash, sel) => {
    await ir(hash);
    tocar(sel);
    await hastaQue(hojaAbierta, "abrir la hoja");
    expect(await fallasAxe()).toEqual([]);
  });
});

test.each([
  ["Nuevo gasto", '[data-act=mov-nuevo][data-v="gasto"]'],
  ["Nuevo ingreso", '[data-act=mov-nuevo][data-v="ingreso"]'],
  ["Editar gasto (con Borrar)", "[data-act=mov-edit]"],
])("la hoja «%s» no tiene fallas", async (_, sel) => {
  await ir("cuentas");
  tocar(sel);
  await hastaQue(hojaAbierta, "abrir la hoja");
  expect(await fallasAxe()).toEqual([]);
});

test("la hoja de gasto con errores (monto, categoría) y «Agregar categoría» abierto no tiene fallas", async () => {
  await ir("cuentas");
  tocar('[data-act=mov-nuevo][data-v="gasto"]');
  await hastaQue(hojaAbierta, "abrir la hoja de gasto");
  (document.querySelector("#m-monto") as HTMLInputElement).value = "1500,50";
  document.querySelector<HTMLFormElement>(".sheet form")!.requestSubmit();
  await hastaQue(() => document.querySelector("#m-error:not([hidden])"), "marcar el monto");
  tocar('[data-x="cat-nueva"]');
  tocar('[data-x="cat-agregar"]');
  await hastaQue(
    () => document.querySelector("#m-cat-error:not([hidden])"),
    "marcar el nombre vacío",
  );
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
  await hastaQue(hojaAbierta, "abrir la hoja");
  expect(await fallasAxe()).toEqual([]);
});

test("el visor de fotos no tiene fallas", async () => {
  await ir("animal-a1");
  tocar(".hero");
  await hastaQue(() => document.querySelector(".lb"), "abrir el visor");
  expect(await fallasAxe()).toEqual([]);
});

test.each([
  ["la lista", ""],
  ["la ficha", "animal-a1"],
  ["Pendientes", "pendientes"],
  ["Respaldo", "ajustes"],
  ["Potreros", "potreros"],
  ["un potrero", "potrero-" + NORTE],
  ["Cuentas", "cuentas"],
  ["Categorías", "categorias"],
  ["Reportes", "reportes"],
  ["Registrar a varios", "registrar"],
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
  await hastaQue(() => document.querySelector("#v-error:not([hidden])"), "avisar que falta elegir");
  expect(await fallasAxe()).toEqual([]);
  const casilla = document.querySelector<HTMLInputElement>(".v-elegir")!;
  casilla.click();
  tocar('[data-act="venta-paso"][data-v="2"]');
  await hastaQue(() => document.querySelector(".v-peso"), "ir al paso 2");
  const peso = document.querySelector<HTMLInputElement>(".v-peso")!;
  peso.value = "1.200";
  peso.dispatchEvent(new Event("input", { bubbles: true }));
  tocar('[data-act="venta-paso"][data-v="3"]');
  await hastaQue(() => document.querySelector('[aria-invalid="true"]'), "marcar el peso");
  expect(await fallasAxe()).toEqual([]);
  peso.value = "452,5";
  peso.dispatchEvent(new Event("input", { bubbles: true }));
  const precio = document.querySelector<HTMLInputElement>(".v-precio")!;
  precio.value = "1215";
  precio.dispatchEvent(new Event("input", { bubbles: true }));
  tocar('[data-act="venta-paso"][data-v="3"]');
  await hastaQue(() => document.querySelector("#v-comprador"), "ir al paso 3");
  expect(await fallasAxe()).toEqual([]);
  const { ui } = await import("../src/state");
  ui.venta = null;
});

test.each([
  ["una venta guardada (ganancia y «Sin precio de compra»)", "ver-venta-venta1"],
  ["la ficha de un animal vendido en una venta, con compra", "animal-a1"],
  ["el formulario de un animal vendido en una venta (estado fijo, precio de compra)", "editar-a1"],
  ["Cuentas con la venta y la compra", "cuentas"],
  ["Reportes con la venta y la ganancia por animal", "reportes"],
])("%s no tiene fallas", async (_, hash) => {
  await conVentasEjemplo();
  await ir(hash);
  expect(await fallasAxe()).toEqual([]);
});

test("la confirmación de «Borrar venta» no tiene fallas", async () => {
  await conVentasEjemplo();
  await ir("ver-venta-venta1");
  tocar('[data-act="venta-borrar"]');
  await hastaQue(hojaAbierta, "abrir la hoja");
  expect(await fallasAxe()).toEqual([]);
});

test("hay un solo «main» (la región principal que salta VoiceOver), con el título de la pantalla", async () => {
  // Lighthouse (landmark-one-main) lo pedía: #app era un div. axe con solo las reglas WCAG no lo mira.
  for (const hash of [
    "",
    "pendientes",
    "cuentas",
    "reportes",
    "ajustes",
    "animal-a1",
    "registrar",
  ]) {
    await ir(hash);
    const mains = document.querySelectorAll("main, [role=main]");
    expect(mains, hash).toHaveLength(1);
    expect(mains[0].id).toBe("app");
    expect(mains[0].querySelector("h1"), hash).not.toBeNull();
  }
});
