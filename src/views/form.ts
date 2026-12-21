import { borradorURL, soltarBorrador } from "../photos/urls";
import type { Animal } from "../model/types";
import { esc } from "../lib/dom";
import { RAZAS, MAX_EDAD_MESES } from "../model/constants";
import { FECHA_MAX, FECHA_MIN, LIMITES } from "../backup/validar";
import { byId, nombrePotrero } from "../model/queries";
import { ordenarPotreros, resolverPotrero } from "../model/potreros";
import { entradaDe } from "../db/repo";
import { textoEntrada } from "./common";
import { compraDe, ventaDe } from "../model/ventas";
import { fmt, today } from "../lib/dates";
import { S, ui } from "../state";
import { IC } from "../ui/icons";
import { viewAnimal } from "./animal";

/** Falta con qué identificar al animal. */
export const FALTA_IDENTIFICACION = "Escribe el arete, el nombre o el arete oficial.";
const CAMPOS_ID = ["f-arete", "f-nombre", "f-oficial"];
/**
 * Muestra el error debajo del arete y lleva el foco ahí: VoiceOver lee la etiqueta y el error
 * (aria-describedby). Queda a la vista hasta que se escribe en uno de los tres campos.
 */
export function marcarFaltaIdentificacion(form: HTMLFormElement) {
  const p = form.querySelector<HTMLElement>("#f-error")!;
  p.textContent = FALTA_IDENTIFICACION;
  p.hidden = false;
  for (const id of CAMPOS_ID) {
    const i = form.querySelector<HTMLInputElement>("#" + id)!;
    i.setAttribute("aria-invalid", "true");
    i.setAttribute("aria-describedby", "f-error");
  }
  form.querySelector<HTMLInputElement>("#f-arete")!.focus();
}
/** Quita el error cuando se escribe en arete, nombre o arete oficial. */
export function limpiarFaltaIdentificacion(el: Element) {
  const form = el.closest("form");
  if (!form || !CAMPOS_ID.includes(el.id)) return;
  const p = form.querySelector<HTMLElement>("#f-error");
  if (!p || p.hidden) return;
  p.hidden = true;
  p.textContent = "";
  for (const id of CAMPOS_ID) {
    const i = form.querySelector("#" + id);
    i?.removeAttribute("aria-invalid");
    i?.removeAttribute("aria-describedby");
  }
}
/** maxlength de un campo del animal: el mismo tope que acepta el respaldo. */
const tope = (c: keyof typeof LIMITES.animal) => ' maxlength="' + LIMITES.animal[c] + '"';
/**
 * La entrada que se anota si, al guardar el formulario, el animal `a` (como está guardado) sale con
 * el potrero escrito `texto` de un alquilado al que nunca tuvo entrada (la salida es de hoy).
 */
