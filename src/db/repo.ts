import { db, put, enTransaccion } from "./idb";
import { S } from "../state";
import { byId } from "../model/queries";
import { uid } from "../lib/text";
import { today } from "../lib/dates";
import { resolverPotrero } from "../model/potreros";
import type {
  Animal,
  Categoria,
  Evento,
  FotoProcesada,
  Movimiento,
  Potrero,
  Recordatorio,
} from "../model/types";
import { categoriaDe, MONTO_MAX, nombreCategoriaUsado, PREFIJO_FIJA } from "../model/cuentas";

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
/** Lo que se guarda junto con el animal: un potrero nuevo escrito en el formulario y su «Cambio de potrero». */
export interface ExtrasAnimal {
  potrero?: Potrero | null;
  evento?: Evento | null;
}
/**
 * Guarda un animal (nuevo o editado) con sus fotos nuevas, y el potrero y el cambio de potrero si hay,
 * en una sola transacción: si algo falla, no queda nada y se puede volver a intentar sin duplicar.
 * Si no tiene portada, la primera foto nueva pasa a serlo. Devuelve el animal tal como quedó guardado.
 */
export async function guardarAnimal(a: Animal, fotos: FotoNueva[] = [], extras: ExtrasAnimal = {}) {
  const filas = filasFotos(a.id, fotos);
  const guardado: Animal = { ...a, portadaId: a.portadaId ?? filas[0]?.foto.id ?? null };
  await enTransaccion(["animals", "photos", "full", "potreros", "events"], (w) => {
    if (extras.potrero) w.put("potreros", extras.potrero);
    if (extras.evento) w.put("events", extras.evento);
    w.put("animals", guardado);
    for (const f of filas) {
      w.put("photos", f.foto);
      w.put("full", f.full);
    }
  });
  return guardado;
}

export const CAMBIO_POTRERO = "Cambio de potrero";

/**
 * Potrero del animal al guardar el formulario. `texto` es lo que se escribió en «Potrero actual».
 * Si el potrero cambió (nuevo animal con potrero, o uno distinto al que tenía), se registra un
 * «Cambio de potrero» con fecha de hoy: así el historial dice desde cuándo está ahí (lo necesitan
 * los alquileres). Si no cambió, o se dejó vacío, no se registra nada.
 * Con el cambio nuevo manda el historial, como siempre: si ya había un cambio con fecha futura, ese sigue siendo el potrero.
 */
