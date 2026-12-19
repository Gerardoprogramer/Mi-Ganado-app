// Pestaña Cuentas (#cuentas): gastos e ingresos del período (este mes, este año o un rango), con el
// resultado en palabras (Ganancia o Pérdida), los totales por categoría y la lista de movimientos.
// Los montos se ven como «₡1 500 000»; el lector de pantalla oye «1500000 colones» (texto aparte).
import { fmt, parse, today } from "../lib/dates";
import { esc } from "../lib/dom";
import { cortar, plural } from "../lib/text";
import {
  delPeriodo,
  formatoMonto,
  limites,
  montoParaLector,
  resultado,
  totales,
  type Periodo,
} from "../model/cuentas";
import { byId, nombreA, nombreCategoria, nombrePotrero } from "../model/queries";
import { avisoDaria, cabezasTexto, dariaDe, diasPagados } from "../sheets/pago";
import type { Movimiento, TipoMovimiento } from "../model/types";
import { RANGO_FECHA } from "./form";
import { S, ui } from "../state";

/** Monto visible para la vista y, aparte, como lo debe leer VoiceOver. `lector` va antes del número. */
export const montoHTML = (n: number, lector = "") =>
  '<span aria-hidden="true">' +
  esc(formatoMonto(n)) +
  '</span><span class="solo-lector">' +
  esc(lector + montoParaLector(n)) +
  "</span>";

