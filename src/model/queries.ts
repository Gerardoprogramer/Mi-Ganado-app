import { S } from "../state";
import { today } from "../lib/dates";
import type { Animal, Foto } from "./types";
import { categoriaDe } from "./cuentas";
import { alquileresPorPagar, contexto, vencidosAlquiler } from "./alquiler";

export const byId = (id: string | null) => S.animals.find((a) => a.id === id);
// Fotos agrupadas por animal y ordenadas. Se arman una vez por render (el router y la lista llaman a
// olvidarIndiceFotos) o cuando S.photos cambia: con 1000 animales, filtrar todas las fotos por cada
// tarjeta eran millones de pasos por tecla en el buscador.
let indice: Map<string, Foto[]> | null = null,
  de: Foto[] | null = null;
/** Vuelve a armar el índice en el próximo uso (por ejemplo, al editar la fecha de una foto en su lugar). */
export const olvidarIndiceFotos = () => {
  indice = null;
};
function fotosPorAnimal() {
  if (!indice || de !== S.photos) {
    const m = new Map<string, Foto[]>();
    for (const p of S.photos) {
      const l = m.get(p.animalId);
      if (l) l.push(p);
      else m.set(p.animalId, [p]);
    }
    for (const l of m.values())
      l.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creado - b.creado);
    indice = m;
    de = S.photos;
  }
  return indice;
}
/** Fotos del animal, de la más vieja a la más nueva (copia: se puede ordenar o invertir). */
export const photosOf = (id: string | null) =>
  id === null ? [] : [...(fotosPorAnimal().get(id) ?? [])];
export const coverOf = (a: Animal) => {
  const ph = photosOf(a.id);
  return ph.find((p) => p.id === a.portadaId) || ph[ph.length - 1] || null;
};
/** Nombre del potrero con ese id, o "" si no tiene (o si el potrero ya no existe). */
export const nombrePotrero = (id: string) =>
  (id && S.potreros.find((p) => p.id === id)?.nombre) || "";
/** Nombre de una categoría (fija o propia, también archivada). Si no existe, lo dice: es un dato suelto. */
export const nombreCategoria = (id: string) =>
  categoriaDe(id, S.categorias)?.nombre ?? "Categoría que ya no existe";
export const nombreA = (a: Animal) =>
  a.arete ? "Arete " + a.arete : a.nombre || "Sin identificar";
/** Recordatorios sin hacer de animales en finca, por fecha. */
export const pendientes = () =>
  S.reminders
    .filter((r) => !r.hecho && byId(r.animalId) && byId(r.animalId)!.estado === "finca")
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
/** Recordatorios para hoy o vencidos. */
export const urgentes = () => pendientes().filter((r) => r.fecha <= today()).length;
/** Pagos de alquiler vencidos (vencen hoy o antes) de potreros sin archivar. */
export const alquileresVencidos = (hoy = today()) =>
  vencidosAlquiler(
    alquileresPorPagar(
      S.potreros,
      S.pagosAlquiler,
      contexto(S.animals, S.events, S.movimientos),
      hoy,
    ),
  );
