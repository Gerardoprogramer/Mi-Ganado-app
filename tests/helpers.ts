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
