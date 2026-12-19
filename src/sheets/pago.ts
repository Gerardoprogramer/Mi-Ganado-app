// Hojas del alquiler: «Pagar» un período (monto ya puesto y editable → Marcar pagado) y la de un pago
// ya hecho (cambiar monto, fecha o detalle, o borrarlo: el período vuelve a pendiente).
import { addDays, fmt, today } from "../lib/dates";
import { $, esc, closestFrom, leerForm } from "../lib/dom";
import { plural } from "../lib/text";
import { FECHA_MAX, FECHA_MIN, LIMITES } from "../backup/validar";
import { RANGO_FECHA } from "../views/form";
import { leerMonto } from "../model/cuentas";
import {
  alquileresPorPagar,
  armarPago,
  contexto,
  dariaHoy,
  esAlquilado,
  type Cobro,
  type PorPagar,
} from "../model/alquiler";
import { byId, nombreA, nombrePotrero } from "../model/queries";
import { borrarPagoAlquiler, cambiarPagoAlquiler, pagarAlquiler, PagoRepetido } from "../db/repo";
import { S, recargarDatos, requestRender } from "../state";
import { sheet, closeSheet, confirmBox, fondo, alEnviar } from "../ui/sheet";
import { toast, avisarFallo, avisoError, escuchar } from "../ui/toast";
import { montoHTML } from "../views/cuentas";
import type { DetallePago, Movimiento, PagoAlquiler } from "../model/types";

const fechaBuena = (f: string) => /^\d{4}-\d{2}-\d{2}$/.test(f) && f >= FECHA_MIN && f <= FECHA_MAX;
/** «del 10 feb 2026 al 9 mar 2026»: los días del período, con el último incluido. */
export const diasPagados = (desde: string, hasta: string) =>
  "del " + fmt(desde) + " al " + fmt(addDays(hasta, -1));
/** «Cabezas presentes» o «Por días». */
export const nombreModo = (m: PagoAlquiler["modo"]) =>
  m === "presentes" ? "Cabezas presentes el día del pago" : "Por días";

/** Detalle por animal (desplegable): días y monto de cada uno. */
export function detalleHTML(detalle: DetallePago[], modo: PagoAlquiler["modo"]) {
  if (!detalle.length) return "";
  return (
    '<details class="detalle-pago"><summary>Detalle por animal (' +
    detalle.length +
    ")</summary><ul>" +
    detalle
      .map((x) => {
        const a = byId(x.animalId);
        return (
          "<li><span>" +
          esc(a ? nombreA(a) : "Animal que ya no está") +
          "</span> <span>" +
          (modo === "prorrateo" ? plural(x.dias, "día", "días") + " · " : "") +
          montoHTML(x.monto) +
          "</span></li>"
        );
      })
      .join("") +
    "</ul></details>"
  );
}

/** Animales que se contaron con una fecha supuesta, con acceso para corregirla. */
export function marcasHTML(c: Pick<Cobro, "sinEntrada" | "sinSalida">) {
  const l: string[] = [];
  for (const s of c.sinEntrada) {
    const a = byId(s.animalId);
    if (!a) continue;
    l.push(
      '<li><a href="#animal-' +
        esc(a.id) +
        '">' +
        esc(nombreA(a)) +
        "</a>: sin fecha de entrada, se contó desde el " +
        esc(fmt(s.desde)) +
        ". Corrígelo registrando su «Cambio de potrero».</li>",
    );
  }
  for (const id of c.sinSalida) {
    const a = byId(id);
    if (!a) continue;
    l.push(
      '<li><a href="#editar-' +
        esc(a.id) +
        '">' +
        esc(nombreA(a)) +
        "</a>: " +
        (a.estado === "muerto" ? "muerto" : "vendido") +
        " sin fecha de salida, se tomó su último registro. Corrígelo poniendo la fecha.</li>",
    );
  }
  return l.length ? '<ul class="marcas-alq">' + l.join("") + "</ul>" : "";
}

/** Cabezas, con «estimado» si son las de hoy. */
export const cabezasTexto = (c: Pick<Cobro, "cabezas" | "estimado">) =>
  plural(c.cabezas, "cabeza", "cabezas") + (c.estimado ? " (estimado: las de hoy)" : "");

