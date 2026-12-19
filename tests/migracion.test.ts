// H3 y H9: base con migraciones numeradas.
// - Una base v1 real (esquema v1 congelado aquí, con los datos del fixture y con huérfanos) pasa a la
//   versión actual sin perder nada: las fotos sin foto completa se conservan con su miniatura, y el
//   texto del potrero pasa a la tabla de potreros (v4; el detalle está en migracion-v4.test.ts).
// - Una instalación nueva llega exactamente al mismo esquema.
// - Una conexión vieja recibe versionchange y se cierra, en vez de bloquear la actualización.
// - Si otra ventana bloquea la actualización, se avisa y se espera; no se muestra un error falso.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import {
  db,
  falloBase,
  openDB,
  setDB,
  setFalloBase,
  alCerrarPorVersion,
  NoSeAbrio,
} from "../src/db/idb";
import { DB_NAME, DB_VERSION } from "../src/db/schema";
import { contarHuerfanos, limpiarHuerfanos, totalHuerfanos } from "../src/db/huerfanos";
import { leerRespaldo, fotoDeRespaldo } from "../src/backup/restore";
import { filas } from "./helpers";
import { desdeTexto } from "../src/model/potreros";

const data = leerRespaldo(TEXTO);
const bytes = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())];

/** Esquema v1 tal como se publicó. Congelado: no importar de src, que ya va en otra versión. */
function crearV1(d: IDBDatabase) {
  d.createObjectStore("animals", { keyPath: "id" });
  d.createObjectStore("photos", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("full", { keyPath: "id" });
  d.createObjectStore("events", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("reminders", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("meta", { keyPath: "k" });
}
/** Abre (o crea) la base en una versión dada, sin el código de la app. */
const abrirCruda = (version: number, alCrear?: (d: IDBDatabase) => void) =>
  new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB_NAME, version);
    r.onupgradeneeded = () => alCrear?.(r.result);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
const escribir = (d: IDBDatabase, filasPorTabla: Record<string, unknown[]>) =>
  new Promise<void>((res, rej) => {
    const tx = d.transaction(Object.keys(filasPorTabla), "readwrite");
    for (const [t, xs] of Object.entries(filasPorTabla))
      for (const x of xs) tx.objectStore(t).put(x);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
/** Nombre, versión, tablas, claves e índices de una conexión. */
function esquema(d: IDBDatabase) {
  const tx = d.transaction([...d.objectStoreNames]);
  return {
    version: d.version,
    tablas: Object.fromEntries(
      [...d.objectStoreNames].map((n) => {
        const s = tx.objectStore(n);
        return [
          n,
          {
            keyPath: s.keyPath,
            autoIncrement: s.autoIncrement,
            indices: [...s.indexNames].map((i) => [
              i,
              s.index(i).keyPath,
              s.index(i).unique,
              s.index(i).multiEntry,
            ]),
          },
        ];
      }),
    ),
  };
}

const jpeg = (n: number) =>
  new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, n])], { type: "image/jpeg" });
