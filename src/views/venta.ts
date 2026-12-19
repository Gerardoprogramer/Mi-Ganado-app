// Venta de animales, en pantalla completa:
// - #venta (o #venta-<animalId>, desde la ficha): 1 elegir animales, 2 pesos y precios, 3 revisar.
//   Lo escrito vive en ui.venta hasta guardar o salir (salir con datos pregunta antes).
// - #ver-venta-<id>: una venta guardada, con la ganancia o pérdida de cada animal y «Borrar venta».
// Todo texto del usuario pasa por esc(). Cada monto se oye como «… colones» (montoHTML).
import { fmt } from "../lib/dates";
import { esc } from "../lib/dom";
import { claveArete, norm, plural } from "../lib/text";
import { formatoMonto, montoParaLector } from "../model/cuentas";
import { byId, nombreA, nombrePotrero } from "../model/queries";
import {
  compraDe,
  formatoPeso,
  gananciaDe,
  leerLinea,
  pesoParaLector,
  ultimoPeso,
  type BorradorLinea,
  type BorradorVenta,
} from "../model/ventas";
import type { Animal, LineaVenta, Venta } from "../model/types";
import { LIMITES } from "../backup/validar";
import { S, ui } from "../state";
import { montoHTML } from "./cuentas";
import { RANGO_FECHA } from "./form";

const PASOS = ["Elegir animales", "Pesos y precios", "Revisar y guardar"];

/** Animales que se pueden vender: los que están en la finca, por arete como los lee una persona. */
export const vendibles = () =>
  S.animals
    .filter((a) => a.estado === "finca")
    .sort((a, b) =>
      (a.arete || a.nombre).localeCompare(b.arete || b.nombre, "es", { numeric: true }),
    );

/** Animales del paso 1 que coinciden con la búsqueda (arete, nombre o arete oficial). El arete exacto va primero. */
export function filtrarVendibles(q: string) {
  const t = norm(q.trim());
  const todos = vendibles();
  if (!t) return todos;
  const k = claveArete(q.trim());
  const coinciden = todos.filter((a) =>
    [a.arete, a.nombre, a.areteOficial].some((x) => norm(x).includes(t)),
  );
  return [
    ...coinciden.filter((a) => claveArete(a.arete) === k),
    ...coinciden.filter((a) => claveArete(a.arete) !== k),
  ];
}

/** Nombre corto de un animal o de una línea: «Arete 123 · Lucera». */
export const nombreLinea = (l: { arete: string; nombre: string }) =>
  [l.arete ? "Arete " + l.arete : "", l.nombre].filter(Boolean).join(" · ") || "Sin arete";

const cabecera = (paso: number, volver: string) =>
  '<header class="top"><button class="back" data-act="' +
  (paso > 1 ? 'venta-paso" data-v="' + (paso - 1) : 'go" data-v="' + esc(volver)) +
  '" aria-label="' +
  (paso > 1 ? "Volver al paso anterior" : "Volver") +
  '">‹</button><div class="grow"><h1>Vender animales</h1><div class="sub">Paso ' +
  paso +
  " de 3: " +
  PASOS[paso - 1] +
  "</div></div></header>";

/** Fila con casilla para elegir un animal en el paso 1. */
export const elegirHTML = (a: Animal, si: boolean) =>
  '<label class="row elegir"><input type="checkbox" class="v-elegir" data-id="' +
  esc(a.id) +
  '"' +
  (si ? " checked" : "") +
  '><span class="grow"><span class="tp">' +
  esc(nombreA(a)) +
  '</span><span class="dt">' +
  esc(
    [a.arete && a.nombre ? a.nombre : "", nombrePotrero(a.potreroId)].filter(Boolean).join(" · "),
  ) +
  "</span></span></label>";

