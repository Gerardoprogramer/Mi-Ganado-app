// Ayudas para probar las migraciones v3 → v4 (potreros como tabla), v4 → v5 (cuentas) y v5 → v6
// (ventas y origen de los animales): los esquemas v3, v4 y v5 congelados, escribir y leer la base sin el código de la app, y la regla de «no perder nada»
// que se revisa tabla por tabla.
import { expect } from "vitest";
import { DB_NAME } from "../src/db/schema";
import { crc32 } from "../src/backup/zip";

/**
 * Esquema v3 tal como se publicó (v1 más la tabla `etapa`; la v2 no cambió tablas).
 * Congelado: no importar de src, que ya va en otra versión.
 */
export function crearV3(d: IDBDatabase) {
  d.createObjectStore("animals", { keyPath: "id" });
  d.createObjectStore("photos", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("full", { keyPath: "id" });
  d.createObjectStore("events", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("reminders", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("meta", { keyPath: "k" });
  d.createObjectStore("etapa", { keyPath: "id" });
}
export const TABLAS_V3 = [
  "animals",
  "photos",
  "full",
  "events",
  "reminders",
  "meta",
  "etapa",
] as const;

/** Esquema v4 tal como se publicó: el v3 más la tabla `potreros`. Congelado, igual que el v3. */
export function crearV4(d: IDBDatabase) {
  crearV3(d);
  d.createObjectStore("potreros", { keyPath: "id" });
}
export const TABLAS_V4 = [...TABLAS_V3, "potreros"] as const;

/** Esquema v5 tal como se publicó: el v4 más `categorias` y `movimientos` (índices fecha y animalId). Congelado. */
export function crearV5(d: IDBDatabase) {
  crearV4(d);
  d.createObjectStore("categorias", { keyPath: "id" });
  const m = d.createObjectStore("movimientos", { keyPath: "id" });
  m.createIndex("fecha", "fecha");
  m.createIndex("animalId", "animalId");
}
export const TABLAS_V5 = [...TABLAS_V4, "categorias", "movimientos"] as const;

/**
 * Las pruebas de las migraciones de antes (v4, v5) abren la app en la versión actual, y la v6 agrega
 * `origen: ""` al final de cada animal que no lo tiene. Esto revisa ese campo (al final y vacío) y lo
 * quita, para comparar lo demás como siempre.
 */
export function sinOrigenV6<T extends Record<string, Record<string, unknown>[]>>(despues: T): T {
  for (const a of despues.animals ?? []) {
    const ks = Object.keys(a);
    expect(ks[ks.length - 1], "origen al final del animal " + String(a.id)).toBe("origen");
    expect(a.origen, "origen del animal " + String(a.id)).toBe("");
    delete a.origen;
  }
  return despues;
}

/**
 * Lo mismo con la v7, que agrega `archivado: false` al final de cada potrero que no lo tiene: revisa
 * ese campo y lo quita.
 */
export function sinArchivadoV7<T extends Record<string, Record<string, unknown>[]>>(despues: T): T {
  for (const p of despues.potreros ?? []) {
    const ks = Object.keys(p);
    expect(ks[ks.length - 1], "archivado al final del potrero " + String(p.id)).toBe("archivado");
    expect(p.archivado, "archivado del potrero " + String(p.id)).toBe(false);
    delete p.archivado;
  }
  return despues;
}

/** Esquema v6 tal como se publicó: el v5 más `ventas`. Congelado. */
export function crearV6(d: IDBDatabase) {
  crearV5(d);
  d.createObjectStore("ventas", { keyPath: "id" });
}
export const TABLAS_V6 = [...TABLAS_V5, "ventas"] as const;

/** Abre (o crea) la base en una versión dada, sin el código de la app. */
export const abrirCruda = (version: number, alCrear?: (d: IDBDatabase) => void) =>
  new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB_NAME, version);
    r.onupgradeneeded = () => alCrear?.(r.result);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
export const escribir = (d: IDBDatabase, filasPorTabla: Record<string, unknown[]>) =>
  new Promise<void>((res, rej) => {
    const tx = d.transaction(Object.keys(filasPorTabla), "readwrite");
    for (const [t, xs] of Object.entries(filasPorTabla))
      for (const x of xs) tx.objectStore(t).put(x);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
type Fila = Record<string, unknown>;
/** Todas las filas de cada tabla, sin el código de la app. */
export const leerTodo = (d: IDBDatabase, tablas: readonly string[]) =>
  new Promise<Record<string, Fila[]>>((res, rej) => {
    const tx = d.transaction([...tablas]),
      out: Record<string, Fila[]> = {};
    for (const t of tablas) {
      const r = tx.objectStore(t).getAll();
      r.onsuccess = () => (out[t] = r.result as Fila[]);
    }
    tx.oncomplete = () => res(out);
    tx.onerror = () => rej(tx.error);
  });

/** Tamaño y CRC de un Blob: comparar fotos grandes sin juntarlas en memoria. */
export async function huella(b: unknown) {
  if (!(b instanceof Blob)) return "no es Blob: " + typeof b;
  const a = new Uint8Array(await b.arrayBuffer());
  return b.type + " " + a.length + " " + crc32(a).toString(16);
}
/** Copia de la fila con cada Blob cambiado por su huella, para compararla con toEqual. */
async function sinBlobs(f: Fila) {
  const o: Fila = {};
  for (const [k, v] of Object.entries(f)) o[k] = v instanceof Blob ? await huella(v) : v;
  return o;
}
const porId = (xs: Fila[], k = "id") => new Map(xs.map((x) => [String(x[k]), x] as [string, Fila]));
/** El nombre que tenía la fila antes, como lo guarda la migración: sin espacios en los bordes. */
const textoAntes = (v: unknown) =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";

/**
 * La regla de «no perder nada» de una migración que no toca filas (como la v5): cada tabla de antes
 * tiene las mismas filas (mismas claves) y nada más, cada fila con los mismos campos en el mismo orden
 * y los mismos valores; las fotos, mismo tipo, tamaño y CRC.
 */
export async function revisarSinCambios(
  antes: Record<string, Fila[]>,
  despues: Record<string, Fila[]>,
  tablas: readonly string[],
) {
  for (const t of tablas) {
    const k = t === "meta" ? "k" : "id";
    const a = porId(antes[t], k),
      d = porId(despues[t], k);
    expect([...d.keys()].sort(), t).toEqual([...a.keys()].sort());
    for (const [id, fa] of a) {
      const fd = d.get(id)!;
      expect(Object.keys(fd), t + " " + id + ": campos y orden").toEqual(Object.keys(fa));
      expect(await sinBlobs(fd), t + " " + id).toEqual(await sinBlobs(fa));
    }
  }
}

/**
 * La regla de «no perder nada» de la migración v4:
 * - cada tabla de antes tiene las mismas filas (mismos ids) y nada más;
 * - photos, full, reminders, meta y etapa quedan idénticas (las fotos, mismo tipo, tamaño y CRC);
 * - en animals y events lo único que cambia es `potrero` por `potreroId`, en el mismo lugar;
 * - ida y vuelta: con `potreroId` y la tabla potreros sale el texto de antes (sin espacios en los
 *   bordes); un texto vacío o de solo espacios vuelve como «sin potrero»;
 * - hay un potrero por cada nombre distinto, sin ids repetidos, y ninguno sobra.
 */
export async function revisarMigracionV4(
  antes: Record<string, Fila[]>,
  despues: Record<string, Fila[]>,
) {
  for (const t of ["photos", "full", "reminders", "meta", "etapa"]) {
    const k = t === "meta" ? "k" : "id";
    const a = porId(antes[t], k),
      d = porId(despues[t], k);
    expect([...d.keys()].sort(), t).toEqual([...a.keys()].sort());
    for (const [id, fa] of a)
      expect(await sinBlobs(d.get(id)!), t + " " + id).toEqual(await sinBlobs(fa));
  }
  const potreros = porId(despues.potreros);
  expect(potreros.size, "ids de potreros repetidos").toBe(despues.potreros.length);
  const usados = new Set<string>();
  for (const t of ["animals", "events"]) {
    const a = porId(antes[t]),
      d = porId(despues[t]);
    expect([...d.keys()].sort(), t).toEqual([...a.keys()].sort());
    for (const [id, fa] of a) {
      const fd = d.get(id)!,
        r = t + " " + id;
      // Mismos campos, en el mismo orden, con potreroId donde estaba potrero.
      const campos = Object.keys(fa).map((k) => (k === "potrero" ? "potreroId" : k));
      if (!("potrero" in fa)) campos.push("potreroId");
      expect(Object.keys(fd), r).toEqual(campos);
      for (const k of Object.keys(fa))
        if (k !== "potrero") expect(fd[k], r + "." + k).toEqual(fa[k]);
      // Ida y vuelta.
      const nombre = textoAntes(fa.potrero),
        pid = fd.potreroId as string;
      if (!nombre) expect(pid, r).toBe("");
      else {
        expect(potreros.get(pid)?.nombre, r).toBe(nombre);
        usados.add(pid);
      }
    }
  }
  expect([...potreros.keys()].sort(), "potreros que nadie usa").toEqual([...usados].sort());
  for (const p of despues.potreros) expect(p.tipo).toBe("propio");
}
