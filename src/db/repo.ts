import { db, put, enTransaccion } from "./idb";
import { S } from "../state";
import { byId } from "../model/queries";
import { uid } from "../lib/text";
import type { Animal, Evento, FotoProcesada, Recordatorio } from "../model/types";

/** Foto ya procesada (completa y miniatura), lista para guardar. */
export type FotoNueva = FotoProcesada & { fecha: string; nota?: string };
/** Filas de `photos` y `full` (mismo id) para fotos nuevas de un animal. */
export function filasFotos(animalId: string, fotos: FotoNueva[]) {
  return fotos.map((f) => {
    const id = uid();
    return {
      foto: {
        id,
        animalId,
        fecha: f.fecha,
        nota: f.nota || "",
        thumb: f.thumb,
        creado: Date.now(),
      },
      full: { id, blob: f.full },
    };
  });
}
/**
 * Guarda un animal (nuevo o editado) con sus fotos nuevas en una sola transacción:
 * si algo falla, no queda ni el animal ni ninguna foto, y se puede volver a intentar sin duplicar.
 * Si no tiene portada, la primera foto nueva pasa a serlo. Devuelve el animal tal como quedó guardado.
 */
export async function guardarAnimal(a: Animal, fotos: FotoNueva[] = []) {
  const filas = filasFotos(a.id, fotos);
  const guardado: Animal = { ...a, portadaId: a.portadaId ?? filas[0]?.foto.id ?? null };
  await enTransaccion(["animals", "photos", "full"], (w) => {
    w.put("animals", guardado);
    for (const f of filas) {
      w.put("photos", f.foto);
      w.put("full", f.full);
    }
  });
  return guardado;
}

const CAMBIO_POTRERO = "Cambio de potrero";