export const listaElegirHTML = (b: BorradorVenta) => {
  const l = filtrarVendibles(b.q);
  return l.length
    ? l.map((a) => elegirHTML(a, b.ids.includes(a.id))).join("")
    : '<p class="vacio-elegir">' +
        (vendibles().length
          ? "Ningún animal en finca coincide con la búsqueda."
          : "No hay animales en la finca para vender.") +
        "</p>";
};
export const cuentaElegidos = (n: number) =>
  n ? plural(n, "animal elegido", "animales elegidos") : "Ningún animal elegido";

function paso1(b: BorradorVenta) {
  return (
    '<div class="fld"><label for="v-q">Buscar por arete o nombre</label><input id="v-q" type="search" autocomplete="off" enterkeyhint="search" value="' +
    esc(b.q) +
    '"></div><p class="v-cuenta" id="v-cuenta" aria-live="polite">' +
    cuentaElegidos(b.ids.length) +
    '</p><div class="card lista-elegir" id="v-lista" role="group" aria-label="Animales en finca">' +
    listaElegirHTML(b) +
    '</div><p class="error-campo" id="v-error" hidden></p><button type="button" class="btn primary block siguiente" data-act="venta-paso" data-v="2">Siguiente: pesos y precios</button>'
  );
}

/** «Total: ₡X» de una línea, o qué falta. */
export function totalLineaHTML(l: BorradorLinea | undefined) {
  const r = leerLinea(l);
  return r.monto === null ? "Total: falta el peso o el precio" : "Total: " + montoHTML(r.monto);
}
/** Total del lote con lo que ya está completo, y cuántos animales faltan. */
export function totalLoteHTML(b: BorradorVenta) {
  let total = 0,
    faltan = 0;
  for (const id of b.ids) {
    const r = leerLinea(b.lineas[id]);
    if (r.monto === null) faltan++;
    else total += r.monto;
  }
  return (
    "Total del lote: " +
    montoHTML(total) +
    (faltan ? " (" + plural(faltan, "animal sin completar", "animales sin completar") + ")" : "")
  );
}

function lineaHTML(id: string, b: BorradorVenta) {
  const a = byId(id),
    l = b.lineas[id] ?? { peso: "", precio: "", tocado: false },
    sug = ultimoPeso(id, S.events),
    e = esc(id);
  if (!a) return "";
  return (
    '<fieldset class="card panel linea"><legend>' +
    esc(nombreA(a)) +
    "</legend>" +
    '<div class="two"><div class="fld"><label for="v-peso-' +
    e +
    '">Peso (kg)</label><input id="v-peso-' +
    e +
    '" class="v-peso v-sig" data-id="' +
    e +
    '" inputmode="decimal" enterkeyhint="next" autocomplete="off" maxlength="12" value="' +
    esc(l.peso) +
    '"></div><div class="fld"><label for="v-precio-' +
    e +
    '">Precio por kilo (₡)</label><input id="v-precio-' +
    e +
    '" class="v-precio v-sig" data-id="' +
    e +
    '" inputmode="numeric" enterkeyhint="next" autocomplete="off" maxlength="20" value="' +
    esc(l.precio) +
    '"></div></div>' +
    '<p class="error-campo" id="v-peso-' +
    e +
    '-error" hidden></p><p class="error-campo" id="v-precio-' +
    e +
    '-error" hidden></p>' +
    (sug
      ? '<p class="sugerencia">Último peso registrado: ' +
        esc(formatoPeso(sug.decimas)) +
        " (" +
        esc(fmt(sug.fecha)) +
        ') <button type="button" class="btn chico" data-act="venta-usar-peso" data-id="' +
        e +
        '" aria-label="Usar ' +
        esc(pesoParaLector(sug.decimas)) +
        '">Usar este peso</button></p>'
      : "") +
    '<p class="linea-total" id="v-total-' +
    e +
    '">' +
    totalLineaHTML(l) +
    "</p></fieldset>"
  );
}

