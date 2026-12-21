// «Registrar a varios», en pantalla completa:
// - #registrar (desde la lista del hato) o #registrar-<potreroId> (desde un potrero, con sus animales en
//   finca ya marcados): 1 elegir animales, 2 qué registrar, 3 revisar y guardar.
// - Lo escrito vive en ui.registrar hasta guardar o salir (salir con cambios pregunta antes).
// - En el paso 1, si el último grupo todavía se puede deshacer, una tarjeta lo ofrece.
// - Con el tipo Peso, el paso 2 tiene un campo de peso por animal (armado como texto, de una pasada:
//   con cientos de animales no se recorre la lista una vez por animal) y no ofrece recordatorio.
// - Con Cambio de potrero, el paso 2 pide a qué potrero van (sin recordatorio) y Revisar dice de dónde
//   salen, a dónde entran, quiénes se saltan porque ya están ahí y los avisos del alquiler.
// Todo texto del usuario pasa por esc().
import { fmt } from "../lib/dates";
import { esc } from "../lib/dom";
import { plural, uid } from "../lib/text";
import { MAX_REPETIR_DIAS } from "../model/constants";
import { nombreA, nombrePotrero } from "../model/queries";
import { formatoPeso, pesoParaLector } from "../model/ventas";
import { ordenarPotreros } from "../model/potreros";
import {
  CAMBIO,
  elegidosEnFinca,
  fechaRecordatorio,
  PESO,
  POTRERO_ESCRITO,
  revisarCambio,
  sinRecordatorio,
  planDeshacer,
  revisarPesos,
  ultimosPesos,
  razasEnFinca,
  SIN_POTRERO,
  TIPOS_LOTE,
  textoRecordatorio,
  visibles,
  yaRegistrados,
  type BorradorLote,
  type Destino,
  type PlanDeshacer,
  type RevisionCambio,
} from "../model/lote";
import type { Animal, Potrero, UltimoLote } from "../model/types";
import { LIMITES } from "../backup/validar";
import { detallesUsados, REPETIR } from "../sheets/event";
import { S } from "../state";
import { RANGO_FECHA } from "./form";
import { DETALLE_ENTRADA } from "../model/alquiler";

const PASOS = ["Elegir animales", "Qué registrar", "Revisar y guardar"];

const cabecera = (paso: number, volver: string) =>
  '<header class="top"><button class="back" data-act="' +
  (paso > 1 ? 'reg-paso" data-v="' + (paso - 1) : 'go" data-v="' + esc(volver)) +
  '" aria-label="' +
  (paso > 1 ? "Volver al paso anterior" : "Volver") +
  '">‹</button><div class="grow"><h1>Registrar a varios</h1><div class="sub">Paso ' +
  paso +
  " de 3: " +
  PASOS[paso - 1] +
  "</div></div></header>";

/** «20 animales elegidos», y cuántos no se ven con la búsqueda o el filtro de ahora. */
export function cuentaLote(b: BorradorLote) {
  const n = b.ids.length;
  if (!n) return "Ningún animal elegido";
  const vistos = new Set(visibles(S.animals, b.q, b.filtro).map((a) => a.id));
  const ocultos = b.ids.filter((id) => !vistos.has(id)).length;
  return (
    plural(n, "animal elegido", "animales elegidos") +
    (ocultos ? " (" + ocultos + " no se " + (ocultos === 1 ? "ve" : "ven") + " aquí)" : "")
  );
}

/** Fila con casilla para elegir un animal. */
export const filaElegirHTML = (a: Animal, si: boolean) =>
  '<label class="row elegir"><input type="checkbox" class="r-elegir" data-id="' +
  esc(a.id) +
  '"' +
  (si ? " checked" : "") +
  '><span class="grow"><span class="tp">' +
  esc(nombreA(a)) +
  '</span><span class="dt">' +
  esc(
    [a.arete && a.nombre ? a.nombre : "", a.raza.trim(), nombrePotrero(a.potreroId)]
      .filter(Boolean)
      .join(" · "),
  ) +
  "</span></span></label>";