/** HTML de la hoja «Pagar». */
export function pagarHTML(x: PorPagar, hoy = today()) {
  const { potrero: p, periodo: per, cobro: c } = x;
  return (
    "<h3>Pagar alquiler de " +
    esc(p.nombre) +
    '</h3><p class="hoja-sub">Vence el ' +
    esc(fmt(per.vence)) +
    ". Días " +
    esc(diasPagados(per.tramos[0][0], per.tramos[per.tramos.length - 1][1])) +
    '.</p><dl class="pago-resumen"><div><dt>Cómo se cobra</dt><dd>' +
    nombreModo(p.modo) +
    "</dd></div><div><dt>Tarifa</dt><dd>" +
    montoHTML(p.tarifa) +
    " por cabeza al mes</dd></div><div><dt>Cabezas</dt><dd>" +
    esc(cabezasTexto(c)) +
    "</dd></div>" +
    (p.modo === "prorrateo"
      ? "<div><dt>Días del período</dt><dd>" + per.diasPeriodo + "</dd></div>"
      : "") +
    "<div><dt>Da</dt><dd>" +
    montoHTML(c.monto) +
    "</dd></div></dl>" +
    detalleHTML(c.detalle, p.modo) +
    marcasHTML(c) +
    '<form autocomplete="off" novalidate>' +
    '<div class="fld"><label for="pg-monto">Monto pagado (₡)</label><input id="pg-monto" name="monto" inputmode="numeric" enterkeyhint="done" value="' +
    (c.monto > 0 ? String(c.monto) : "") +
    '"><small>Lo puedes cambiar si pagaste otro monto.</small></div><p class="error-campo" id="pg-monto-error" hidden></p>' +
    '<div class="fld"><label for="pg-fecha">Fecha del pago</label><input id="pg-fecha" type="date" name="fecha"' +
    RANGO_FECHA +
    ' value="' +
    esc(hoy) +
    '"></div><p class="error-campo" id="pg-fecha-error" hidden></p>' +
    '<div class="btns"><button type="button" class="btn" data-x="cancel">Cancelar</button><button class="btn primary" type="submit">Marcar pagado</button></div></form>'
  );
}

/** Error debajo de un campo de la hoja (o lo quita con ""), enlazado para VoiceOver. */
function marcar(s: HTMLElement, id: string, msg: string) {
  const i = $("#" + id, s),
    p = $("#" + id + "-error", s);
  p.textContent = msg;
  p.hidden = !msg;
  if (msg) {
    i.setAttribute("aria-invalid", "true");
    i.setAttribute("aria-describedby", id + "-error");
  } else {
    i.removeAttribute("aria-invalid");
    i.removeAttribute("aria-describedby");
  }
}
/** Lee monto y fecha del formulario; si algo falta, lo marca y devuelve null. */
function leerPago(s: HTMLElement, f: HTMLFormElement) {
  const d = leerForm(f);
  const m = leerMonto(d.monto);
  marcar(s, "pg-monto", m.error ?? "");
  if (m.error !== undefined) {
    $("#pg-monto", s).focus();
    return null;
  }
  const ok = fechaBuena(d.fecha);
  marcar(s, "pg-fecha", ok ? "" : "Elige una fecha.");
  if (!ok) {
    $("#pg-fecha", s).focus();
    return null;
  }
  return { monto: m.monto, fecha: d.fecha, detalle: (d.detalle ?? "").trim() };
}
const limpiarAlEscribir = (s: HTMLElement) =>
  s.addEventListener("input", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "pg-monto" || t.id === "pg-fecha") marcar(s, t.id, "");
  });

/** El período por pagar con ese id, calculado con lo de hoy, o null. */
export function buscarPorPagar(id: string, hoy = today()) {
  const c = contexto(S.animals, S.events, S.movimientos);
  for (const x of alquileresPorPagar(S.potreros, S.pagosAlquiler, c, hoy))
    for (const y of [...x.vencidos, ...(x.proximo ? [x.proximo] : [])])
      if (y.periodo.id === id) return y;
  return null;
}

/** Hoja «Pagar»: en una sola transacción, el pago con la foto del cálculo y su gasto. */
export function pagarSheet(id: string) {
  const x = buscarPorPagar(id);
  if (!x) return;
  const s = sheet(pagarHTML(x));
  const o = fondo(s),
    f = $<HTMLFormElement>("form", s);
  limpiarAlEscribir(s);
  s.addEventListener("click", (e) => {
    if (closestFrom(e, '[data-x="cancel"]')) closeSheet(o);
  });
  alEnviar(f, async () => {
    const d = leerPago(s, f);
    if (!d) return;
    try {
      await pagarAlquiler(armarPago(x, d.monto, d.fecha, Date.now()));
    } catch (e) {
      if (e instanceof PagoRepetido) {
        closeSheet(o);
        avisoError("Ese período ya estaba pagado. No se cambió nada.");
        await recargarDatos();
        requestRender(true);
      } else avisarFallo(e, "No se pudo guardar el pago. No se cambió nada: vuelve a intentar.");
      return;
    }
    closeSheet(o);
    if (await recargarDatos()) toast("Pago guardado");
    requestRender(true);
  });
}