export function potreroAlGuardar(
  a: Animal,
  antes: Animal | null | undefined,
  texto: string,
  potreros: Potrero[],
  events: Evento[],
  hoy = today(),
  ahora = Date.now(),
): { potreroId: string } & Required<ExtrasAnimal> {
  const r = resolverPotrero(texto, potreros, ahora);
  if (!r.id || r.id === (antes?.potreroId ?? ""))
    return { potreroId: r.id, potrero: r.nuevo, evento: null };
  const evento: Evento = {
    id: uid(),
    animalId: a.id,
    tipo: CAMBIO_POTRERO,
    fecha: hoy,
    detalle: "",
    peso: "",
    potreroId: r.id,
    creado: ahora,
  };
  const segun = potreroSegunHistorial(a.id, [...events, evento]);
  return { potreroId: segun ?? r.id, potrero: r.nuevo, evento };
}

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
const TODAS = [
  "animals",
  "photos",
  "full",
  "events",
  "reminders",
  "potreros",
  "categorias",
  "movimientos",
  "meta",
] as const;
export function borrarTodo() {
  return enTransaccion([...TODAS], (w) => {
    for (const n of TODAS) w.clear(n);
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
  if (a && p !== null && a.potreroId !== p) {
    a.potreroId = p;
    await put("animals", a);
  }
}
/** Id del potrero del "Cambio de potrero" más reciente de `events` para el animal (por fecha y hora de creación), o null si no hay. */
export function potreroSegunHistorial(animalId: string, events: Evento[]) {
  const ultimo = events
    .filter((e) => e.animalId === animalId && e.tipo === CAMBIO_POTRERO && e.potreroId)
    .sort((x, y) => y.fecha.localeCompare(x.fecha) || y.creado - x.creado)[0];
  return ultimo ? ultimo.potreroId : null;
}
/** Copia del animal con el potrero que dice `events`, o null si no hay que cambiarlo. */
function conPotrero(animalId: string, events: Evento[]): Animal | null {
  const a = byId(animalId),
    p = potreroSegunHistorial(animalId, events);
  return a && p !== null && a.potreroId !== p ? { ...a, potreroId: p } : null;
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
 * Guarda un registro (nuevo o editado), el recordatorio de "repetir" si hay, el potrero nuevo que se
 * escribió en el registro, y el potrero del animal si cambia por un "Cambio de potrero" (antes o después de editar).
 */
export function guardarRegistro(
  rec: Evento,
  rem: Recordatorio | null,
  tipoAnterior?: string,
  potreroNuevo?: Potrero | null,
) {
  const a = esCambioPotrero(rec.tipo, tipoAnterior)
    ? conPotrero(rec.animalId, [...S.events.filter((e) => e.id !== rec.id), rec])
    : null;
  return enTransaccion(["events", "reminders", "animals", "potreros"], (w) => {
    if (potreroNuevo) w.put("potreros", potreroNuevo);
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

// Potreros: renombrar es un solo cambio (animales y registros los apuntan por id).

/** Ya hay otro potrero con ese nombre exacto. */
export class PotreroRepetido extends Error {
  override name = "PotreroRepetido";
}
/** El potrero todavía lo usan animales o registros: no se puede borrar (sí unir con otro). */
export class PotreroEnUso extends Error {
  override name = "PotreroEnUso";
}
/** Guarda un potrero nuevo o con otro nombre. El nombre va sin espacios en los bordes y no puede repetir uno exacto. */
export function guardarPotrero(p: Potrero) {
  const nombre = p.nombre.trim();
  if (!nombre) return Promise.reject(new Error("potrero sin nombre"));
  if (S.potreros.some((x) => x.id !== p.id && x.nombre === nombre))
    return Promise.reject(new PotreroRepetido(nombre));
  return put("potreros", { ...p, nombre });
}
/**
 * Recorre animales y registros dentro de `tx` y, a los que apuntan a `origen`, les pone `destino`
 * (o, con destino null, solo los cuenta). Llama a `listo` con cuántos encontró, dentro de la misma transacción.
 */
function recorrerUsos(
  tx: IDBTransaction,
  origen: string,
  destino: string | null,
  listo: (animales: number, registros: number) => void,
) {
  const n = { animals: 0, events: 0 };
  const pasar = (t: "animals" | "events", luego: () => void) => {
    const c = tx.objectStore(t).openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (!cur) return luego();
      const f = cur.value as Animal | Evento;
      if (f.potreroId === origen) {
        n[t]++;
        if (destino !== null) cur.update({ ...f, potreroId: destino });
      }
      cur.continue();
    };
  };
  pasar("animals", () => pasar("events", () => listo(n.animals, n.events)));
}
/** Corre `fn` en una transacción sobre animales, registros y potreros; si lanza, se cancela entera. */
function enTxPotreros(fn: (tx: IDBTransaction, fallo: (e: unknown) => void) => void) {
  return new Promise<void>((res, rej) => {
    const tx = db!.transaction(["animals", "events", "potreros"], "readwrite");
    let motivo: unknown = null;
    tx.oncomplete = () => res();
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      motivo = e;
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    try {
      fn(tx, fallo);
    } catch (e) {
      fallo(e);
    }
  });
}
/**
 * Une dos potreros: los animales y registros de `origen` pasan a `destino` y `origen` desaparece.
 * Todo en una sola transacción, buscando en la base (no en S): no queda nadie apuntando al que se borró.
 */
export function unirPotreros(origen: string, destino: string) {
  if (origen === destino) return Promise.reject(new Error("es el mismo potrero"));
  return enTxPotreros((tx, fallo) => {
    const g = tx.objectStore("potreros").get(destino);
    g.onsuccess = () => {
      if (!g.result) return fallo(new Error("el potrero de destino no existe"));
      recorrerUsos(tx, origen, destino, () => {
        tx.objectStore("potreros").delete(origen);
      });
    };
  });
}
/** Borra un potrero que nadie usa. Si algún animal o registro lo apunta, falla con PotreroEnUso y no cambia nada. */
export function borrarPotrero(id: string) {
  return enTxPotreros((tx, fallo) => {
    recorrerUsos(tx, id, null, (animales, registros) => {
      if (animales || registros) return fallo(new PotreroEnUso(animales + " / " + registros));
      tx.objectStore("potreros").delete(id);
    });
  });
}

// Cuentas: movimientos (gastos e ingresos) y categorías propias.

/**
 * Guarda un gasto o un ingreso. Lo mismo que exige el respaldo: monto entero de 1 a 100 000 000 000
 * y una categoría que existe, del mismo tipo. Así nada que no se pueda restaurar llega a la base.
 */
export function guardarMovimiento(m: Movimiento) {
  if (!Number.isSafeInteger(m.monto) || m.monto < 1 || m.monto > MONTO_MAX)
    return Promise.reject(new Error("monto inválido: " + m.monto));
  const c = categoriaDe(m.categoriaId, S.categorias);
  // Las automáticas (Venta de animales) solo las pone la app: el respaldo las rechaza a mano.
  if (c?.tipo !== m.tipo || (c as { automatica?: boolean }).automatica)
    return Promise.reject(new Error("categoría inválida: " + m.categoriaId));
  if (m.origen !== "manual" || m.animalId || m.refId)
    return Promise.reject(new Error("por ahora solo movimientos anotados a mano"));
  return put("movimientos", m);
}
/** Borra un movimiento. */
export const borrarMovimiento = (id: string) =>
  enTransaccion(["movimientos"], (w) => w.del("movimientos", id));

/** Ya hay otra categoría del mismo tipo con ese nombre (mayúsculas y tildes no cuentan, y las fijas también valen). */
export class CategoriaRepetida extends Error {
  override name = "CategoriaRepetida";
}
/** La categoría tiene movimientos: no se puede borrar (sí archivar). */
export class CategoriaEnUso extends Error {
  override name = "CategoriaEnUso";
}
/** Guarda una categoría propia nueva, con otro nombre o archivada. Nunca una fija. */
export function guardarCategoria(c: Categoria) {
  const nombre = c.nombre.trim();
  if (!nombre) return Promise.reject(new Error("categoría sin nombre"));
  if (c.id.startsWith(PREFIJO_FIJA)) return Promise.reject(new Error("las fijas no se cambian"));
  if (nombreCategoriaUsado(nombre, c.tipo, S.categorias, c.id))
    return Promise.reject(new CategoriaRepetida(nombre));
  return put("categorias", { ...c, nombre });
}
/**
 * Borra una categoría propia que ningún movimiento usa. Lo busca en la base dentro de la misma
 * transacción: si alguno la usa, falla con CategoriaEnUso y no cambia nada.
 */
export function borrarCategoria(id: string) {
  return new Promise<void>((res, rej) => {
    const tx = db!.transaction(["movimientos", "categorias"], "readwrite");
    let motivo: unknown = null;
    tx.oncomplete = () => res();
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const c = tx.objectStore("movimientos").openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (cur) {
        if ((cur.value as Movimiento).categoriaId === id) {
          motivo = new CategoriaEnUso(id);
          tx.abort();
          return;
        }
        cur.continue();
        return;
      }
      tx.objectStore("categorias").delete(id);
    };
  });
}