/** La lista del paso 1 y el botón de marcar los que se ven (cambian con la búsqueda y los filtros). */
export function listaLoteHTML(b: BorradorLote) {
  const l = visibles(S.animals, b.q, b.filtro);
  const elegidos = new Set(b.ids);
  return l.length
    ? l.map((a) => filaElegirHTML(a, elegidos.has(a.id))).join("")
    : '<p class="vacio-elegir">' +
        (S.animals.some((a) => a.estado === "finca")
          ? "Ningún animal en finca coincide con la búsqueda o el filtro."
          : "No hay animales en la finca.") +
        "</p>";
}
export function marcarVisiblesTexto(b: BorradorLote) {
  const n = visibles(S.animals, b.q, b.filtro).length;
  return n === 1 ? "Marcar el que se ve" : "Marcar los " + n + " que se ven";
}

const opcion = (v: string, actual: string, texto: string) =>
  '<option value="' +
  esc(v) +
  '"' +
  (v === actual ? " selected" : "") +
  ">" +
  esc(texto) +
  "</option>";

function filtrosHTML(b: BorradorLote) {
  const enFinca = S.animals.filter((a) => a.estado === "finca");
  const usados = new Set(enFinca.map((a) => a.potreroId));
  const potreros = ordenarPotreros(S.potreros.filter((p) => usados.has(p.id)));
  const razas = razasEnFinca(S.animals);
  return (
    '<div class="filtros-lote" role="group" aria-label="Filtrar">' +
    '<div class="fld"><label for="r-fpot">Potrero</label><select id="r-fpot">' +
    opcion("", b.filtro.potrero, "Todos") +
    potreros.map((p) => opcion(p.id, b.filtro.potrero, p.nombre)).join("") +
    (usados.has("") ? opcion(SIN_POTRERO, b.filtro.potrero, "Sin potrero") : "") +
    "</select></div>" +
    '<div class="fld"><label for="r-fsexo">Sexo</label><select id="r-fsexo">' +
    opcion("", b.filtro.sexo, "Todos") +
    opcion("H", b.filtro.sexo, "Hembras") +
    opcion("M", b.filtro.sexo, "Machos") +
    "</select></div>" +
    (razas.length
      ? '<div class="fld"><label for="r-fraza">Raza</label><select id="r-fraza">' +
        opcion("", b.filtro.raza, "Todas") +
        razas.map((r) => opcion(r.clave, b.filtro.raza, r.nombre)).join("") +
        "</select></div>"
      : "") +
    "</div>"
  );
}

/** Nombre del potrero de destino de un cambio guardado («Sin potrero» si es a ninguno). */
const destinoGuardado = (l: UltimoLote) => {
  const id = l.eventos[0]?.potreroId ?? "";
  return id
    ? nombrePotrero(id) || l.potrero?.nombre || "un potrero que ya no existe"
    : "Sin potrero";
};
/** «Vacuna del 10 mar 2026, a 20 animales» del último grupo («Cambio de potrero a La Loma del…»). */
const descripcionLote = (l: UltimoLote, n: number) =>
  esc(l.tipo) +
  (l.tipo === CAMBIO ? " a " + esc(destinoGuardado(l)) : "") +
  " del " +
  esc(fmt(l.fecha)) +
  ", a " +
  plural(n, "animal", "animales");

function deshacerHTML(p: PlanDeshacer | null, l: UltimoLote | null) {
  if (!p || !l) return "";
  return (
    '<div class="card panel ultimo-lote"><h2>Último registro en grupo</h2><p>' +
    descripcionLote(l, p.eventos.length) +
    (p.recordatorios.length
      ? ", con " + plural(p.recordatorios.length, "recordatorio", "recordatorios")
      : "") +
    '.</p><button type="button" class="btn block" data-act="reg-deshacer">Deshacer ese registro en grupo</button></div>'
  );
}

