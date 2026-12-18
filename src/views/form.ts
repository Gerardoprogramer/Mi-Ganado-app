import { borradorURL, soltarBorrador } from "../photos/urls";
import type { Animal } from "../model/types";
import { esc } from "../lib/dom";
import { RAZAS, MAX_EDAD_MESES } from "../model/constants";
import { FECHA_MAX, FECHA_MIN, LIMITES } from "../backup/validar";
import { byId, nombrePotrero } from "../model/queries";
import { ordenarPotreros } from "../model/potreros";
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
/** Rango de los campos de fecha. */
export const RANGO_FECHA = ' min="' + FECHA_MIN + '" max="' + FECHA_MAX + '"';
export function viewForm(id: string | null) {
  const a = id ? byId(id) : null;
  if (id && !a) return viewAnimal(id);
  if (!ui.draft || ui.draft.forId !== (id || null)) {
    soltarBorrador();
    ui.draft = { forId: id || null, photos: [] };
  }
  const v: Partial<Animal> = a || { estado: "finca", sexo: "H" };
  const pots = ordenarPotreros(S.potreros).map((p) => p.nombre);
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
    "</datalist></div>" +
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
    '" placeholder="Comprador, precio, causa…"></div></div></div>' +
    '<div class="fld"><label for="f-notas">Notas</label><textarea id="f-notas" name="notas"' +
    tope("notas") +
    ' placeholder="Cualquier cosa que quieras recordar">' +
    esc(v.notas) +
    "</textarea></div>" +
    '<button class="btn primary block" type="submit">Guardar</button></form>'
  );
}