/** Una base v1 como la que hay hoy en los celulares: datos del fixture y algunos restos de guardados cortados. */
async function baseV1ConHuerfanos() {
  const d = await abrirCruda(1, crearV1);
  const fotos = data.photos.map((p) => ({
    id: p.id,
    animalId: p.animalId,
    fecha: p.fecha,
    nota: p.nota,
    creado: p.creado,
    thumb: fotoDeRespaldo(p.data),
  }));
  await escribir(d, {
    animals: data.animals,
    photos: [
      ...fotos,
      {
        id: "sin-full",
        animalId: data.animals[0].id,
        fecha: "2026-01-01",
        nota: "se cortó",
        creado: 1,
        thumb: jpeg(1),
      }, // se conserva
      {
        id: "foto-sin-animal",
        animalId: "borrado",
        fecha: "2026-01-01",
        nota: "",
        creado: 1,
        thumb: jpeg(2),
      },
    ], // huérfana
    full: [
      ...data.photos.map((p) => ({ id: p.id, blob: fotoDeRespaldo(p.data) })),
      { id: "foto-sin-animal", blob: jpeg(3) },
      { id: "full-sin-foto", blob: jpeg(4) },
    ], // huérfana
    events: [
      ...data.events,
      {
        id: "ev-huerfano",
        animalId: "borrado",
        tipo: "Nota",
        fecha: "2026-01-01",
        detalle: "",
        peso: "",
        potrero: "",
        creado: 1,
      },
    ],
    reminders: [
      ...data.reminders,
      {
        id: "rem-huerfano",
        animalId: "borrado",
        fecha: "2026-01-01",
        texto: "x",
        hecho: false,
        creado: 1,
      },
    ],
    meta: [{ k: "lastBackup", v: "2026-12-01T10:00:00.000Z" }],
  });
  d.close();
}

beforeEach(() => {
  db?.close();
  setDB(null);
  setFalloBase(null);
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  alCerrarPorVersion(() => {});
});

test("las migraciones están numeradas: la versión actual es 7", () => {
  expect(DB_VERSION).toBe(7);
});

test("v1 con datos del fixture y huérfanos pasa a la versión actual sin perder nada", async () => {
  await baseV1ConHuerfanos();
  setDB(await openDB());
  expect(db!.version).toBe(DB_VERSION);
  expect(await filas("etapa")).toEqual([]); // v3: tabla etapa, vacía

  // Todo lo del fixture sigue igual, fila por fila, con el potrero por id (v4).
  const v4 = desdeTexto(data.animals, data.events);
  // v6: cada animal con origen "" al final.
  expect(await filas("animals")).toEqual(v4.animals.map((a) => ({ ...a, origen: "" })));
  expect(await filas("potreros")).toEqual(v4.potreros.map((p) => ({ ...p, archivado: false })));
  expect(v4.potreros.map((p) => p.nombre)).toEqual(["Potrero norte", "Potrero sur"]);
  const porId = <T extends { id: string }>(xs: T[]) =>
    [...xs].sort((a, b) => a.id.localeCompare(b.id));
  expect(porId((await filas("events")).filter((e) => e.id !== "ev-huerfano"))).toEqual(
    porId(v4.events),
  );
  expect((await filas("reminders")).map((r) => r.id).sort()).toEqual(
    [...data.reminders.map((r) => r.id), "rem-huerfano"].sort(),
  );
  for (const p of data.photos) {
    const full = (await filas("full")).find((f) => f.id === p.id)!;
    expect(await bytes(full.blob)).toEqual(await bytes(fotoDeRespaldo(p.data)));
  }
  expect(await filas("meta")).toContainEqual({ k: "lastBackup", v: "2026-12-01T10:00:00.000Z" });

  // La foto sin completa se conserva: su miniatura pasa a ser la completa, y queda anotada.
  const sinFull = (await filas("photos")).find((p) => p.id === "sin-full")!;
  expect(sinFull.nota).toBe("se cortó");
  const reparada = (await filas("full")).find((f) => f.id === "sin-full")!;
  expect(await bytes(reparada.blob)).toEqual(await bytes(sinFull.thumb));
  expect(await filas("meta")).toContainEqual({ k: "fotosSoloMiniatura", v: ["sin-full"] });

  // Los huérfanos irrecuperables no se borran: solo se cuentan.
  expect((await filas("photos")).map((p) => p.id)).toContain("foto-sin-animal");
  expect((await filas("full")).map((p) => p.id)).toContain("full-sin-foto");
  const h = await contarHuerfanos();
  expect(h).toEqual({
    full: ["full-sin-foto"],
    photos: ["foto-sin-animal"],
    events: ["ev-huerfano"],
    reminders: ["rem-huerfano"],
    movimientos: [],
    ventasSinIngreso: [],
    pagosSinGasto: [],
    gastosSinPago: [],
    pagos: [],
  });
  expect(totalHuerfanos(h)).toBe(4);
});