/** Texto de la confirmación de «Deshacer». */
export function confirmarDeshacer(p: PlanDeshacer, l: UltimoLote) {
  if (l.tipo === CAMBIO) {
    const n = p.eventos.length,
      e = p.editados;
    return (
      "¿Deshacer el cambio de potrero en grupo? Se " +
      (n === 1 ? "borra 1 cambio" : "borran " + n + " cambios") +
      " a " +
      destinoGuardado(l) +
      " del " +
      fmt(l.fecha) +
      " y " +
      (n === 1 ? "ese animal vuelve" : "esos animales vuelven") +
      " al potrero que dice su historial." +
      (p.entradas.length
        ? " También se " +
          (p.entradas.length === 1
            ? "borra 1 entrada anotada al salir."
            : "borran " + p.entradas.length + " entradas anotadas al salir.")
        : "") +
      (e
        ? " " +
          (e === 1
            ? "1 cambio que editaste después se queda, y ese animal sigue donde dice su historial."
            : e +
              " cambios que editaste después se quedan, y esos animales siguen donde dice su historial.")
        : "")
    );
  }
  return (
    "¿Deshacer el registro en grupo? Se " +
    (p.eventos.length === 1 ? "borra 1 registro" : "borran " + p.eventos.length + " registros") +
    " de " +
    l.tipo +
    " del " +
    fmt(l.fecha) +
    (p.recordatorios.length
      ? " y " + plural(p.recordatorios.length, "recordatorio", "recordatorios")
      : "") +
    "." +
    (p.editados
      ? " " +
        (p.editados === 1
          ? "1 registro que cambiaste después se queda."
          : p.editados + " registros que cambiaste después se quedan.")
      : "") +
    (p.recordatoriosQuedan
      ? " " +
        (p.recordatoriosQuedan === 1
          ? "1 recordatorio hecho o cambiado se queda."
          : p.recordatoriosQuedan + " recordatorios hechos o cambiados se quedan.")
      : "")
  );
}

const siguienteHTML = (texto: string, v: number) =>
  '<button type="button" class="btn primary block siguiente" data-act="reg-paso" data-v="' +
  v +
  '">' +
  texto +
  "</button>";

function paso1(b: BorradorLote) {
  const n = visibles(S.animals, b.q, b.filtro).length;
  return (
    deshacerHTML(planDeshacer(S.ultimoLote, S.events, S.reminders), S.ultimoLote) +
    '<div class="fld"><label for="r-q">Buscar por arete o nombre</label><input id="r-q" type="search" autocomplete="off" enterkeyhint="search" value="' +
    esc(b.q) +
    '"></div>' +
    filtrosHTML(b) +
    '<div class="cuentas-btns"><button type="button" class="btn" id="r-marcar" data-act="reg-marcar"' +
    (n ? "" : " disabled") +
    ">" +
    marcarVisiblesTexto(b) +
    '</button><button type="button" class="btn" data-act="reg-quitar">Quitar todos</button></div>' +
    '<p class="v-cuenta" id="r-cuenta" aria-live="polite">' +
    cuentaLote(b) +
    '</p><p class="error-campo" id="r-error" hidden></p>' +
    siguienteHTML("Siguiente: qué registrar", 2) +
    '<div class="card lista-elegir" id="r-lista" role="group" aria-label="Animales en finca">' +
    listaLoteHTML(b) +
    "</div>" +
    (n > 6 ? siguienteHTML("Siguiente: qué registrar", 2) : "")
  );
}

const radio = (name: string, value: string, actual: string, texto: string) =>
  '<label class="chip"><input type="radio" name="' +
  name +
  '" value="' +
  esc(value) +
  '"' +
  (actual === value ? " checked" : "") +
  ">" +
  esc(texto) +
  "</label>";

const errorDe = (id: string) => '<p class="error-campo" id="' + id + '-error" hidden></p>';

/** Botones de «Usados antes» del tipo elegido. */
export function sugerenciasLoteHTML(tipo: string) {
  const ds = detallesUsados(tipo, S.events);
  return ds.length
    ? '<span class="quick-tit">Usados antes:</span>' +
        ds
          .map(
            (d) =>
              '<button type="button" data-act="reg-sug" data-v="' +
              esc(d) +
              '">' +
              esc(d) +
              "</button>",
          )
          .join("")
    : "";
}

/** Mapa de los animales por id, para no buscar en la lista una vez por animal. */
const porId = () => new Map(S.animals.map((a) => [a.id, a]));

/** «Arete 301 · Lucera»: cómo se llama el animal en su campo de peso y en Revisar. */
const nombreLargo = (a: Animal) => nombreA(a) + (a.arete && a.nombre ? " · " + a.nombre : "");

