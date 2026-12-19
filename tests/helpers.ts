import { IDBFactory } from "fake-indexeddb";
import { db, setDB, openDB } from "../src/db/idb";
import type { Tabla, Tablas } from "../src/model/types";

/** Base nueva y vacía para cada prueba. */
export async function baseNueva() {
  db?.close();
  globalThis.indexedDB = new IDBFactory();
  setDB(await openDB());
}

/** Conexión abierta (falla si no hay). */
export const conexion = () => {
  if (!db) throw new Error("sin base");
  return db;
};

/** Lee todas las filas de una tabla. */
export const filas = <T extends Tabla>(n: T) =>
  new Promise<Tablas[T][]>((res, rej) => {
    const r = conexion().transaction(n).objectStore(n).getAll();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

/**
 * Espera hasta que `cond` se cumpla (puede ser async), con tope de `ms` milisegundos de verdad.
 * Mira entre vueltas del bucle de eventos (setTimeout 0), así que deja correr IndexedDB y las
 * acciones de la app. El tope se mide con performance.now(): varias pruebas congelan Date.
 * Si no se cumple a tiempo, falla diciendo qué se esperaba (en vez de seguir y fallar más adelante).
 */
export async function hastaQue(cond: () => unknown, que: string, ms = 3000): Promise<void> {
  const fin = performance.now() + ms;
  for (;;) {
    if (await cond()) return;
    if (performance.now() > fin) throw new Error("No pasó en " + ms + " ms: " + que);
    await new Promise((r) => setTimeout(r, 0));
  }
}
/** Hay una hoja abierta (la de más arriba, si hay varias). */
export const hojaAbierta = () => document.querySelector(".overlay .sheet");
/** Cuántas hojas hay abiertas. */
export const hojas = () => document.querySelectorAll(".overlay").length;