test("una base v1 sin problemas no recibe ninguna anotación", async () => {
  const d = await abrirCruda(1, crearV1);
  await escribir(d, {
    animals: data.animals,
    photos: data.photos.map((p) => ({ ...p, data: undefined, thumb: jpeg(1) })),
    full: data.photos.map((p) => ({ id: p.id, blob: jpeg(2) })),
  });
  d.close();
  setDB(await openDB());
  expect((await filas("meta")).map((m) => m.k)).not.toContain("fotosSoloMiniatura");
  expect(totalHuerfanos(await contarHuerfanos())).toBe(0);
});

test("instalación nueva llega al mismo esquema que una base migrada desde v1", async () => {
  await baseV1ConHuerfanos();
  const migrada = esquema(await openDB().then((d) => (setDB(d), d)));
  db!.close();
  setDB(null);
  globalThis.indexedDB = new IDBFactory();
  const nueva = esquema(await openDB().then((d) => (setDB(d), d)));
  expect(nueva).toEqual(migrada);
  expect(nueva.version).toBe(DB_VERSION);
});

test("limpiar datos sueltos borra solo los huérfanos (y la completa de la foto huérfana)", async () => {
  await baseV1ConHuerfanos();
  setDB(await openDB());
  expect(await limpiarHuerfanos()).toBe(4);
  expect(totalHuerfanos(await contarHuerfanos())).toBe(0);
  expect((await filas("photos")).map((p) => p.id).sort()).toEqual(
    [...data.photos.map((p) => p.id), "sin-full"].sort(),
  );
  expect((await filas("full")).map((p) => p.id).sort()).toEqual(
    [...data.photos.map((p) => p.id), "sin-full"].sort(),
  );
  expect((await filas("events")).length).toBe(data.events.length);
  expect((await filas("reminders")).length).toBe(data.reminders.length);
  expect((await filas("animals")).length).toBe(data.animals.length);
});

test("exploit: una conexión vieja recibe versionchange, se cierra y no bloquea la versión nueva", async () => {
  setDB(await openDB());
  const vieja = db!;
  const aviso = vi.fn();
  alCerrarPorVersion(aviso);
  const bloqueada = vi.fn();
  // Otra ventana abre una versión más nueva de la base.
  const otra = await new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION + 1);
    r.onblocked = bloqueada;
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  expect(otra.version).toBe(DB_VERSION + 1);
  expect(bloqueada).not.toHaveBeenCalled();
  expect(aviso).toHaveBeenCalledTimes(1);
  expect(db).toBeNull();
  expect(falloBase).toBe("nueva-version");
  expect(() => vieja.transaction("animals")).toThrow(); // la conexión vieja quedó cerrada
  otra.close();
});

test("exploit: si otra ventana vieja no suelta la base, se avisa y se espera; al cerrarla, sigue sola", async () => {
  const vieja = await abrirCruda(1, crearV1); // como la app publicada hoy: sin onversionchange
  const alBloquear = vi.fn();
  const abriendo = openDB(alBloquear);
  let lista = false;
  void abriendo.then(() => {
    lista = true;
  });
  await vi.waitFor(() => expect(alBloquear).toHaveBeenCalled());
  expect(lista).toBe(false);
  vieja.close();
  const d = await abriendo;
  expect(d.version).toBe(DB_VERSION);
  d.close();
});

test("si la base es de una versión más nueva que esta copia de la app, el motivo es 'copia-vieja'", async () => {
  (await abrirCruda(DB_VERSION + 1, crearV1)).close();
  const e = await openDB().catch((x) => x);
  expect(e).toBeInstanceOf(NoSeAbrio);
  expect(e.motivo).toBe("copia-vieja");
});
