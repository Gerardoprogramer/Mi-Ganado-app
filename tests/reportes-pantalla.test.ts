// @vitest-environment jsdom
// Reportes en pantalla (la app de verdad en jsdom, con el respaldo de ejemplo): el botón desde Cuentas,
// el mismo período (que se cambia aquí y vuelve igual a Cuentas), el resultado por mes con la palabra
// y «Sin movimientos», la fila de cada venta que abre la venta y vuelve a Reportes, los alquileres por
// potrero (archivado solo con pagos del período), la ganancia por animal con «Sin precio de compra» y la
// nota de gastos generales, las secciones vacías que no salen y el texto para el lector.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  conAlquilerEjemplo,
  conVentasEjemplo,
  fallasAxe,
  ir,
  montarApp,
  dibujada,
  tocar,
} from "./a11y-entorno";
import { cerrarHojas } from "../src/ui/sheet";
import { S, ui } from "../src/state";
import { hastaQue } from "./helpers";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
/** El texto que se ve (sin lo que es solo para el lector), con los espacios normalizados. */
const visible = (el: Element) => {
  const c = el.cloneNode(true) as Element;
  for (const x of c.querySelectorAll(".solo-lector")) x.remove();
  return (c.textContent ?? "").replace(/\s+/g, " ").trim();
};
/** Lo que oye el lector (sin lo que va con aria-hidden). */
const lector = (el: Element) => {
  const c = el.cloneNode(true) as Element;
  for (const x of c.querySelectorAll('[aria-hidden="true"]')) x.remove();
  return (c.textContent ?? "").replace(/\s+/g, " ").trim();
};
const titulos = () => $$("#app h2").map((h) => h.textContent);
const seccion = (id: string) => $("#r-" + id)!.closest("section")!;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 20, 12) });
  await montarApp();
});
afterEach(() => {
  cerrarHojas();
  vi.useRealTimers();
});

test("desde Cuentas: el botón abre Reportes con el mismo período; Volver regresa con ese período", async () => {
  await ir("cuentas");
  const b = tocar('a[href="#reportes"]');
  expect(b.textContent).toContain("Reportes");
  await ir("reportes");
  expect($("h1")!.textContent).toBe("Reportes");
  const sub = $(".top .sub")!.textContent;
  expect(sub).toContain("2026");
  // Cambiar el período aquí: el rango de diciembre.
  const d = $<HTMLInputElement>("#c-desde")!;
  d.value = "2026-12-01";
  d.dispatchEvent(new Event("change", { bubbles: true }));
  await hastaQue(
    () => $<HTMLInputElement>("#c-desde")?.value === "2026-12-01",
    "redibujar con el rango",
  );
  expect(ui.periodo).toEqual({ tipo: "rango", desde: "2026-12-01", hasta: "2026-12-31" });
  const sub2 = $(".top .sub")!.textContent;
  tocar('.top .back[data-v="cuentas"]');
  await hastaQue(() => dibujada("#cuentas"), "volver a Cuentas");
  expect(location.hash).toBe("#cuentas");
  expect($(".top .sub")!.textContent).toBe(sub2);
});

test("resultado por mes: cada mes en su tarjeta con la palabra; un mes sin movimientos lo dice (no ₡0)", async () => {
  // Rango oct–dic 2026. Octubre: nada. Noviembre: ingreso ₡60 000 → Ganancia ₡60 000.
  // Diciembre: ingreso ₡320 000; gastos 45 000 + 18 500 + 100 000 000 000 = ₡100 000 063 500
  // → Pérdida de 100 000 063 500 − 320 000 = ₡99 999 743 500.
  ui.periodo = { tipo: "rango", desde: "2026-10-01", hasta: "2026-12-31" };
  await ir("reportes");
  expect(titulos()).toEqual(["Resultado por mes"]);
  const meses = $$(".resumen.mes");
  expect(meses.map((m) => m.querySelector("h3")!.textContent)).toEqual([
    "Octubre de 2026",
    "Noviembre de 2026",
    "Diciembre de 2026",
  ]);
  expect(meses[0].querySelector(".sin-movs")!.textContent).toBe("Sin movimientos");
  expect(visible(meses[0])).not.toContain("₡");
  expect(visible(meses[1].querySelector(".res")!)).toMatch(
    /Ganancia ₡\s?60\.000|Ganancia ₡\s?60 000/,
  );
  expect(lector(meses[1].querySelector(".res")!)).toContain("Ganancia de 60000 colones");
  expect(lector(meses[2].querySelector(".res")!)).toContain("Pérdida de 99999743500 colones");
});

test("Este mes no tiene resultado por mes; Este año llega hasta el mes de hoy", async () => {
  ui.periodo = { tipo: "mes" };
  await ir("reportes");
  expect(titulos()).not.toContain("Resultado por mes");
  ui.periodo = { tipo: "anio" };
  await ir("reportes");
  const meses = $$(".resumen.mes h3").map((h) => h.textContent);
  expect(meses).toHaveLength(12);
  expect(meses[11]).toBe("Diciembre de 2026");
});

test("sin nada en el período: ninguna sección, y el aviso", async () => {
  ui.periodo = { tipo: "rango", desde: "2025-01-01", hasta: "2025-03-31" };
  await ir("reportes");
  expect(titulos()).toEqual(["Nada que reportar en este período"]);
  expect($$("section.reporte")).toHaveLength(0);
});