/** El campo de peso de un animal, con la sugerencia de su último peso (nunca puesta sola). */
function campoPesoHTML(
  a: Animal,
  valor: string,
  ultimo: { decimas: number; fecha: string } | undefined,
) {
  const e = esc(a.id);
  return (
    '<div class="peso-lote"><div class="fld"><label for="r-peso-' +
    e +
    '">' +
    esc(nombreLargo(a)) +
    ' <span class="unidad">(kg)</span></label><input id="r-peso-' +
    e +
    '" class="r-peso" data-id="' +
    e +
    '" inputmode="decimal" enterkeyhint="next" autocomplete="off" maxlength="12" value="' +
    esc(valor) +
    '"></div>' +
    (ultimo
      ? '<p class="sugerencia">Último: ' +
        esc(formatoPeso(ultimo.decimas)) +
        " (" +
        esc(fmt(ultimo.fecha)) +
        ') <button type="button" class="btn chico" data-act="reg-usar-peso" data-id="' +
        e +
        '" aria-label="Usar ' +
        esc(pesoParaLector(ultimo.decimas)) +
        " para " +
        esc(nombreA(a)) +
        '">Usar el último peso</button></p>'
      : "") +
    '<p class="error-campo" id="r-peso-' +
    e +
    '-error" hidden></p></div>'
  );
}
/** Los campos de peso de los elegidos que siguen en finca. */
export function pesosHTML(b: BorradorLote) {
  const m = porId(),
    ultimos = ultimosPesos(S.events);
  let html = "";
  for (const id of elegidosEnFinca(b, S.animals))
    html += campoPesoHTML(m.get(id)!, b.pesos[id] ?? "", ultimos.get(id));
  return (
    '<h2 class="tit-pesos" id="r-pesos-tit">Peso de cada animal</h2>' +
    '<p class="hoja-sub" id="r-pesos-ayuda">Deja vacío el de un animal que no pesaste: no se le registra.</p>' +
    '<p class="error-campo" id="r-pesos-error" hidden></p>' +
    '<div class="lista-pesos" role="group" aria-labelledby="r-pesos-tit">' +
    html +
    "</div>"
  );
}

/** «alquilado, por días», «alquilado, cabezas presentes» o «propio». */
export const clasePotrero = (p: Potrero, conModo = false) =>
  p.tipo === "alquilado"
    ? "alquilado" + (conModo ? (p.modo === "prorrateo" ? ", por días" : ", cabezas presentes") : "")
    : "propio";

/** A qué potrero van (solo con Cambio de potrero): uno de la lista, «Sin potrero» u otro escrito. */
function destinoHTML(b: BorradorLote) {
  const activos = ordenarPotreros(S.potreros.filter((p) => !p.archivado));
  return (
    '<div id="r-potw"' +
    (b.tipo === CAMBIO ? "" : " hidden") +
    '><div class="fld"><label for="r-destino">A qué potrero van</label><select id="r-destino">' +
    opcion("", b.destino, "Elige el potrero") +
    activos
      .map((p) =>
        opcion(p.id, b.destino, p.nombre + (p.tipo === "alquilado" ? " (alquilado)" : "")),
      )
      .join("") +
    opcion(SIN_POTRERO, b.destino, "Sin potrero") +
    opcion(POTRERO_ESCRITO, b.destino, "Escribir otro potrero") +
    "</select></div>" +
    errorDe("r-destino") +
    '<div id="r-escritow"' +
    (b.destino === POTRERO_ESCRITO ? "" : " hidden") +
    '><div class="fld"><label for="r-potnuevo">Nombre del potrero</label><input id="r-potnuevo" autocomplete="off" maxlength="' +
    LIMITES.potrero.nombre +
    '" list="r-pots" aria-describedby="r-potnuevo-ayuda" value="' +
    esc(b.potreroTexto) +
    '"><datalist id="r-pots">' +
    ordenarPotreros(S.potreros)
      .map((p) => '<option value="' + esc(p.nombre) + '"></option>')
      .join("") +
    '</datalist><p class="hoja-sub" id="r-potnuevo-ayuda">Si ya hay uno con ese nombre (aunque cambien mayúsculas o tildes), se usa ese.</p></div>' +
    errorDe("r-potnuevo") +
    "</div></div>"
  );
}

