// Pantalla Reportes (#reportes, desde Cuentas): el mismo período que Cuentas (se puede cambiar aquí)
// y cuatro secciones, cada una solo si tiene algo: Resultado por mes, Ventas, Alquileres y Ganancia
// por animal. Todo en tarjetas apiladas (nada de tablas anchas) y cada monto con su texto para el
// lector de pantalla. Sin gráfico: con la letra al máximo en 320 px no cabe sin cortarse.
import { fmt, parse, today } from "../lib/dates";
import { esc } from "../lib/dom";
import { plural } from "../lib/text";
import { contexto } from "../model/alquiler";
import { delPeriodo, formatoMonto, limites, montoParaLector, resultado } from "../model/cuentas";
import { byId } from "../model/queries";
import {
  alquileresDelPeriodo,
  gananciaPorAnimal,
  MESES_MAX,
  mesesDelPeriodo,
  resultadoPorMes,
  ventasDelPeriodo,
  type AlquilerResumen,
  type GananciaAnimal,
  type Mes,
  type VentaResumen,
} from "../model/reportes";
import { formatoPeso, pesoParaLector } from "../model/ventas";
import { S, ui } from "../state";
import { montoHTML, nombrePeriodo, periodoHTML, totalesHTML } from "./cuentas";

/** «Marzo de 2026». */
export const nombreMes = (ym: string) => {
  const t = parse(ym + "-01").toLocaleDateString("es-CR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
/** Ganancia o pérdida con la palabra (no solo el color), y el monto aparte para el lector. */
const resultadoHTML = (valor: number) => {
  const r = resultado(valor, 0);
  if (!valor) return "<b>" + r.palabra + "</b>";
  return (
    '<span class="' +
    r.clase +
    '"><span aria-hidden="true"><b>' +
    r.palabra +
    "</b> " +
    esc(formatoMonto(valor)) +
    '</span><span class="solo-lector">' +
    r.palabra +
    " de " +
    montoParaLector(valor) +
    "</span></span>"
  );
};
const seccion = (id: string, titulo: string, cuerpo: string) =>
  '<section class="reporte" aria-labelledby="r-' +
  id +
  '"><h2 class="grp" id="r-' +
  id +
  '">' +
  titulo +
  "</h2>" +
  cuerpo +
  "</section>";

const mesHTML = (m: Mes) =>
  '<section class="card panel resumen mes" aria-labelledby="r-mes-' +
  m.mes +
  '"><h3 id="r-mes-' +
  m.mes +
  '">' +
  esc(nombreMes(m.mes)) +
  "</h3>" +
  (m.movimientos ? totalesHTML(m.ingresos, m.gastos) : '<p class="sin-movs">Sin movimientos</p>') +
  "</section>";

const ventaHTML = (x: VentaResumen) =>
  '<a class="row" href="#ver-venta-' +
  esc(x.venta.id) +
  '"><span class="grow"><span class="tp">Venta del ' +
  esc(fmt(x.venta.fecha)) +
  "</span>" +
  (x.venta.comprador ? '<span class="dt">' + esc(x.venta.comprador) + "</span>" : "") +
  '<span class="tx"><span aria-hidden="true">' +
  esc(
    plural(x.animales, "animal", "animales") +
      " · " +
      formatoPeso(x.pesoDecimas) +
      " · " +
      formatoMonto(x.precioKilo) +
      " por kilo en promedio",
  ) +
  '</span><span class="solo-lector">' +
  esc(
    plural(x.animales, "animal", "animales") +
      ", " +
      pesoParaLector(x.pesoDecimas) +
      ", " +
      montoParaLector(x.precioKilo) +
      " por kilo en promedio",
  ) +
  '</span></span></span><span class="monto">' +
  montoHTML(x.venta.total) +
  "</span></a>";

function ventasHTML(l: VentaResumen[]) {
  const total = l.reduce((n, x) => n + x.venta.total, 0),
    animales = l.reduce((n, x) => n + x.animales, 0);
  return (
    '<div class="card lista-revisar">' +
    l.map(ventaHTML).join("") +
    '<div class="row total"><span class="grow"><span class="tp">Total de ventas</span><span class="dt">' +
    plural(l.length, "venta", "ventas") +
    " · " +
    plural(animales, "animal", "animales") +
    '</span></span><span class="monto">' +
    montoHTML(total) +
    "</span></div></div>"
  );
}

const alquilerHTML = (x: AlquilerResumen) =>
  '<section class="card panel resumen alq-resumen" aria-labelledby="r-alq-' +
  esc(x.potrero.id) +
  '"><h3 id="r-alq-' +
  esc(x.potrero.id) +
  '"><a href="#potrero-' +
  esc(x.potrero.id) +
  '">' +
  esc(x.potrero.nombre) +
  "</a>" +
  (x.potrero.archivado ? ' <span class="dt">(archivado)</span>' : "") +
  '</h3><dl class="totales"><div><dt>Pagado en el período</dt><dd>' +
  montoHTML(x.pagado) +
  (x.pagos ? " <small>(" + plural(x.pagos, "pago", "pagos") + ")</small>" : "") +
  "</dd></div><div><dt>Próximo pago</dt><dd>" +
  (x.potrero.archivado
    ? "Archivado: no se cobra"
    : x.proximo
      ? montoHTML(x.proximo.monto, x.proximo.estimado ? "estimado " : "") +
        (x.proximo.estimado ? " <small>(estimado)</small>" : "") +
        "<small>Vence el " +
        esc(fmt(x.proximo.vence)) +
        " · " +
        plural(x.proximo.cabezas, "cabeza", "cabezas") +
        "</small>"
      : "Al día") +
  "</dd></div><div><dt>Cabezas hoy</dt><dd>" +
  plural(x.cabezas, "cabeza", "cabezas") +
  "</dd></div></dl></section>";

const nombreAnimal = (x: GananciaAnimal) =>
  x.arete ? "Arete " + x.arete + (x.nombre ? " · " + x.nombre : "") : x.nombre || "Sin identificar";
function animalHTML(x: GananciaAnimal) {
  const dentro =
    '<span class="grow"><span class="tp">' +
    esc(nombreAnimal(x)) +
    '</span><span class="dt">Venta del ' +
    esc(fmt(x.venta.fecha)) +
    '</span><span class="tx">Vendido en ' +
    montoHTML(x.montoVenta) +
    (x.compra === null ? "" : " · comprado en " + montoHTML(x.compra)) +
    '</span></span><span class="monto">' +
    (x.ganancia === null
      ? '<span class="ganancia-de sin-compra">Sin precio de compra</span>'
      : resultadoHTML(x.ganancia)) +
    "</span>";
  return byId(x.animalId)
    ? '<a class="row" href="#animal-' + esc(x.animalId) + '">' + dentro + "</a>"
    : '<div class="row">' + dentro + "</div>";
}
function gananciaHTML(g: ReturnType<typeof gananciaPorAnimal>) {
  return (
    '<div class="card lista-revisar">' +
    g.animales.map(animalHTML).join("") +
    "</div>" +
    '<div class="card panel ganancia-total"><p class="linea-total">' +
    (g.conCompra
      ? "Animales con precio de compra (" + g.conCompra + "): " + resultadoHTML(g.total)
      : "Ningún animal vendido en el período tiene precio de compra.") +
    "</p>" +
    (g.sinCompra && g.conCompra
      ? "<p>" +
        plural(
          g.sinCompra,
          "animal sin precio de compra no entra",
          "animales sin precio de compra no entran",
        ) +
        " en el total.</p>"
      : "") +
    "<p>No incluye gastos generales (alimento, medicina, mano de obra, alquiler…): es solo venta menos compra.</p></div>"
  );
}

export function viewReportes(hoy = today()) {
  const p = ui.periodo,
    l = limites(p, hoy);
  let cuerpo = "";
  if (l) {
    const ms = delPeriodo(S.movimientos, l);
    const { meses, recortado } = mesesDelPeriodo(p, l, hoy);
    if (meses.length && ms.length)
      cuerpo += seccion(
        "mes",
        "Resultado por mes",
        (recortado
          ? '<p class="hoja-sub">Se muestran los últimos ' + MESES_MAX + " meses del rango.</p>"
          : "") + resultadoPorMes(ms, meses).map(mesHTML).join(""),
      );
    const ventas = ventasDelPeriodo(S.ventas, l);
    if (ventas.length) cuerpo += seccion("ventas", "Ventas", ventasHTML(ventas));
    const alq = alquileresDelPeriodo(
      S.potreros,
      S.pagosAlquiler,
      contexto(S.animals, S.events, S.movimientos),
      l,
      hoy,
    );
    if (alq.length) cuerpo += seccion("alq", "Alquileres", alq.map(alquilerHTML).join(""));
    const g = gananciaPorAnimal(S.ventas, S.movimientos, l);
    if (g.animales.length) cuerpo += seccion("ganancia", "Ganancia por animal", gananciaHTML(g));
    if (!cuerpo)
      cuerpo =
        '<div class="empty"><h2>Nada que reportar en este período</h2><p>Anota gastos e ingresos, vende animales o alquila un potrero, y aquí vas a ver el resumen.</p></div>';
  }
  return (
    '<header class="top"><button class="back" data-act="go" data-v="cuentas" aria-label="Volver a Cuentas">‹</button><div class="grow"><h1>Reportes</h1><div class="sub">' +
    esc(nombrePeriodo(p, hoy)) +
    "</div></div></header>" +
    periodoHTML(p) +
    cuerpo
  );
}
