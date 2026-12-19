// Pantalla de un potrero (#potrero-<id>): nombre, propio o alquilado con los datos del alquiler, sus
// pagos, y unir, archivar o borrar. El alquiler tiene seis campos: en una hoja pelearían con el
// teclado de iOS, por eso va en pantalla completa.
import { fmt } from "../lib/dates";
import { esc } from "../lib/dom";
import { plural } from "../lib/text";
import { LIMITES } from "../backup/validar";
import { ALQUILER_MIN, esAlquilado } from "../model/alquiler";
import { ordenarPotreros } from "../model/potreros";
import { enFincaDe } from "../model/lote";
import type { PagoAlquiler, Potrero } from "../model/types";
import { S } from "../state";
import { montoHTML } from "./cuentas";
import { usosPotreros } from "./potreros";

/** Mensaje cuando se quiere borrar o unir un potrero con pagos (y qué hacer en cambio). */
export const CON_PAGOS_BORRAR = "Tiene pagos registrados: archívalo en vez de borrarlo.";
export const CON_PAGOS_UNIR = "Tiene pagos registrados: archívalo en vez de unirlo con otro.";
export const CON_PAGOS_PROPIO =
  "Tiene pagos registrados: no puede volver a ser propio. Si ya no lo alquilas, pon la fecha «Hasta» y archívalo.";

const RANGO = ' min="' + ALQUILER_MIN + '" max="9999-12-31"';
/** Campo con su error debajo (lo lee VoiceOver con aria-describedby cuando aparece). */
const campo = (id: string, label: string, input: string, ayuda = "") =>
  '<div class="fld"><label for="' +
  id +
  '">' +
  label +
  "</label>" +
  input +
  (ayuda ? '<small id="' + id + '-ayuda">' + ayuda + "</small>" : "") +
  '</div><p class="error-campo" id="' +
  id +
  '-error" hidden></p>';
const radio = (name: string, value: string, actual: string, texto: string, ayuda = "") =>
  '<label class="chip opcion"><input type="radio" name="' +
  name +
  '" value="' +
  value +
  '"' +
  (actual === value ? " checked" : "") +
  "><span>" +
  texto +
  (ayuda ? '<small class="dt">' + ayuda + "</small>" : "") +
  "</span></label>";

/** Formulario del potrero. */
export function formPotreroHTML(p: Potrero) {
  const a = esAlquilado(p) ? p : null;
  return (
    '<form id="fp" class="card panel" autocomplete="off" novalidate data-id="' +
    esc(p.id) +
    '">' +
    campo(
      "p-nom",
      "Nombre",
      '<input id="p-nom" name="nombre" maxlength="' +
        LIMITES.potrero.nombre +
        '" value="' +
        esc(p.nombre) +
        '" placeholder="Ej. Potrero norte" required>',
    ) +
    '<fieldset class="cats" id="p-tipo"><legend>¿Es propio o alquilado?</legend><div class="chips">' +
    radio("tipo", "propio", p.tipo, "Propio") +
    radio("tipo", "alquilado", p.tipo, "Alquilado") +
    '</div></fieldset><p class="error-campo" id="p-tipo-error" hidden></p>' +
    '<div id="alq"' +
    (a ? "" : " hidden") +
    ">" +
    campo(
      "p-tarifa",
      "Tarifa por cabeza al mes (₡)",
      '<input id="p-tarifa" name="tarifa" inputmode="numeric" placeholder="Ej. 12000" value="' +
        (a ? String(a.tarifa) : "") +
        '">',
      "Sin céntimos. Puedes escribirla con puntos: 12.000",
    ) +
    campo(
      "p-dia",
      "Día de pago",
      '<select id="p-dia" name="diaPago" class="chip">' +
        Array.from({ length: 31 }, (_, i) => i + 1)
          .map(
            (d) =>
              '<option value="' +
              d +
              '"' +
              ((a ? a.diaPago : 1) === d ? " selected" : "") +
              ">Día " +
              d +
              "</option>",
          )
          .join("") +
        "</select>",
      "Si el mes es más corto, se paga su último día. Se paga a mes vencido.",
    ) +
    '<fieldset class="cats modo" id="p-modo"><legend>Cómo se cobra</legend><div class="chips">' +
    radio(
      "modo",
      "presentes",
      a ? a.modo : "presentes",
      "Cabezas presentes",
      "Las que están el día del pago, por la tarifa.",
    ) +
    radio(
      "modo",
      "prorrateo",
      a ? a.modo : "presentes",
      "Por días",
      "Cada animal paga los días que estuvo.",
    ) +
    "</div></fieldset>" +
    campo(
      "p-desde",
      "Alquilado desde",
      '<input id="p-desde" type="date" name="desde"' +
        RANGO +
        ' value="' +
        esc(a ? a.desde : "") +
        '">',
    ) +
    campo(
      "p-hasta",
      "Hasta (opcional)",
      '<input id="p-hasta" type="date" name="hasta"' +
        RANGO +
        ' value="' +
        esc(a ? a.hasta : "") +
        '">',
      "Último día del alquiler. Déjalo vacío si sigue.",
    ) +
    campo(
      "p-aldia",
      "Pagos al día hasta (opcional)",
      '<input id="p-aldia" type="date" name="alDiaHasta"' +
        RANGO +
        ' value="' +
        esc(a ? a.alDiaHasta : "") +
        '">',
      "Los pagos que vencen hasta esta fecha ya los pagaste fuera de la app: no salen en Pendientes.",
    ) +
    "</div>" +
    '<button class="btn primary block" type="submit">Guardar</button></form>'
  );
}