/** Borra un animal con sus fotos (miniatura y completa), registros y recordatorios, en una sola transacción. */
export function borrarAnimal(aid: string) {
  return new Promise<void>((res, rej) => {
    // Lo que se borra se busca en la base (índice animalId) dentro de la misma transacción, no en S:
    // así no queda nada huérfano aunque la copia en memoria esté desactualizada.
    const tx = db!.transaction(["photos", "full", "events", "reminders", "animals"], "readwrite");
    tx.oncomplete = () => res();
    tx.onabort = () => rej(tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      rej(e);
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    for (const n of ["photos", "events", "reminders"] as const) {
      const r = tx.objectStore(n).index("animalId").getAllKeys(aid);
      r.onsuccess = () => {
        try {
          for (const k of r.result) {
            tx.objectStore(n).delete(k);
            if (n === "photos") tx.objectStore("full").delete(k);
          }
        } catch (e) {
          fallo(e);
        }
      };
    }
    try {
      tx.objectStore("animals").delete(aid);
    } catch (e) {
      fallo(e);
    }
  });
}
/** Vacía todas las tablas, incluida `meta`, en una sola transacción. */
export function borrarTodo() {
  return enTransaccion(["animals", "photos", "full", "events", "reminders", "meta"], (w) => {
    for (const n of ["animals", "photos", "full", "events", "reminders", "meta"] as const)
      w.clear(n);
  });
}
/** ¿El registro (antes o después de editarlo) es un cambio de potrero? */
export const esCambioPotrero = (...tipos: (string | undefined)[]) => tipos.includes(CAMBIO_POTRERO);
/**
 * Pone en el animal el potrero del "Cambio de potrero" más reciente de su historial
 * (por fecha y, si empatan, por hora de creación). Usa `S.events`, así que hay que llamarla
 * con S ya actualizado. Si no queda ningún cambio, deja el potrero como está:
 * el valor anterior a los cambios no se guarda en ningún lado.
 */
export async function sincronizarPotrero(animalId: string) {
  const a = byId(animalId),
    p = potreroSegunHistorial(animalId, S.events);
  if (a && p !== null && a.potrero !== p) {
    a.potrero = p;
    await put("animals", a);
  }
}
/** Potrero del "Cambio de potrero" más reciente de `events` para el animal (por fecha y hora de creación), o null si no hay. */
export function potreroSegunHistorial(animalId: string, events: Evento[]) {
  const ultimo = events
    .filter((e) => e.animalId === animalId && e.tipo === CAMBIO_POTRERO && e.potrero)
    .sort((x, y) => y.fecha.localeCompare(x.fecha) || y.creado - x.creado)[0];
  return ultimo ? ultimo.potrero : null;
}
/** Copia del animal con el potrero que dice `events`, o null si no hay que cambiarlo. */
function conPotrero(animalId: string, events: Evento[]): Animal | null {
  const a = byId(animalId),
    p = potreroSegunHistorial(animalId, events);
  return a && p !== null && a.potrero !== p ? { ...a, potrero: p } : null;
}

// Cada acción del usuario es una sola transacción: si se corta a mitad, no queda nada a medias.
// Después de cada una hay que recargar S (loadAll), porque estas funciones no lo tocan.

/** El animal ya no está en la base (se borró mientras se preparaban sus fotos). */
export class AnimalNoEsta extends Error {
  override name = "AnimalNoEsta";
}
/**
 * Agrega fotos a un animal; si no tenía portada, la primera nueva pasa a serlo. Devuelve los ids nuevos.
 * El animal se lee dentro de la misma transacción, no de memoria: preparar las fotos tarda, y en ese
 * rato el animal pudo editarse (no se pisa la edición) o borrarse (falla con AnimalNoEsta y no lo revive).
 */
export function agregarFotos(animalId: string, fotos: FotoNueva[]) {
  return new Promise<string[]>((res, rej) => {
    const filas = filasFotos(animalId, fotos);
    const tx = db!.transaction(["animals", "photos", "full"], "readwrite");
    let motivo: unknown = null;
    tx.oncomplete = () => res(filas.map((f) => f.foto.id));
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      motivo = e;
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    const g = tx.objectStore("animals").get(animalId);
    g.onsuccess = () => {
      try {
        const a = g.result as Animal | undefined;
        if (!a) return fallo(new AnimalNoEsta());
        for (const f of filas) {
          tx.objectStore("photos").put(f.foto);
          tx.objectStore("full").put(f.full);
        }
        if (!a.portadaId && filas.length)
          tx.objectStore("animals").put({ ...a, portadaId: filas[0].foto.id });
      } catch (e) {
        fallo(e);
      }
    };
  });
}
/** Borra una foto (miniatura y completa) y, si era la portada, la quita del animal. */
export function borrarFoto(a: Animal, fotoId: string) {
  const sinPortada = a.portadaId === fotoId ? { ...a, portadaId: null } : null;
  return enTransaccion(["photos", "full", "animals"], (w) => {
    w.del("photos", fotoId);
    w.del("full", fotoId);
    if (sinPortada) w.put("animals", sinPortada);
  });
}
/**
 * Guarda un registro (nuevo o editado), el recordatorio de "repetir" si hay, y el potrero del animal
 * si cambia por un "Cambio de potrero" (antes o después de editar).
 */
export function guardarRegistro(rec: Evento, rem: Recordatorio | null, tipoAnterior?: string) {
  const a = esCambioPotrero(rec.tipo, tipoAnterior)
    ? conPotrero(rec.animalId, [...S.events.filter((e) => e.id !== rec.id), rec])
    : null;
  return enTransaccion(["events", "reminders", "animals"], (w) => {
    w.put("events", rec);
    if (rem) w.put("reminders", rem);
    if (a) w.put("animals", a);
  });
}
/** Borra un registro y, si era un cambio de potrero, deja el potrero del cambio anterior. */
export function borrarRegistro(ev: Evento) {
  const a = esCambioPotrero(ev.tipo)
    ? conPotrero(
        ev.animalId,
        S.events.filter((e) => e.id !== ev.id),
      )
    : null;
  return enTransaccion(["events", "animals"], (w) => {
    w.del("events", ev.id);
    if (a) w.put("animals", a);
  });
}