function paso2(b: BorradorVenta) {
  return (
    '<div class="card panel general"><div class="fld"><label for="v-general">Precio por kilo para todos (₡)</label><input id="v-general" class="v-sig" inputmode="numeric" enterkeyhint="next" autocomplete="off" maxlength="20" value="' +
    esc(b.general) +
    '"></div><p class="error-campo" id="v-general-error" hidden></p><button type="button" class="btn block" data-act="venta-aplicar">Aplicar a todos</button><p class="hoja-sub">No cambia el precio de un animal que ya escribiste a mano.</p></div>' +
    b.ids.map((id) => lineaHTML(id, b)).join("") +
    '<p class="total-lote" id="v-lote">' +
    totalLoteHTML(b) +
    '</p><button type="button" class="btn primary block siguiente" data-act="venta-paso" data-v="3">Siguiente: revisar</button>'
  );
}

const lineaRevisarHTML = (l: LineaVenta) =>
  '<div class="row"><span class="grow"><span class="tp">' +
  esc(nombreLinea(l)) +
  '</span><span class="dt"><span aria-hidden="true">' +
  esc(formatoPeso(l.pesoDecimas)) +
  " × " +
  esc(formatoMonto(l.precioKilo)) +
  ' por kilo</span><span class="solo-lector">' +
  esc(pesoParaLector(l.pesoDecimas) + " a " + montoParaLector(l.precioKilo) + " por kilo") +
  '</span></span></span><span class="monto">' +
  montoHTML(l.monto) +
  "</span></div>";

function paso3(b: BorradorVenta, lineas: LineaVenta[]) {
  const total = lineas.reduce((n, l) => n + l.monto, 0);
  return (
    '<div class="card lista-revisar">' +
    lineas.map(lineaRevisarHTML).join("") +
    '<div class="row total"><span class="grow"><span class="tp">Total del lote</span><span class="dt">' +
    plural(lineas.length, "animal", "animales") +
    '</span></span><span class="monto">' +
    montoHTML(total) +
    "</span></div></div>" +
    '<div class="fld"><label for="v-fecha">Fecha de la venta</label><input id="v-fecha" type="date"' +
    RANGO_FECHA +
    ' value="' +
    esc(b.fecha) +
    '"></div><p class="error-campo" id="v-fecha-error" hidden></p>' +
    '<div class="fld"><label for="v-comprador">Comprador (opcional)</label><input id="v-comprador" autocomplete="off" maxlength="' +
    LIMITES.venta.comprador +
    '" value="' +
    esc(b.comprador) +
    '"></div><div class="fld"><label for="v-notas">Notas (opcional)</label><textarea id="v-notas" maxlength="' +
    LIMITES.venta.notas +
    '">' +
    esc(b.notas) +
    '</textarea></div><button type="button" class="btn primary block" data-act="venta-guardar">Guardar venta</button>'
  );
}

/** Líneas del borrador ya leídas (para revisar). Solo las completas. */
export function lineasDeBorrador(b: BorradorVenta): LineaVenta[] {
  const r: LineaVenta[] = [];
  for (const id of b.ids) {
    const a = byId(id),
      x = leerLinea(b.lineas[id]);
    if (a && x.monto !== null)
      r.push({
        animalId: id,
        arete: a.arete,
        nombre: a.nombre,
        pesoDecimas: x.peso.decimas!,
        precioKilo: x.precio.monto!,
        monto: x.monto,
      });
  }
  return r;
}

/** Pantalla #venta en el paso del borrador. `volver`: a dónde lleva «‹» en el paso 1. */
export function viewVenta(b: BorradorVenta, volver: string) {
  return (
    cabecera(b.paso, volver) +
    '<div class="venta">' +
    (b.paso === 1 ? paso1(b) : b.paso === 2 ? paso2(b) : paso3(b, lineasDeBorrador(b))) +
    "</div>"
  );
}