function paso2(b: BorradorLote) {
  const n = elegidosEnFinca(b, S.animals).length,
    peso = b.tipo === PESO;
  return (
    '<p class="v-cuenta">' +
    plural(n, "animal elegido", "animales elegidos") +
    "</p>" +
    '<fieldset class="cats tipos-lote"><legend>Qué registrar</legend><div class="chips">' +
    TIPOS_LOTE.map((t) => radio("r-tipo", t, b.tipo, t)).join("") +
    "</div></fieldset>" +
    '<div class="fld"><label for="r-fecha">Fecha</label><input id="r-fecha" type="date"' +
    RANGO_FECHA +
    ' value="' +
    esc(b.fecha) +
    '"></div>' +
    errorDe("r-fecha") +
    '<div class="fld"><label for="r-det">' +
    (b.tipo === "Nota" ? "Nota" : "Detalle (opcional)") +
    '</label><textarea id="r-det" maxlength="' +
    LIMITES.evento.detalle +
    '" placeholder="Producto, dosis, observaciones…">' +
    esc(b.detalle) +
    '</textarea><div class="quick" id="r-sug" role="group" aria-label="Usados antes"' +
    (detallesUsados(b.tipo, S.events).length ? "" : " hidden") +
    ">" +
    sugerenciasLoteHTML(b.tipo) +
    "</div></div>" +
    errorDe("r-det") +
    destinoHTML(b) +
    '<div id="r-pesosw"' +
    (peso ? ">" + pesosHTML(b) : " hidden>") +
    "</div>" +
    '<div id="r-recw"' +
    (sinRecordatorio(b.tipo) ? " hidden" : "") +
    '><fieldset class="cats modo"><legend>Recordatorio para cada animal</legend><div class="chips">' +
    radio("r-rec", "no", b.recordatorio, "Sin recordatorio") +
    radio("r-rec", "dias", b.recordatorio, "En unos días") +
    radio("r-rec", "fecha", b.recordatorio, "En una fecha") +
    "</div></fieldset>" +
    '<div id="r-diasw"' +
    (b.recordatorio === "dias" ? "" : " hidden") +
    '><div class="fld"><label for="r-dias">En cuántos días</label><input id="r-dias" type="number" inputmode="numeric" min="1" max="' +
    MAX_REPETIR_DIAS +
    '" value="' +
    esc(b.dias) +
    '"><div class="quick" role="group" aria-label="Repetir en">' +
    REPETIR.map(
      ([t, d]) => '<button type="button" data-act="reg-rep" data-v="' + d + '">' + t + "</button>",
    ).join("") +
    "</div></div>" +
    errorDe("r-dias") +
    "</div>" +
    '<div id="r-fecharecw"' +
    (b.recordatorio === "fecha" ? "" : " hidden") +
    '><div class="fld"><label for="r-fecharec">Fecha del recordatorio</label><input id="r-fecharec" type="date"' +
    RANGO_FECHA +
    ' value="' +
    esc(b.fechaRec) +
    '"></div>' +
    errorDe("r-fecharec") +
    "</div></div>" +
    siguienteHTML("Siguiente: revisar", 3)
  );
}

const filaRevisarHTML = (a: Animal, decimas?: number) =>
  '<div class="row"><span class="grow"><span class="tp">' +
  esc(nombreA(a)) +
  '</span><span class="dt">' +
  (decimas !== undefined
    ? '<b aria-hidden="true">' +
      esc(formatoPeso(decimas)) +
      '</b><span class="solo-lector">' +
      esc(pesoParaLector(decimas)) +
      "</span>" +
      (a.arete && a.nombre ? " · " : "")
    : "") +
  esc(
    [a.arete && a.nombre ? a.nombre : "", decimas === undefined ? nombrePotrero(a.potreroId) : ""]
      .filter(Boolean)
      .join(" · "),
  ) +
  '</span></span><button type="button" class="btn chico" data-act="reg-quitar-uno" data-id="' +
  esc(a.id) +
  '" aria-label="Quitar ' +
  esc(nombreA(a)) +
  '">Quitar</button></div>';

