import type { Recordatorio } from "../model/types";
import { today, fmt, daysDiff } from "../lib/dates";
import { esc } from "../lib/dom";
import { byId, nombreA } from "../model/queries";
import { DETALLE_ENTRADA } from "../model/alquiler";

/**
 * Aviso de la entrada anotada al salir (formulario y hoja de registro): se ve antes de guardar.
 * `potrero` es el nombre del potrero alquilado de donde sale; `fecha`, desde cuándo ya se cobraba.
 */
export const textoEntrada = (potrero: string, fecha: string) =>
  "No tenía fecha de entrada a " +
  potrero +
  ": se anota que entró el " +
  fmt(fecha) +
  " (desde ese día ya se cobraba), con el detalle «" +
  DETALLE_ENTRADA +
  "». Si sabes la fecha real, corrígela en su historial.";

export function fechaTag(f: string) {
  const d = daysDiff(f, today());
  if (d < 0)
    return '<span class="late">Vencido hace ' + -d + (d === -1 ? " día" : " días") + "</span>";
  if (d === 0) return '<span class="today">Hoy</span>';
  if (d === 1) return "Mañana";
  return esc(fmt(f));
}

export function remRow(r: Recordatorio, showAnimal?: boolean) {
  const a = byId(r.animalId);
  // Dos botones hermanos (no uno dentro del otro): marcar hecho, y abrir el recordatorio o el animal.
  return (
    '<div class="row">' +
    '<button type="button" class="check ' +
    (r.hecho ? "done" : "") +
    '" data-act="rem-toggle" data-id="' +
    esc(r.id) +
    '" aria-label="' +
    (r.hecho ? "Marcar como pendiente: " : "Marcar como hecho: ") +
    esc(r.texto) +
    '">' +
    (r.hecho ? "✓" : "") +
    "</button>" +
    '<button type="button" class="row-main grow" data-act="' +
    (showAnimal ? "go" : "rem-edit") +
    '" data-v="animal-' +
    esc(r.animalId) +
    '" data-id="' +
    esc(r.id) +
    '">' +
    (showAnimal && a
      ? '<span class="tp">' +
        esc(nombreA(a)) +
        (a.nombre && a.arete ? " · " + esc(a.nombre) : "") +
        "</span>"
      : "") +
    '<span class="' +
    (showAnimal ? "tx" : "tp") +
    '">' +
    esc(r.texto) +
    '</span><span class="dt">' +
    (r.hecho ? "Hecho " + esc(fmt(r.hechoFecha || r.fecha)) : fechaTag(r.fecha)) +
    "</span></button></div>"
  );
}
