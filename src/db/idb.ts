import { DB_NAME, DB_VERSION, upgrade } from "./schema";
import type { Tabla, Tablas } from "../model/types";

/** Conexión abierta, o null si no hay (ver `falloBase`). */
export let db: IDBDatabase | null = null;
export const setDB = (d: IDBDatabase | null) => {
  db = d;
};

/**
 * Por qué no hay conexión:
 * - "sin-soporte": el navegador no deja guardar datos (por ejemplo, modo privado de algunos navegadores).
 * - "nueva-version": otra ventana abrió una versión más nueva de la app; esta cerró su conexión.
 * - "copia-vieja": la base es de una versión más nueva que esta copia de la app.
 * - "error": otro error al abrir.
 */
export type FalloBase = "sin-soporte" | "nueva-version" | "copia-vieja" | "error";
export let falloBase: FalloBase | null = null;
export const setFalloBase = (f: FalloBase | null) => {
  falloBase = f;
};

let alCerrar: () => void = () => {};
/** Qué hacer cuando otra ventana actualiza la base y esta conexión se cierra (la app registra mostrar el aviso). */
export const alCerrarPorVersion = (fn: () => void) => {
  alCerrar = fn;
};

/** Error de openDB con el motivo para el usuario. */
export class NoSeAbrio extends Error {
  constructor(
    readonly motivo: FalloBase,
    causa?: unknown,
  ) {
    super(motivo, { cause: causa });
  }
}

/** Si la actualización de la base tarda más que esto, se avisa «Actualizando Mi Ganado». */
export const MS_AVISO_ACTUALIZANDO = 2000;
/**
 * Abre la base y corre las migraciones que falten.
 * Si otra ventana con una versión vieja la tiene abierta, la actualización espera (no falla) y se llama
 * a `alBloquear` para pedirle al usuario que cierre las otras ventanas; sigue sola cuando se cierran.
 * Si una actualización de una base con datos tarda más de `msTardar`, se llama a `alTardar` (una vez)
 * para tapar la pantalla con «Actualizando Mi Ganado» hasta que termine.
 */
export function openDB(
  alBloquear?: () => void,
  alTardar?: () => void,
  msTardar = MS_AVISO_ACTUALIZANDO,
) {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const pararReloj = () => clearTimeout(reloj);
  return new Promise<IDBDatabase>((res, rej) => {
    if (!window.indexedDB) return rej(new NoSeAbrio("sin-soporte"));
    let r: IDBOpenDBRequest;
    try {
      r = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (e) {
      return rej(new NoSeAbrio("sin-soporte", e));
    }
    r.onupgradeneeded = (e) => {
      if (e.oldVersion > 0 && alTardar) reloj = setTimeout(alTardar, msTardar);
      upgrade(r.result, r.transaction!, e.oldVersion);
    };
    r.onblocked = () => alBloquear?.();
    r.onsuccess = () => {
      pararReloj();
      const d = r.result;
      // Otra ventana trae una versión nueva: cerrar para no bloquearla, y avisar.
      d.onversionchange = () => {
        d.close();
        if (db === d) {
          db = null;
          falloBase = "nueva-version";
        }
        alCerrar();
      };
      res(d);
    };
    r.onerror = () => {
      pararReloj();
      const n = r.error?.name;
      rej(
        new NoSeAbrio(
          n === "VersionError"
            ? "copia-vieja"
            : n === "SecurityError" || n === "InvalidStateError"
              ? "sin-soporte"
              : "error",
          r.error,
        ),
      );
    };
  });
}
/**
 * Una petición en su propia transacción. Resuelve cuando la transacción termina, no cuando sale la
 * petición: la falta de espacio llega al cerrar la transacción, con la petición ya dada por buena.
 */
const rq = <T>(n: Tabla, m: IDBTransactionMode, pedir: (s: IDBObjectStore) => IDBRequest) =>
  new Promise<T>((res, rej) => {
    const tx = db!.transaction(n, m),
      r = pedir(tx.objectStore(n));
    tx.oncomplete = () => res(r.result as T);
    tx.onabort = () => rej(tx.error ?? r.error ?? new Error("transacción cancelada"));
  });
export const getAll = <T extends Tabla>(n: T) => rq<Tablas[T][]>(n, "readonly", (s) => s.getAll());
export const getOne = <T extends Tabla>(n: T, k: IDBValidKey) =>
  rq<Tablas[T] | undefined>(n, "readonly", (s) => s.get(k));
export const put = <T extends Tabla>(n: T, v: Tablas[T]) =>
  rq<IDBValidKey>(n, "readwrite", (s) => s.put(v));
export const del = (n: Tabla, k: IDBValidKey) => rq<undefined>(n, "readwrite", (s) => s.delete(k));
export const clear = (n: Tabla) => rq<undefined>(n, "readwrite", (s) => s.clear());

/** Escrituras dentro de `enTransaccion`. No devuelven nada: el resultado es el de toda la transacción. */
export interface Escritura {
  put<T extends Tabla>(n: T, v: Tablas[T]): void;
  del(n: Tabla, k: IDBValidKey): void;
  clear(n: Tabla): void;
}
/**
 * Hace todas las escrituras de `fn` en una sola transacción readwrite: o se guardan todas o ninguna.
 * `fn` tiene que ser síncrona (una transacción de IndexedDB se cierra sola al esperar otra cosa):
 * prepara antes todo lo que requiera `await`.
 */
export function enTransaccion(tablas: Tabla[], fn: (w: Escritura) => void) {
  return new Promise<void>((res, rej) => {
    const tx = db!.transaction(tablas, "readwrite");
    tx.oncomplete = () => res();
    tx.onabort = () => rej(tx.error ?? new Error("transacción cancelada"));
    try {
      fn({
        put: (n, v) => {
          tx.objectStore(n).put(v);
        },
        del: (n, k) => {
          tx.objectStore(n).delete(k);
        },
        clear: (n) => {
          tx.objectStore(n).clear();
        },
      });
    } catch (e) {
      rej(e);
      tx.abort();
    }
  });
}