/** Nombre de un potrero de donde salen: «Sin potrero», o sin historial en esa fecha. */
function origenTexto(id: string | null) {
  if (id === null) return "sin potrero conocido en esa fecha";
  if (!id) return "Sin potrero";
  const p = S.potreros.find((x) => x.id === id);
  return p ? p.nombre + " (" + clasePotrero(p) + ")" : "un potrero que ya no existe";
}
/** «La Loma (alquilado, por días)», o «Sin potrero». */
const destinoTexto = (d: Destino) =>
  d.potrero ? d.potrero.nombre + " (" + clasePotrero(d.potrero, true) + ")" : "Sin potrero";

/** «Salen de A (alquilado): 12 · de B (propio): 8 → Entran a C (alquilado, por días)». */
export const efectoCambio = (r: RevisionCambio) =>
  "Salen " +
  r.salen.map((x) => "de " + origenTexto(x.potreroId) + ": " + x.n).join(" · ") +
  " → " +
  (r.destino.id ? "Entran a " + destinoTexto(r.destino) : "Quedan sin potrero");

/** Avisos del cambio: solo avisan, no impiden guardar. */
function avisosCambio(r: RevisionCambio, fecha: string) {
  const d = r.destino.potrero,
    avisos: string[] = [];
  if (r.destino.nuevo && d) avisos.push(d.nombre + " es un potrero nuevo: se crea al guardar.");
  if (r.destino.archivado && d) avisos.push(d.nombre + " estaba archivado: vuelve a usarse.");
  if (d?.tipo === "alquilado" && r.fueraDeRango === "antes")
    avisos.push(
      "La fecha es antes de que empiece el alquiler de " +
        d.nombre +
        " (desde el " +
        fmt(d.desde) +
        "): esos días no se cobran.",
    );
  if (d?.tipo === "alquilado" && r.fueraDeRango === "despues")
    avisos.push(
      "La fecha es después de que termina el alquiler de " +
        d.nombre +
        " (hasta el " +
        fmt(d.hasta) +
        "): esos días no se cobran.",
    );
  if (r.pagados.length)
    avisos.push(
      "La fecha cae en un período ya pagado de " +
        r.pagados.map((id) => nombrePotrero(id)).join(" y ") +
        ": lo pagado no cambia. En Cuentas, ese pago dirá «Con el historial de hoy daría…».",
    );
  if (r.posteriores)
    avisos.push(
      (r.posteriores === 1
        ? "1 de estos animales tiene"
        : r.posteriores + " de estos animales tienen") +
        " un cambio de potrero con fecha después del " +
        fmt(fecha) +
        ": " +
        (r.posteriores === 1 ? "sigue" : "siguen") +
        " en el potrero de ese cambio.",
    );
  return avisos.map((t) => '<p class="aviso-fijo">' + esc(t) + "</p>").join("");
}

/**
 * Las entradas que se anotan al salir (animales sin fecha de entrada a un potrero alquilado): siempre a
 * la vista antes de guardar, con la fecha de cada uno.
 */
function entradasHTML(r: RevisionCambio) {
  const n = r.entradas.length;
  if (!n) return "";
  const m = porId(),
    pots = [...new Set(r.entradas.map((x) => x.potreroId))].map((id) => nombrePotrero(id));
  return (
    '<div class="card panel entradas-lote"><h2>Entradas que se anotan</h2><p>' +
    (n === 1 ? "1 animal no tenía" : n + " animales no tenían") +
    " fecha de entrada a " +
    esc(pots.join(" ni a ")) +
    ": se " +
    (n === 1 ? "anota su entrada" : "anota la entrada de cada uno") +
    " el día desde el que ya se cobraba, con el detalle «" +
    esc(DETALLE_ENTRADA) +
    "». Así los días que estuvo ahí se siguen cobrando. Si sabes la fecha real, corrígela en su historial.</p>" +
    '<div class="lista-revisar">' +
    r.entradas
      .map(
        (x) =>
          '<div class="row"><span class="grow"><span class="tp">' +
          esc(nombreA(m.get(x.animalId)!)) +
          '</span><span class="dt">Entró a ' +
          esc(nombrePotrero(x.potreroId)) +
          " el " +
          esc(fmt(x.fecha)) +
          "</span></span></div>",
      )
      .join("") +
    "</div></div>"
  );
}

