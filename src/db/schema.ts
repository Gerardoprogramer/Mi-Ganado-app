// Esquema de IndexedDB con migraciones numeradas.
// MIGRACIONES[i] lleva la base de la versión i a la i+1; DB_VERSION es cuántas hay.
// Nunca cambiar ni quitar una migración ya publicada: para cambiar algo, agregar otra al final.
// Una migración no borra datos del usuario.
import type { Foto } from "../model/types";

export const DB_NAME = "mi-ganado";

/** Recibe la base y la transacción de la actualización (versionchange); todo lo que haga va dentro de ella. */
type Migracion = (d: IDBDatabase, tx: IDBTransaction) => void;

/** v1: las tablas originales. */
const v1: Migracion = (d) => {
  d.createObjectStore("animals", { keyPath: "id" });
  d.createObjectStore("photos", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("full", { keyPath: "id" });
  d.createObjectStore("events", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("reminders", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("meta", { keyPath: "k" });
};

/**
 * v2: fotos con miniatura pero sin foto completa (un guardado que se cortó antes de que fuera atómico).
 * Se conservan: la miniatura se copia como foto completa, así se ven en el visor y entran al respaldo.
 * Sus ids quedan en meta "fotosSoloMiniatura" para avisarlo en la pantalla Respaldo. No se borra nada.
 */
const v2: Migracion = (_d, tx) => {
  const fotos = tx.objectStore("photos"),
    full = tx.objectStore("full"),
    meta = tx.objectStore("meta");
  const k = full.getAllKeys();
  k.onsuccess = () => {
    const conCompleta = new Set(k.result),
      reparadas: string[] = [];
    const c = fotos.openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (cur) {
        const p = cur.value as Foto;
        if (!conCompleta.has(p.id) && p.thumb instanceof Blob) {
          full.put({ id: p.id, blob: p.thumb });
          reparadas.push(p.id);
        }
        cur.continue();
        return;
      }
      if (reparadas.length) meta.put({ k: "fotosSoloMiniatura", v: reparadas });
    };
  };
};

/**
 * v3: tabla `etapa` para restaurar por partes. Las fotos del respaldo se revisan y guardan ahí en tandas;
 * al final una sola transacción las pasa a las tablas reales. Si la app se cierra a mitad, al abrir
 * se vacía y los datos de siempre quedan intactos (ver backup/restore.ts).
 */
const v3: Migracion = (d) => {
  d.createObjectStore("etapa", { keyPath: "id" });
};

export const MIGRACIONES: readonly Migracion[] = [v1, v2, v3];
export const DB_VERSION = MIGRACIONES.length;

/** Corre, en orden, las migraciones que faltan desde `oldVersion` (0 en una instalación nueva). */
export function upgrade(d: IDBDatabase, tx: IDBTransaction, oldVersion: number) {
  for (let v = oldVersion; v < MIGRACIONES.length; v++) MIGRACIONES[v](d, tx);
}