export function entradaDelFormulario(a: Animal | null | undefined, texto: string) {
  if (!a) return null;
  const r = resolverPotrero(texto, S.potreros);
  return r.id === a.potreroId ? null : entradaDe(a, r.id, today());
}
/** Muestra u oculta el aviso de la entrada bajo «Potrero actual», según lo escrito. */
export function avisoEntradaFormulario(a: Animal | null | undefined, texto: string) {
  const p = document.querySelector<HTMLElement>("#f-entrada");
  if (!p) return;
  const x = entradaDelFormulario(a, texto);
  p.hidden = !x;
  p.textContent = x ? textoEntrada(x.potrero.nombre, x.fecha) : "";
}
/** Rango de los campos de fecha. */
export const RANGO_FECHA = ' min="' + FECHA_MIN + '" max="' + FECHA_MAX + '"';
export function viewForm(id: string | null) {
  const a = id ? byId(id) : null;
  if (id && !a) return viewAnimal(id);
  if (!ui.draft || ui.draft.forId !== (id || null)) {
    soltarBorrador();
    ui.draft = { forId: id || null, photos: [] };
  }
  const v: Partial<Animal> = a || { estado: "finca", sexo: "H", origen: "" };
  const pots = ordenarPotreros(S.potreros.filter((p) => !p.archivado)).map((p) => p.nombre);
  const venta = a ? ventaDe(a.id, S.ventas) : undefined,
    compra = a ? compraDe(a.id, S.movimientos) : undefined;
  return (
    '<header class="top"><button class="back" data-act="go" data-v="' +
    (a ? "animal-" + esc(a.id) : "") +
    '" aria-label="Volver">‹</button><div class="grow"><h1>' +
    (a ? "Editar animal" : "Nuevo animal") +
    "</h1></div></header>" +
    '<form id="fa" autocomplete="off">' +
    (!a
      ? '<div class="fld"><span class="flb">Foto</span><div class="two"><button type="button" class="btn" data-act="draft-cam">' +
        IC.foto.replace("<svg", '<svg width="22" height="22"') +
        ' Tomar foto</button><button type="button" class="btn" data-act="draft-gal">Galería</button></div><div class="draftph" id="draftph">' +
        ui.draft.photos
          .map((p) => '<img alt="" src="' + esc(borradorURL(p.thumb)) + '">')
          .join("") +
        "</div></div>"
      : "") +
    '<div class="two"><div class="fld"><label for="f-arete">Arete</label><input id="f-arete" name="arete"' +
    tope("arete") +
    ' inputmode="text" value="' +
    esc(v.arete) +
    '" placeholder="Ej. 1234"></div><div class="fld"><label for="f-nombre">Nombre</label><input id="f-nombre" name="nombre"' +
    tope("nombre") +
    ' value="' +
    esc(v.nombre) +
    '" placeholder="Opcional"></div></div>' +
    '<p class="error-campo" id="f-error" hidden></p>' +
    '<div class="fld"><label for="f-oficial">Arete oficial de trazabilidad</label><input id="f-oficial" name="areteOficial"' +
    tope("areteOficial") +
    ' value="' +
    esc(v.areteOficial) +
    '" placeholder="Número del arete oficial"></div>' +
    '<div class="two"><div class="fld"><label for="f-sexo">Sexo</label><select id="f-sexo" name="sexo"><option value="H" ' +
    (v.sexo === "H" ? "selected" : "") +
    '>Hembra</option><option value="M" ' +
    (v.sexo === "M" ? "selected" : "") +
    ">Macho</option></select></div>" +
    '<div class="fld"><label for="f-raza">Raza</label><input id="f-raza" name="raza"' +
    tope("raza") +
    ' list="razas" value="' +
    esc(v.raza) +
    '"><datalist id="razas">' +
    RAZAS.map((r) => '<option value="' + esc(r) + '">').join("") +
    "</datalist></div></div>" +
    '<div class="two"><div class="fld"><label for="f-nac">Fecha de nacimiento</label><input id="f-nac" type="date" name="nacimiento"' +
    RANGO_FECHA +
    ' value="' +
    esc(v.nacimiento) +
    '"></div><div class="fld"><label for="f-meses">o edad aprox. (meses)</label><input id="f-meses" type="number" inputmode="numeric" min="0" max="' +
    MAX_EDAD_MESES +
    '" name="meses" placeholder="Ej. 7"></div></div>' +
    '<div class="two"><div class="fld"><label for="f-madre">Arete de la madre</label><input id="f-madre" name="madre"' +
    tope("madre") +
    ' value="' +
    esc(v.madre) +
    '"></div><div class="fld"><label for="f-padre">Padre / toro</label><input id="f-padre" name="padre"' +
    tope("padre") +
    ' value="' +
    esc(v.padre) +
    '"></div></div>' +
    '<div class="fld"><label for="f-pot">Potrero actual</label><input id="f-pot" name="potrero"' +
    tope("potrero") +
    ' list="pots" value="' +
    esc(nombrePotrero(v.potreroId ?? "")) +
    '" placeholder="Ej. Potrero norte"><datalist id="pots">' +
    pots.map((p) => '<option value="' + esc(p) + '">').join("") +
    "</datalist>" +
    (a ? '<p class="aviso-fijo" id="f-entrada" aria-live="polite" hidden></p>' : "") +
    "</div>" +
    origenHTML(v.origen ?? "", compra?.monto ?? null, compra?.fecha ?? today()) +
    (venta
      ? '<div class="fld"><span class="flb">Estado</span><p class="nota-venta" id="f-venta">Vendido en la venta del ' +
        esc(fmt(venta.fecha)) +
        '. Para devolverlo a la finca, borra la venta.</p><a class="btn" href="#ver-venta-' +
        esc(venta.id) +
        '">Ver la venta</a></div>'
      : estadoHTML(v)) +
    '<div class="fld"><label for="f-notas">Notas</label><textarea id="f-notas" name="notas"' +
    tope("notas") +
    ' placeholder="Cualquier cosa que quieras recordar">' +
    esc(v.notas) +
    "</textarea></div>" +
    '<button class="btn primary block" type="submit">Guardar</button></form>'
  );
}

/**
 * Origen (comprado o nacido en finca) y, si es comprado, el precio de compra (opcional, colones
 * enteros) y su fecha (hoy por omisión). El precio es el gasto compra_<id>: no va en el animal.
 */
function origenHTML(origen: string, precio: number | null, fecha: string) {
  const op = (val: string, txt: string) =>
    '<option value="' + val + '"' + (origen === val ? " selected" : "") + ">" + txt + "</option>";
  return (
    '<div class="fld"><label for="f-origen">Origen</label><select id="f-origen" name="origen">' +
    op("", "Sin indicar") +
    op("nacido", "Nacido en finca") +
    op("comprado", "Comprado") +
    '</select></div><div id="compra"' +
    (origen === "comprado" ? "" : " hidden") +
    '><div class="fld"><label for="f-precio">Precio de compra (₡, opcional)</label><input id="f-precio" name="precioCompra" inputmode="numeric" autocomplete="off" maxlength="20" value="' +
    (precio === null ? "" : esc(precio)) +
    '" placeholder="Ej. 350000"></div><p class="error-campo" id="f-precio-error" hidden></p>' +
    '<div class="fld"><label for="f-fcompra">Fecha de compra</label><input id="f-fcompra" type="date" name="fechaCompra"' +
    RANGO_FECHA +
    ' value="' +
    esc(fecha) +
    '"></div></div>'
  );
}

/** Estado (en finca, vendido, muerto) con la fecha y el detalle de la salida. */
function estadoHTML(v: Partial<Animal>) {
  return (
    '<div class="fld"><label for="f-est">Estado</label><select id="f-est" name="estado"><option value="finca" ' +
    (v.estado === "finca" ? "selected" : "") +
    '>En finca</option><option value="vendido" ' +
    (v.estado === "vendido" ? "selected" : "") +
    '>Vendido</option><option value="muerto" ' +
    (v.estado === "muerto" ? "selected" : "") +
    ">Muerto</option></select></div>" +
    '<div id="salida" ' +
    (v.estado === "finca" ? "hidden" : "") +
    '><div class="two"><div class="fld"><label for="f-ef">Fecha de salida</label><input id="f-ef" type="date" name="estadoFecha"' +
    RANGO_FECHA +
    ' value="' +
    esc(v.estadoFecha) +
    '"></div><div class="fld"><label for="f-en">Detalle</label><input id="f-en" name="estadoNota"' +
    tope("estadoNota") +
    ' value="' +
    esc(v.estadoNota) +
    '" placeholder="Comprador, precio, causa…"></div></div></div>'
  );
}