/** «Ganancia ₡X», «Pérdida ₡X», «Sin ganancia ni pérdida» o «Sin precio de compra», con su texto para el lector. */
export function gananciaHTML(montoVenta: number, animalId: string) {
  const g = gananciaDe(montoVenta, compraDe(animalId, S.movimientos));
  if (g.sinCompra) return '<span class="ganancia-de sin-compra">Sin precio de compra</span>';
  if (!g.valor) return '<span class="ganancia-de"><b>' + g.palabra + "</b></span>";
  return (
    '<span class="ganancia-de ' +
    g.clase +
    '"><span aria-hidden="true"><b>' +
    g.palabra +
    "</b> " +
    esc(formatoMonto(g.valor)) +
    '</span><span class="solo-lector">' +
    g.palabra +
    " de " +
    montoParaLector(g.valor) +
    "</span></span>"
  );
}

const lineaGuardadaHTML = (l: LineaVenta) => {
  const existe = !!byId(l.animalId);
  const dentro =
    '<span class="grow"><span class="tp">' +
    esc(nombreLinea(l)) +
    '</span><span class="dt"><span aria-hidden="true">' +
    esc(formatoPeso(l.pesoDecimas)) +
    " × " +
    esc(formatoMonto(l.precioKilo)) +
    ' por kilo</span><span class="solo-lector">' +
    esc(pesoParaLector(l.pesoDecimas) + " a " + montoParaLector(l.precioKilo) + " por kilo") +
    '</span></span><span class="tx">' +
    gananciaHTML(l.monto, l.animalId) +
    '</span></span><span class="monto">' +
    montoHTML(l.monto) +
    "</span>";
  return existe
    ? '<a class="row" href="#animal-' + esc(l.animalId) + '">' + dentro + "</a>"
    : '<div class="row">' + dentro + "</div>";
};

/** Una venta guardada: sus animales con la ganancia o pérdida de cada uno, el total y «Borrar venta». */
export function viewVerVenta(id: string | null) {
  const v = S.ventas.find((x) => x.id === id);
  const volver =
    '<button class="back" data-act="go" data-v="' +
    ui.verVentaVolver +
    '" aria-label="Volver">‹</button>';
  if (!v) return '<header class="top">' + volver + "<h1>Venta no encontrada</h1></header>";
  return (
    '<header class="top">' +
    volver +
    '<div class="grow"><h1>Venta del ' +
    esc(fmt(v.fecha)) +
    "</h1>" +
    (v.comprador ? '<div class="sub">' + esc(v.comprador) + "</div>" : "") +
    "</div></header>" +
    '<div class="card lista-revisar">' +
    v.lineas.map(lineaGuardadaHTML).join("") +
    '<div class="row total"><span class="grow"><span class="tp">Total del lote</span><span class="dt">' +
    plural(v.lineas.length, "animal", "animales") +
    '</span></span><span class="monto">' +
    montoHTML(v.total) +
    "</span></div></div>" +
    (v.notas
      ? '<div class="sec"><h2>Notas</h2></div><div class="card panel"><p class="notas-venta">' +
        esc(v.notas) +
        "</p></div>"
      : "") +
    '<p class="hoja-sub">Para cambiar algo, borra la venta y vuelve a hacerla.</p>' +
    '<div class="zona-borrar"><button type="button" class="btn danger block" data-act="venta-borrar" data-id="' +
    esc(v.id) +
    '">Borrar venta</button></div>'
  );
}

/** Texto de la confirmación de «Borrar venta». */
export const confirmarBorrarVenta = (v: Venta) =>
  "¿Borrar esta venta? " +
  (v.lineas.length === 1
    ? "El animal vuelve a la finca"
    : "Los " + v.lineas.length + " animales vuelven a la finca") +
  " y se borra su ingreso de " +
  formatoMonto(v.total) +
  ".";

/** Pantalla de #venta-<id> cuando ese animal no se puede vender. */
export const noSePuedeVenderHTML = (a: Animal | undefined) =>
  '<header class="top"><button class="back" data-act="go" data-v="' +
  (a ? "animal-" + esc(a.id) : "") +
  '" aria-label="Volver">‹</button><h1>Vender animales</h1></header><div class="empty"><h2>' +
  (a ? "Este animal no está en la finca" : "Animal no encontrado") +
  "</h2><p>Solo se venden animales que están en la finca.</p></div>";