/** Título del período: «marzo de 2026», «Año 2026» o «Del 1 mar 2026 al 10 mar 2026». */
export function nombrePeriodo(p: Periodo, hoy = today()) {
  if (p.tipo === "mes") {
    const t = parse(hoy).toLocaleDateString("es-CR", { month: "long", year: "numeric" });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  if (p.tipo === "anio") return "Año " + hoy.slice(0, 4);
  const l = limites(p, hoy);
  return l ? "Del " + fmt(l.desde) + " al " + fmt(l.hasta) : "Elige las fechas";
}

const PERIODOS: [Periodo["tipo"], string][] = [
  ["mes", "Este mes"],
  ["anio", "Este año"],
  ["rango", "Rango"],
];
/** Error del rango, o "" si está bien. */
export function errorRango(p: Periodo) {
  if (p.tipo !== "rango") return "";
  if (!p.desde || !p.hasta) return "Elige las dos fechas.";
  return p.desde > p.hasta ? "La fecha «Hasta» tiene que ser igual o después de «Desde»." : "";
}

/** Elegir el período (Este mes, Este año, Rango) y, en Rango, las dos fechas. Lo usan Cuentas y Reportes. */
export const periodoHTML = (p: Periodo) => {
  const err = errorRango(p);
  return (
    '<div class="chips periodo" role="group" aria-label="Período">' +
    PERIODOS.map(
      ([v, l]) =>
        '<button type="button" class="chip' +
        (p.tipo === v ? " on" : "") +
        '" data-act="cue-periodo" data-v="' +
        v +
        '" aria-pressed="' +
        (p.tipo === v) +
        '">' +
        l +
        "</button>",
    ).join("") +
    "</div>" +
    (p.tipo === "rango"
      ? '<div class="two"><div class="fld"><label for="c-desde">Desde</label><input id="c-desde" type="date"' +
        RANGO_FECHA +
        ' value="' +
        esc(p.desde) +
        '"></div><div class="fld"><label for="c-hasta">Hasta</label><input id="c-hasta" type="date"' +
        RANGO_FECHA +
        ' value="' +
        esc(p.hasta) +
        '"' +
        (err ? ' aria-invalid="true" aria-describedby="c-error"' : "") +
        "></div></div>" +
        (err ? '<p class="error-campo" id="c-error">' + esc(err) + "</p>" : "")
      : "")
  );
};

/** Tarjeta del resumen: ingresos, gastos y el resultado, siempre con la palabra (no solo el color). */
export const resumenHTML = (ingresos: number, gastos: number) =>
  '<section class="card panel resumen" aria-labelledby="c-res-tit"><h2 id="c-res-tit" class="solo-lector">Resumen</h2>' +
  totalesHTML(ingresos, gastos) +
  "</section>";
/** Ingresos, gastos y el resultado con la palabra (Ganancia, Pérdida o Sin ganancia ni pérdida). */
export function totalesHTML(ingresos: number, gastos: number) {
  const r = resultado(ingresos, gastos);
  return (
    '<dl class="totales">' +
    "<div><dt>Ingresos</dt><dd>" +
    montoHTML(ingresos) +
    "</dd></div><div><dt>Gastos</dt><dd>" +
    montoHTML(gastos) +
    '</dd></div><div class="res ' +
    r.clase +
    '"><dt>Resultado</dt><dd>' +
    (r.valor
      ? '<span aria-hidden="true"><b>' +
        r.palabra +
        "</b> " +
        esc(formatoMonto(r.valor)) +
        '</span><span class="solo-lector">' +
        r.palabra +
        " de " +
        montoParaLector(r.valor) +
        "</span>"
      : "<b>" + r.palabra + "</b>") +
    "</dd></div></dl>"
  );
}

const PALABRA: Record<TipoMovimiento, string> = { gasto: "Gasto", ingreso: "Ingreso" };
/** Qué dice debajo de un movimiento: el detalle o, en ventas y compras, de qué animales es; en alquileres, de qué potrero y días (el detalle va en su propia línea). */
function detalleMovimiento(m: Movimiento) {
  if (m.origen === "alquiler") {
    const pg = S.pagosAlquiler.find((x) => x.id === m.refId);
    return pg
      ? [
          nombrePotrero(pg.potreroId) || "Potrero que ya no está",
          cabezasTexto(pg),
          "días " + diasPagados(pg.periodoDesde, pg.periodoHasta),
        ].join(" · ")
      : m.detalle;
  }
  if (m.origen === "venta") {
    const v = S.ventas.find((x) => x.id === m.refId);
    return v
      ? [plural(v.lineas.length, "animal", "animales"), v.comprador].filter(Boolean).join(" · ")
      : m.detalle;
  }
  if (m.origen === "compra") {
    const a = byId(m.animalId);
    return a ? nombreA(a) : m.detalle;
  }
  return m.detalle;
}
/**
 * Fila de un movimiento: categoría, fecha y detalle; el monto a la derecha. Tocarla lo edita; la de
 * una venta abre la venta, la de una compra la ficha del animal y la de un alquiler su pago. Si el
 * historial cambió después de pagar un alquiler, lo dice (sin ajustar nada).
 */
export const movimientoHTML = (m: Movimiento) => {
  const det = detalleMovimiento(m);
  const pg = m.origen === "alquiler" ? S.pagosAlquiler.find((x) => x.id === m.refId) : undefined;
  const daria = pg ? dariaDe(pg) : null;
  return (
    '<button type="button" class="row mov" data-act="mov-edit" data-id="' +
    esc(m.id) +
    '"><span class="grow"><span class="tp">' +
    esc(nombreCategoria(m.categoriaId)) +
    '</span><span class="dt">' +
    PALABRA[m.tipo] +
    " · " +
    esc(fmt(m.fecha)) +
    "</span>" +
    (det ? '<span class="tx">' + esc(cortar(det, 80)) + "</span>" : "") +
    (pg && m.detalle ? '<span class="tx">' + esc(cortar(m.detalle, 80)) + "</span>" : "") +
    (pg && daria !== null ? avisoDaria(daria, pg.monto, "span") : "") +
    '</span><span class="monto ' +
    m.tipo +
    '">' +
    montoHTML(m.monto, PALABRA[m.tipo].toLowerCase() + " de ") +
    "</span></button>"
  );
};

/** Totales por categoría de un tipo, de mayor a menor. */
function porCategoriaHTML(tit: string, cs: { categoriaId: string; total: number; n: number }[]) {
  if (!cs.length) return "";
  return (
    '<h2 class="grp">' +
    tit +
    '</h2><div class="card lista-cats">' +
    cs
      .map(
        (c) =>
          '<div class="row"><span class="grow"><span class="tp">' +
          esc(nombreCategoria(c.categoriaId)) +
          '</span><span class="dt">' +
          plural(c.n, "movimiento", "movimientos") +
          '</span></span><span class="monto">' +
          montoHTML(c.total) +
          "</span></div>",
      )
      .join("") +
    "</div>"
  );
}

export function viewCuentas(hoy = today()) {
  const p = ui.periodo,
    l = limites(p, hoy),
    ms = l ? delPeriodo(S.movimientos, l) : [],
    t = totales(ms);
  return (
    '<header class="top con-enlace"><div class="grow"><h1>Cuentas</h1><div class="sub">' +
    esc(nombrePeriodo(p, hoy)) +
    '</div></div><a class="btn top-btn" href="#categorias">Categorías</a></header>' +
    periodoHTML(p) +
    (l ? resumenHTML(t.ingresos, t.gastos) : "") +
    '<a class="btn block reportes-btn" href="#reportes">Reportes del período</a>' +
    '<div class="btns cuentas-btns"><button type="button" class="btn primary" data-act="mov-nuevo" data-v="gasto">+ Gasto</button><button type="button" class="btn primary" data-act="mov-nuevo" data-v="ingreso">+ Ingreso</button></div><a class="btn block vender" href="#venta">Vender animales</a>' +
    (!l
      ? ""
      : ms.length
        ? porCategoriaHTML(
            "Gastos por categoría",
            t.categorias.filter((c) => c.tipo === "gasto"),
          ) +
          porCategoriaHTML(
            "Ingresos por categoría",
            t.categorias.filter((c) => c.tipo === "ingreso"),
          ) +
          '<h2 class="grp">Movimientos</h2><div class="card lista-movs">' +
          ms.map(movimientoHTML).join("") +
          "</div>"
        : '<div class="empty"><h2>Sin gastos ni ingresos en este período</h2><p>Anótalos con «+ Gasto» o «+ Ingreso».</p></div>')
  );
}