test("ventas: una fila por venta con animales, kilos y precio promedio; abre la venta y vuelve a Reportes", async () => {
  await conVentasEjemplo();
  ui.periodo = { tipo: "rango", desde: "2026-12-10", hasta: "2026-12-10" };
  await ir("reportes");
  expect(titulos()).toEqual(["Resultado por mes", "Ventas", "Ganancia por animal"]);
  // 452,5 + 380,1 = 832,6 kg; ₡1 043 918 ÷ 832,6 = 1253,8 → ₡1254 por kilo.
  const fila = $<HTMLAnchorElement>('#app a.row[href="#ver-venta-venta1"]')!;
  expect(visible(fila)).toMatch(/2 animales · 832,6 kg · ₡\s?1[. ]254 por kilo en promedio/);
  expect(lector(fila)).toContain("2 animales");
  expect(lector(fila)).toContain("1254 colones por kilo en promedio");
  expect(lector(fila)).toContain("1043918 colones");
  expect(visible(seccion("ventas"))).toContain("Total de ventas");
  // Un día fuera del rango: no sale.
  ui.periodo = { tipo: "rango", desde: "2026-12-11", hasta: "2026-12-31" };
  await ir("reportes");
  expect(titulos()).not.toContain("Ventas");
  // Abrir la venta desde Reportes y volver.
  ui.periodo = { tipo: "rango", desde: "2026-12-01", hasta: "2026-12-31" };
  await ir("reportes");
  await ir("ver-venta-venta1");
  const atras = $('.top .back[data-v="reportes"]');
  expect(atras).not.toBeNull();
  atras!.click();
  await hastaQue(() => dibujada("#reportes"), "volver a Reportes");
  expect(location.hash).toBe("#reportes");
  // Desde Cuentas, la venta vuelve a Cuentas.
  await ir("cuentas");
  await ir("ver-venta-venta1");
  expect($('.top .back[data-v="cuentas"]')).not.toBeNull();
});

test("ganancia por animal: venta menos compra, «Sin precio de compra» (nunca ₡0) y la nota de gastos generales", async () => {
  await conVentasEjemplo();
  ui.periodo = { tipo: "rango", desde: "2026-12-01", hasta: "2026-12-31" };
  await ir("reportes");
  const s = seccion("ganancia");
  const filas = [...s.querySelectorAll(".row")];
  // a1: ₡549 788 − ₡350 000 = Ganancia ₡199 788. a4: nacido en la finca.
  expect(lector(filas[0])).toContain("Ganancia de 199788 colones");
  expect(visible(filas[1])).toContain("Sin precio de compra");
  expect(visible(filas[1].querySelector(".monto")!)).not.toContain("₡");
  const total = s.querySelector(".ganancia-total")!;
  expect(visible(total)).toContain("Animales con precio de compra (1)");
  expect(lector(total)).toContain("Ganancia de 199788 colones");
  expect(visible(total)).toContain("1 animal sin precio de compra no entra en el total.");
  expect(visible(total)).toContain("No incluye gastos generales");
});

test("alquileres: solo alquilados, pagado en el período y próximo pago; archivado solo con pagos del período", async () => {
  await conAlquilerEjemplo();
  ui.periodo = { tipo: "rango", desde: "2026-12-01", hasta: "2026-12-31" };
  await ir("reportes");
  expect(titulos()).toContain("Alquileres");
  const tarjetas = $$(".alq-resumen");
  // El norte se pagó el 1 dic (₡14 000). La Loma (archivado) se pagó en marzo: no sale en diciembre.
  expect(tarjetas.map((t) => t.querySelector("h3 a")!.textContent)).toEqual(["Potrero norte"]);
  expect(lector(tarjetas[0])).toContain("14000 colones");
  expect(visible(tarjetas[0])).toContain("(1 pago)");
  expect(visible(tarjetas[0])).toContain("Vence el");
  ui.periodo = { tipo: "rango", desde: "2026-03-01", hasta: "2026-03-31" };
  await ir("reportes");
  const loma = $$(".alq-resumen").find((t) => t.textContent.includes("La Loma"))!;
  expect(visible(loma)).toContain("(archivado)");
  expect(visible(loma)).toContain("Archivado: no se cobra");
  expect(lector(loma)).toContain("12000 colones");
  // El nombre del potrero va escapado: se ve el texto, no una etiqueta.
  expect(loma.querySelector("h3 a i")).toBeNull();
  expect(loma.querySelector("h3 a")!.textContent).toBe("Finca <i>La Loma</i>");
});

test("texto del usuario escapado: comprador, arete y nombre en la venta y la ganancia", async () => {
  await conVentasEjemplo();
  const x = '<img src=x onerror="window.__xss=1">';
  S.ventas = S.ventas.map((v) => ({
    ...v,
    comprador: x,
    lineas: v.lineas.map((l) => ({ ...l, arete: x, nombre: x })),
  }));
  S.animals = S.animals.filter((a) => a.id !== "a4");
  ui.periodo = { tipo: "rango", desde: "2026-12-01", hasta: "2026-12-31" };
  await ir("reportes");
  expect($$("#app img")).toHaveLength(0);
  expect($("#app")!.textContent).toContain(x);
});

test("axe: Reportes con todo y vacío", async () => {
  await conVentasEjemplo();
  await conAlquilerEjemplo();
  ui.periodo = { tipo: "rango", desde: "2026-03-01", hasta: "2026-12-31" };
  await ir("reportes");
  expect(titulos()).toEqual(["Resultado por mes", "Ventas", "Alquileres", "Ganancia por animal"]);
  expect(await fallasAxe()).toEqual([]);
  ui.periodo = { tipo: "rango", desde: "2025-01-01", hasta: "2025-01-31" };
  await ir("reportes");
  expect(await fallasAxe()).toEqual([]);
});