/** Los que se saltan porque ese día ya estaban en el destino. */
function saltanHTML(r: RevisionCambio, fecha: string, abierto: boolean) {
  const n = r.saltan.length;
  if (!n) return "";
  const m = porId();
  return (
    '<details class="cumplidos lote-saltan"' +
    (abierto ? " open" : "") +
    "><summary>" +
    (r.destino.id
      ? plural(n, "ya estaba", "ya estaban") + " en " + esc(r.destino.potrero!.nombre)
      : plural(n, "ya estaba", "ya estaban") + " sin potrero") +
    " el " +
    esc(fmt(fecha)) +
    ": no se " +
    (n === 1 ? "registra" : "registran") +
    '</summary><div class="card lista-revisar">' +
    r.saltan
      .map(
        (id) =>
          '<div class="row"><span class="grow"><span class="tp">' +
          esc(nombreA(m.get(id)!)) +
          "</span></span></div>",
      )
      .join("") +
    "</div></details>"
  );
}

function paso3Cambio(b: BorradorLote, enFinca: string[]) {
  const r = revisarCambio(
    b,
    S.animals,
    { events: S.events, potreros: S.potreros, pagos: S.pagosAlquiler, movimientos: S.movimientos },
    Date.now(),
    uid,
  );
  if (!r)
    return (
      '<div class="empty"><h2>Falta a qué potrero van</h2><p>Vuelve al paso 2 y elige el potrero.</p></div>' +
      '<button type="button" class="btn primary block" data-act="reg-paso" data-v="2">Elegir el potrero</button>'
    );
  const n = r.mueven.length,
    detalle = b.detalle.trim(),
    fuera = b.ids.length - enFinca.length,
    m = porId();
  if (!n)
    return (
      '<div class="empty"><h2>Nadie cambia de potrero</h2><p>' +
      (enFinca.length === 1 ? "El animal elegido ya estaba" : "Los elegidos ya estaban") +
      (r.destino.id ? " en " + esc(r.destino.potrero!.nombre) : " sin potrero") +
      " el " +
      esc(fmt(b.fecha)) +
      ".</p></div>" +
      saltanHTML(r, b.fecha, true) +
      '<button type="button" class="btn primary block" data-act="reg-paso" data-v="2">Cambiar el potrero o la fecha</button>'
    );
  return (
    '<div class="card panel resumen-lote"><dl>' +
    "<dt>Se registra</dt><dd>" +
    esc(CAMBIO) +
    (detalle ? '<span class="dt">' + esc(detalle) + "</span>" : "") +
    "</dd><dt>Fecha</dt><dd>" +
    esc(fmt(b.fecha)) +
    "</dd><dt>Van a</dt><dd>" +
    esc(destinoTexto(r.destino)) +
    "</dd><dt>A cuántos</dt><dd>" +
    plural(n, "animal", "animales") +
    "</dd></dl></div>" +
    '<div class="card panel efecto-cambio"><h2>Qué cambia</h2><p>' +
    esc(efectoCambio(r)) +
    "</p></div>" +
    avisosCambio(r, b.fecha) +
    entradasHTML(r) +
    (fuera
      ? '<p class="aviso-fijo">' +
        (fuera === 1
          ? "1 animal elegido ya no está en la finca: no se le registra."
          : fuera + " animales elegidos ya no están en la finca: no se les registra.") +
        "</p>"
      : "") +
    saltanHTML(r, b.fecha, false) +
    '<details class="cumplidos lote-animales"><summary>Ver los ' +
    plural(n, "animal", "animales") +
    ' que cambian</summary><div class="card lista-revisar">' +
    r.mueven.map((id) => filaRevisarHTML(m.get(id)!)).join("") +
    "</div></details>" +
    '<button type="button" class="btn primary block" data-act="reg-guardar">Guardar ' +
    plural(n, "cambio de potrero", "cambios de potrero") +
    "</button>"
  );
}

