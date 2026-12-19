// Datos que quedaron sin dueño: filas que la app ya no muestra porque su animal, su foto o su
// categoría no existe.
// No se borran solos: se cuentan en la pantalla Respaldo y solo se limpian si el usuario lo pide.
import { db } from "./idb";
import { esFija } from "../model/cuentas";
import { idCompra, ingresoDeVenta, recuperado } from "../model/ventas";
import { CAT_ALQUILER, gastoDeAlquiler } from "../model/alquiler";
import type { Movimiento, PagoAlquiler, Venta } from "../model/types";

export interface Huerfanos {
  /** Fotos completas sin su fila en `photos` (no se sabe de qué animal son). */
  full: IDBValidKey[];
  /** Fotos, registros y recordatorios de un animal que ya no existe. */
  photos: IDBValidKey[];
  events: IDBValidKey[];
  reminders: IDBValidKey[];
  /**
   * Gastos e ingresos de una categoría que no existe (ni fija ni propia), el precio de compra de un
   * animal que ya no existe y el ingreso de una venta que ya no existe.
   */
  movimientos: IDBValidKey[];
  /** Ventas sin su ingreso: «Limpiar» no las borra, les vuelve a hacer el ingreso. */
  ventasSinIngreso: Venta[];
  /** Pagos de alquiler sin su gasto: «Limpiar» les vuelve a hacer el gasto. */
  pagosSinGasto: PagoAlquiler[];
  /** Gastos de alquiler sin su pago: «Limpiar» los deja como gastos anotados a mano. */
  gastosSinPago: Movimiento[];
  /** Pagos de alquiler de un potrero que ya no existe: «Limpiar» los borra (su gasto queda, a mano). */
  pagos: PagoAlquiler[];
}
export const totalHuerfanos = (h: Huerfanos) =>
  h.full.length +
  h.photos.length +
  h.events.length +
  h.reminders.length +
  h.movimientos.length +
  h.ventasSinIngreso.length +
  h.pagosSinGasto.length +
  h.gastosSinPago.length +
  h.pagos.length;

const CON_ANIMAL = ["photos", "events", "reminders"] as const;
export const TABLAS_HUERFANOS = [
  "animals",
  "photos",
  "full",
  "events",
  "reminders",
  "categorias",
  "movimientos",
  "ventas",
  "potreros",
  "pagosAlquiler",
] as const;

/**
 * Busca huérfanos dentro de `tx` leyendo solo claves (no carga fotos), y llama a `listo` dentro de la
 * misma transacción, así se puede borrar ahí mismo lo que se encontró.
 */
