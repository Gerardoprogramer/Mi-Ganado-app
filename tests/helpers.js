import { IDBFactory } from "fake-indexeddb";
import { db, setDB, openDB } from "../src/db/idb.js";

/** Base nueva y vacía para cada prueba. */
export async function baseNueva() {
  db?.close();
  globalThis.indexedDB = new IDBFactory();
  setDB(await openDB());
}

/** Lee todas las filas de una tabla. */
export const filas = n => new Promise((res, rej) => {
  const r = db.transaction(n).objectStore(n).getAll();
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