function paso3(b: BorradorLote) {
  const enFinca = elegidosEnFinca(b, S.animals);
  if (b.tipo === CAMBIO && enFinca.length) return paso3Cambio(b, enFinca);
  const peso = b.tipo === PESO;
  const p = peso ? revisarPesos(b, S.animals) : null;
  const ids = p ? [...p.con.keys()] : enFinca;
  const n = ids.length;
  if (!n)
    return enFinca.length && p
      ? '<div class="empty"><h2>Ningún peso escrito</h2><p>Vuelve al paso 2 y escribe al menos uno.</p></div>' +
          '<button type="button" class="btn primary block" data-act="reg-paso" data-v="2">Escribir pesos</button>'
      : '<div class="empty"><h2>Ningún animal elegido</h2><p>Vuelve al paso 1 y elige al menos uno.</p></div>' +
          '<button type="button" class="btn primary block" data-act="reg-paso" data-v="1">Elegir animales</button>';
  const detalle = b.detalle.trim(),
    fr = fechaRecordatorio(b),
    rep = yaRegistrados(ids, b.tipo, b.fecha, S.events),
    fuera = b.ids.length - enFinca.length,
    sinPeso = p ? p.sin.length : 0,
    m = porId();
  return (
    '<div class="card panel resumen-lote"><dl>' +
    "<dt>Se registra</dt><dd>" +
    esc(b.tipo) +
    (detalle ? '<span class="dt">' + esc(detalle) + "</span>" : "") +
    "</dd><dt>Fecha</dt><dd>" +
    esc(fmt(b.fecha)) +
    "</dd><dt>A cuántos</dt><dd>" +
    (peso ? plural(n, "peso", "pesos") + ", uno por animal" : plural(n, "animal", "animales")) +
    "</dd>" +
    (peso
      ? ""
      : "<dt>Recordatorio</dt><dd>" +
        (fr
          ? "El " +
            esc(fmt(fr)) +
            ", uno para cada animal" +
            '<span class="dt">«' +
            esc(textoRecordatorio(b.tipo, detalle)) +
            "»</span>"
          : "Sin recordatorio") +
        "</dd>") +
    "</dl></div>" +
    (sinPeso
      ? '<p class="aviso-fijo">' +
        (sinPeso === 1 ? "1 sin peso, no se registra." : sinPeso + " sin peso, no se registran.") +
        "</p>"
      : "") +
    (rep
      ? '<p class="aviso-fijo">' +
        (rep === 1 ? "1 de estos animales ya tiene" : rep + " de estos animales ya tienen") +
        " un registro de " +
        esc(b.tipo) +
        " el " +
        esc(fmt(b.fecha)) +
        ".</p>"
      : "") +
    (fuera
      ? '<p class="aviso-fijo">' +
        (fuera === 1
          ? "1 animal elegido ya no está en la finca: no se le registra."
          : fuera + " animales elegidos ya no están en la finca: no se les registra.") +
        "</p>"
      : "") +
    // Con pesos la lista va abierta: es lo que hay que revisar.
    '<details class="cumplidos lote-animales"' +
    (peso ? " open" : "") +
    "><summary>Ver los " +
    plural(n, "animal", "animales") +
    '</summary><div class="card lista-revisar">' +
    ids.map((id) => filaRevisarHTML(m.get(id)!, p?.con.get(id))).join("") +
    "</div></details>" +
    '<button type="button" class="btn primary block" data-act="reg-guardar">Guardar ' +
    (peso ? plural(n, "peso", "pesos") : plural(n, "registro", "registros")) +
    "</button>"
  );
}

/** Pantalla #registrar en el paso del borrador. `volver`: a dónde lleva «‹» en el paso 1. */
export function viewRegistrar(b: BorradorLote, volver: string) {
  return (
    cabecera(b.paso, volver) +
    '<div class="registrar">' +
    (b.paso === 1 ? paso1(b) : b.paso === 2 ? paso2(b) : paso3(b)) +
    "</div>"
  );
}

/** Pantalla de #registrar-<id> cuando ese potrero ya no existe. */
export const potreroNoEstaHTML = () =>
  '<header class="top"><button class="back" data-act="go" data-v="potreros" aria-label="Volver">‹</button><h1>Registrar a varios</h1></header><div class="empty"><h2>Potrero no encontrado</h2><p>Puede que se haya borrado o unido con otro.</p></div>';
