// Pestaña Pendientes: recordatorios sin hacer y pagos de alquiler (vencidos y el próximo de cada
// potrero alquilado), juntos en Vencidos / Hoy / Próximos 7 días / Más adelante.
import type { Recordatorio } from "../model/types";
import { today, daysDiff, fmt } from "../lib/dates";
import { esc } from "../lib/dom";
import { plural } from "../lib/text";
import { pendientes } from "../model/queries";
import {
  alquileresPorPagar,
  contexto,
  sePuedePagar,
  VENCIDOS_A_LA_VISTA,
  type PorPagar,
} from "../model/alquiler";
import { S, ui } from "../state";
import { fechaTag, remRow } from "./common";
import { montoHTML } from "./cuentas";
import { cabezasTexto, diasPagados, marcasHTML } from "../sheets/pago";

/** Fila de un pago de alquiler: potrero, vencimiento, cabezas y monto; «Pagar» si ya se puede. */
export function pagoRow(x: PorPagar, hoy = today()) {
  const { potrero: p, periodo: per, cobro: c } = x;
  const fin = per.tramos[per.tramos.length - 1][1];
  return (
    '<div class="row pago-alq"><div class="grow"><span class="tp">Alquiler · ' +
    esc(p.nombre) +
    '</span><span class="dt">' +
    fechaTag(per.vence) +
    '</span><span class="tx">' +
    esc(cabezasTexto(c)) +
    " · días " +
    esc(diasPagados(per.tramos[0][0], fin)) +
    "</span>" +
    marcasHTML(c) +
    '</div><div class="pago-der"><span class="monto">' +
    montoHTML(c.monto, c.estimado ? "estimado " : "") +
    "</span>" +
    (sePuedePagar(per, hoy)
      ? '<button type="button" class="btn chico primary" data-act="alq-pagar" data-id="' +
        esc(per.id) +
        '" aria-label="Pagar alquiler de ' +
        esc(p.nombre) +
        ", vence el " +
        esc(fmt(per.vence)) +
        '">Pagar</button>'
      : "") +
    "</div></div>"
  );
}

type Item = { fecha: string; html: string };
export function viewPend(hoy = today()) {
  const L = pendientes();
  const alq = alquileresPorPagar(
    S.potreros,
    S.pagosAlquiler,
    contexto(S.animals, S.events, S.movimientos),
    hoy,
  );
  const items: Item[] = L.map((r: Recordatorio) => ({ fecha: r.fecha, html: remRow(r, true) }));
  let pagos = 0;
  for (const { vencidos, proximo } of alq) {
    const todos = vencidos.length && ui.alqTodos.has(vencidos[0].potrero.id);
    const vistos = todos ? vencidos : vencidos.slice(0, VENCIDOS_A_LA_VISTA);
    for (const x of vistos) items.push({ fecha: x.periodo.vence, html: pagoRow(x, hoy) });
    const mas = vencidos.length - vistos.length;
    if (mas)
      items.push({
        fecha: vistos[vistos.length - 1].periodo.vence,
        html:
          '<button type="button" class="row mas-alq" data-act="alq-mas" data-id="' +
          esc(vencidos[0].potrero.id) +
          '">y ' +
          plural(mas, "pago vencido más", "pagos vencidos más") +
          " de " +
          esc(vencidos[0].potrero.nombre) +
          "</button>",
      });
    if (proximo) items.push({ fecha: proximo.periodo.vence, html: pagoRow(proximo, hoy) });
    pagos += vencidos.length + (proximo ? 1 : 0);
  }
  // Orden estable por fecha: los de un mismo día quedan en el orden en que se agregaron.
  items.sort((a, b) => a.fecha.localeCompare(b.fecha));
  const g: [string, Item[]][] = [
    ["Vencidos", items.filter((r) => r.fecha < hoy)],
    ["Hoy", items.filter((r) => r.fecha === hoy)],
    ["Próximos 7 días", items.filter((r) => r.fecha > hoy && daysDiff(r.fecha, hoy) <= 7)],
    ["Más adelante", items.filter((r) => daysDiff(r.fecha, hoy) > 7)],
  ];
  return (
    '<header class="top"><div class="grow"><h1>Pendientes</h1><div class="sub">' +
    plural(L.length, "recordatorio", "recordatorios") +
    (pagos ? " · " + plural(pagos, "pago de alquiler", "pagos de alquiler") : "") +
    "</div></div></header>" +
    (items.length
      ? g
          .filter((x) => x[1].length)
          .map(
            ([n, l]) =>
              '<h2 class="grp">' +
              n +
              '</h2><div class="card">' +
              l.map((r) => r.html).join("") +
              "</div>",
          )
          .join("")
      : '<div class="empty"><h2>Todo al día</h2><p>Cuando agregues recordatorios (vacunas, desparasitar, mover de potrero) o alquiles un potrero, van a salir aquí.</p></div>')
  );
}