function buscar(tx: IDBTransaction, listo: (h: Huerfanos) => void) {
  const animales = new Set<IDBValidKey>(),
    fotos = new Set<IDBValidKey>();
  let fullKeys: IDBValidKey[] = [],
    categorias = new Set<IDBValidKey>(),
    movimientos: Movimiento[] = [],
    ventas: Venta[] = [],
    potreros = new Set<IDBValidKey>(),
    pagos: PagoAlquiler[] = [];
  const filas: Record<
    (typeof CON_ANIMAL)[number],
    { todas: IDBValidKey[]; conAnimal: [IDBValidKey, IDBValidKey][] }
  > = {
    photos: { todas: [], conAnimal: [] },
    events: { todas: [], conAnimal: [] },
    reminders: { todas: [], conAnimal: [] },
  };
  let pendientes = 7 + CON_ANIMAL.length * 2;
  const fin = () => {
    if (--pendientes) return;
    for (const k of filas.photos.todas) fotos.add(k);
    const sinPotrero = pagos.filter((x) => !potreros.has(x.potreroId));
    const pagoDe = (m: Movimiento) =>
      pagos.find((x) => x.id === m.refId && x.movimientoId === m.id && potreros.has(x.potreroId));
    const h: Huerfanos = {
      full: fullKeys.filter((k) => !fotos.has(k)),
      photos: [],
      events: [],
      reminders: [],
      movimientos: movimientos
        .filter(
          (m) =>
            (!esFija(m.categoriaId) && !categorias.has(m.categoriaId)) ||
            (m.origen === "compra" &&
              !(animales.has(m.animalId) && m.id === idCompra(m.animalId))) ||
            (m.origen === "venta" &&
              !ventas.some((v) => v.id === m.refId && v.movimientoId === m.id)),
        )
        .map((m) => m.id),
      ventasSinIngreso: ventas.filter(
        (v) => !movimientos.some((m) => m.id === v.movimientoId && m.origen === "venta"),
      ),
      pagosSinGasto: pagos.filter(
        (x) =>
          potreros.has(x.potreroId) &&
          !movimientos.some((m) => m.id === x.movimientoId && m.origen === "alquiler"),
      ),
      gastosSinPago: movimientos.filter((m) => m.origen === "alquiler" && !pagoDe(m)),
      pagos: sinPotrero,
    };
    for (const n of CON_ANIMAL) {
      const vivas = new Set(
        filas[n].conAnimal.filter(([, a]) => animales.has(a)).map(([id]) => id),
      );
      h[n] = filas[n].todas.filter((id) => !vivas.has(id)); // incluye filas sin animalId (no están en el índice)
    }
    listo(h);
  };
  const ka = tx.objectStore("animals").getAllKeys();
  ka.onsuccess = () => {
    for (const k of ka.result) animales.add(k);
    fin();
  };
  const kf = tx.objectStore("full").getAllKeys();
  kf.onsuccess = () => {
    fullKeys = kf.result;
    fin();
  };
  const kc = tx.objectStore("categorias").getAllKeys();
  kc.onsuccess = () => {
    categorias = new Set(kc.result);
    fin();
  };
  // Los movimientos son filas chicas (sin fotos): se leen enteros para ver su categoría.
  const km = tx.objectStore("movimientos").getAll();
  km.onsuccess = () => {
    movimientos = km.result as Movimiento[];
    fin();
  };
  const kv = tx.objectStore("ventas").getAll();
  kv.onsuccess = () => {
    ventas = kv.result as Venta[];
    fin();
  };
  const kp = tx.objectStore("potreros").getAllKeys();
  kp.onsuccess = () => {
    potreros = new Set(kp.result);
    fin();
  };
  const kpa = tx.objectStore("pagosAlquiler").getAll();
  kpa.onsuccess = () => {
    pagos = kpa.result as PagoAlquiler[];
    fin();
  };
  for (const n of CON_ANIMAL) {
    const t = tx.objectStore(n).getAllKeys();
    t.onsuccess = () => {
      filas[n].todas = t.result;
      fin();
    };
    const c = tx.objectStore(n).index("animalId").openKeyCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (cur) {
        filas[n].conAnimal.push([cur.primaryKey, cur.key]);
        cur.continue();
      } else fin();
    };
  }
}
function correr<T>(modo: IDBTransactionMode, fn: (tx: IDBTransaction, h: Huerfanos) => T) {
  return new Promise<T>((res, rej) => {
    const tx = db!.transaction([...TABLAS_HUERFANOS], modo);
    let r: T;
    tx.oncomplete = () => res(r);
    tx.onabort = () => rej(tx.error ?? new Error("transacción cancelada"));
    buscar(tx, (h) => {
      try {
        r = fn(tx, h);
      } catch (e) {
        rej(e);
        try {
          tx.abort();
        } catch {
          /* ya terminó */
        }
      }
    });
  });
}

/** Cuenta los huérfanos sin cambiar nada. */
export const contarHuerfanos = () => correr("readonly", (_tx, h) => h);

/**
 * Borra los huérfanos (y la foto completa de cada foto huérfana) en una sola transacción. A cada venta
 * sin ingreso y a cada pago sin gasto les vuelve a hacer el suyo; un gasto de alquiler sin pago (o
 * de un pago que se borra por no tener potrero) queda como gasto anotado a mano, con id `rec-…` (como
 * en el respaldo): así un pago nuevo de ese período no lo pisa. Devuelve cuántos
 * datos sueltos arregló.
 */
export const limpiarHuerfanos = () =>
  correr("readwrite", (tx, h) => {
    for (const k of h.full) tx.objectStore("full").delete(k);
    for (const k of h.photos) {
      tx.objectStore("photos").delete(k);
      tx.objectStore("full").delete(k);
    }
    for (const k of h.events) tx.objectStore("events").delete(k);
    for (const k of h.reminders) tx.objectStore("reminders").delete(k);
    for (const k of h.movimientos) tx.objectStore("movimientos").delete(k);
    for (const v of h.ventasSinIngreso) tx.objectStore("movimientos").put(ingresoDeVenta(v));
    for (const x of h.pagosSinGasto) tx.objectStore("movimientos").put(gastoDeAlquiler(x));
    for (const x of h.pagos) tx.objectStore("pagosAlquiler").delete(x.id);
    for (const m of h.gastosSinPago) {
      tx.objectStore("movimientos").delete(m.id);
      tx.objectStore("movimientos").put(
        recuperado(m, CAT_ALQUILER, "Alquiler de potrero (recuperado)"),
      );
    }
    return totalHuerfanos(h);
  });