/** Pagos del potrero, del más nuevo al más viejo. Tocar uno abre la hoja para cambiarlo o borrarlo. */
export function pagosHTML(pagos: PagoAlquiler[]) {
  if (!pagos.length) return "";
  return (
    '<h2 class="grp">Pagos</h2><div class="card lista-movs">' +
    [...pagos]
      .sort((x, y) => y.vence.localeCompare(x.vence))
      .map(
        (pg) =>
          '<button type="button" class="row mov" data-act="pago-edit" data-id="' +
          esc(pg.id) +
          '"><span class="grow"><span class="tp">Vence ' +
          esc(fmt(pg.vence)) +
          '</span><span class="dt">' +
          plural(pg.cabezas, "cabeza", "cabezas") +
          " · pagado el " +
          esc(fmt(pg.fechaPago)) +
          '</span></span><span class="monto">' +
          montoHTML(pg.monto, "pagado ") +
          "</span></button>",
      )
      .join("") +
    "</div>"
  );
}

/** Unir, archivar y borrar, con lo que no se puede y por qué. */
function accionesHTML(p: Potrero, conPagos: boolean) {
  const u = usosPotreros()(p.id);
  const otros = ordenarPotreros(S.potreros.filter((x) => x.id !== p.id && !x.archivado));
  const enUso = u.animales + u.registros > 0;
  return (
    '<section class="card panel acciones-potrero" aria-labelledby="p-mas"><h2 id="p-mas">Otras acciones</h2>' +
    (conPagos
      ? "<p>" + CON_PAGOS_BORRAR + " Tampoco se puede unir con otro.</p>"
      : (otros.length
          ? '<div class="fld unir"><label for="p-unir">Unir con otro potrero</label><select id="p-unir" class="chip">' +
            otros
              .map((o) => '<option value="' + esc(o.id) + '">' + esc(o.nombre) + "</option>")
              .join("") +
            '</select><small>Sus animales y registros pasan al potrero que elijas, y este desaparece.</small><button type="button" class="btn block" data-act="pot-unir">Unir</button></div>'
          : "") +
        (enUso
          ? "<p>No se puede borrar: lo usan " +
            [
              u.animales ? plural(u.animales, "animal", "animales") : "",
              u.registros ? plural(u.registros, "registro", "registros") : "",
            ]
              .filter(Boolean)
              .join(" y ") +
            ". Puedes unirlo con otro.</p>"
          : "")) +
    (p.archivado
      ? '<p>Este potrero está archivado: no sale para elegir ni en Pendientes.</p><button type="button" class="btn block" data-act="pot-desarchivar">Volver a usar</button>'
      : u.finca
        ? "<p>Para archivarlo, primero pasa a otro potrero sus " +
          plural(u.finca, "animal en finca", "animales en finca") +
          ".</p>"
        : '<button type="button" class="btn block" data-act="pot-archivar">Archivar potrero</button>') +
    (!conPagos && !enUso
      ? '<div class="zona-borrar"><button type="button" class="btn danger block" data-act="pot-borrar">Borrar este potrero</button></div>'
      : "") +
    "</section>"
  );
}

export function viewPotrero(id: string) {
  const p = S.potreros.find((x) => x.id === id);
  if (!p)
    return '<header class="top"><button class="back" data-act="go" data-v="potreros" aria-label="Volver">‹</button><div class="grow"><h1>Potrero no encontrado</h1></div></header><div class="empty"><p>Puede que se haya borrado o unido con otro.</p></div>';
  const pagos = S.pagosAlquiler.filter((x) => x.potreroId === id);
  return (
    '<header class="top"><button class="back" data-act="go" data-v="potreros" aria-label="Volver">‹</button><div class="grow"><h1>' +
    esc(p.nombre) +
    '</h1><div class="sub">' +
    descripcionPotrero(p) +
    "</div></div></header>" +
    registrarATodosHTML(p) +
    formPotreroHTML(p) +
    pagosHTML(pagos) +
    accionesHTML(p, pagos.length > 0)
  );
}

/** «Registrar a todos» con los animales en finca del potrero ya marcados (si tiene). */
function registrarATodosHTML(p: Potrero) {
  const n = enFincaDe(p.id, S.animals).length;
  return n
    ? '<a class="btn block registrar-todos" href="#registrar-' +
        esc(p.id) +
        '">Registrar a todos (' +
        plural(n, "animal en finca", "animales en finca") +
        ")</a>"
    : "";
}

/** «Propio», «Alquilado · ₡12 000 por cabeza al mes», «… · archivado». Sin datos del usuario sin escapar. */
export function descripcionPotrero(p: Potrero) {
  return (
    (esAlquilado(p) ? "Alquilado · " + montoHTML(p.tarifa) + " por cabeza al mes" : "Propio") +
    (p.archivado ? " · archivado" : "")
  );
}