/** Aviso cuando el historial cambió después de pagar. Nunca se ajusta nada solo. */
export const avisoDaria = (daria: number, pagado: number, tag: "p" | "span" = "p") =>
  "<" +
  tag +
  ' class="aviso-daria">Con el historial de hoy daría ' +
  montoHTML(daria) +
  " (pagaste " +
  montoHTML(pagado) +
  ").</" +
  tag +
  ">";
/** Cuánto daría hoy un pago, o null si da lo mismo que al pagar. */
export function dariaDe(pg: PagoAlquiler, hoy = today()) {
  const p = S.potreros.find((x) => x.id === pg.potreroId);
  return dariaHoy(
    pg,
    esAlquilado(p) ? p.desde : pg.periodoDesde,
    contexto(S.animals, S.events, S.movimientos),
    hoy,
  );
}

/** HTML de la hoja de un pago ya hecho. */
export function pagoHTML(pg: PagoAlquiler, m: Movimiento | undefined, daria: number | null) {
  return (
    "<h3>Pago de alquiler: " +
    esc(nombrePotrero(pg.potreroId) || "potrero que ya no está") +
    '</h3><p class="hoja-sub">Vence el ' +
    esc(fmt(pg.vence)) +
    ". Días " +
    esc(diasPagados(pg.periodoDesde, pg.periodoHasta)) +
    ". " +
    esc(cabezasTexto(pg)) +
    ", " +
    nombreModo(pg.modo).toLowerCase() +
    ". Daba " +
    montoHTML(pg.calculado) +
    ".</p>" +
    (daria !== null ? avisoDaria(daria, pg.monto) : "") +
    detalleHTML(pg.detalle, pg.modo) +
    '<form autocomplete="off" novalidate>' +
    '<div class="fld"><label for="pg-monto">Monto pagado (₡)</label><input id="pg-monto" name="monto" inputmode="numeric" enterkeyhint="done" value="' +
    String(pg.monto) +
    '"></div><p class="error-campo" id="pg-monto-error" hidden></p>' +
    '<div class="fld"><label for="pg-fecha">Fecha del pago</label><input id="pg-fecha" type="date" name="fecha"' +
    RANGO_FECHA +
    ' value="' +
    esc(pg.fechaPago) +
    '"></div><p class="error-campo" id="pg-fecha-error" hidden></p>' +
    '<div class="fld"><label for="pg-det">Detalle (opcional)</label><textarea id="pg-det" name="detalle" maxlength="' +
    LIMITES.movimiento.detalle +
    '">' +
    esc(m?.detalle ?? "") +
    "</textarea></div>" +
    '<div class="btns"><button type="button" class="btn" data-x="cancel">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>' +
    '<div class="zona-borrar"><button type="button" class="btn danger block" data-x="del">Borrar este pago</button></div></form>'
  );
}

/** Hoja de un pago ya hecho: cambiar lo pagado (pago y gasto juntos) o borrarlo. */
export function pagoSheet(id: string) {
  const pg = S.pagosAlquiler.find((x) => x.id === id);
  if (!pg) {
    avisoError(
      "Este gasto perdió su pago de alquiler. En Respaldo, «Limpiar datos sueltos» lo deja como gasto anotado a mano.",
    );
    return;
  }
  const m = S.movimientos.find((x) => x.id === pg.movimientoId);
  const s = sheet(pagoHTML(pg, m, dariaDe(pg)));
  const o = fondo(s),
    f = $<HTMLFormElement>("form", s);
  limpiarAlEscribir(s);
  escuchar(s, "click", async (e) => {
    const b = closestFrom(e, "[data-x]");
    if (!b) return;
    if (b.dataset.x === "cancel") closeSheet(o);
    if (b.dataset.x === "del") {
      if (
        !(await confirmBox(
          "¿Borrar este pago de alquiler? Se borra su gasto y el período vuelve a pendiente.",
          "Borrar pago",
          true,
        ))
      )
        return;
      try {
        await borrarPagoAlquiler(pg);
      } catch (x) {
        avisarFallo(x, "No se pudo borrar. No se cambió nada.");
        return;
      }
      closeSheet(o);
      if (await recargarDatos()) toast("Pago borrado: el período vuelve a pendiente");
      requestRender(true);
    }
  });
  alEnviar(f, async () => {
    const d = leerPago(s, f);
    if (!d) return;
    const nuevo: PagoAlquiler = { ...pg, monto: d.monto, fechaPago: d.fecha };
    try {
      await cambiarPagoAlquiler(nuevo, {
        ...(m ?? { id: pg.movimientoId, categoriaId: "fija-alquiler" }),
        detalle: d.detalle,
      } as Movimiento);
    } catch (x) {
      avisarFallo(x, "No se pudo guardar. No se cambió nada: vuelve a intentar.");
      return;
    }
    closeSheet(o);
    if (await recargarDatos()) toast("Guardado");
    requestRender(true);
  });
}
