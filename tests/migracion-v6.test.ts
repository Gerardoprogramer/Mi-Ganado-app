// Migración v5 → v6: llega la tabla `ventas` (vacía) y cada animal recibe `origen: ""` al final si no lo
// tiene. Nada más cambia. La base v5 se arma con el esquema congelado (migracion-ayudas.ts) y sin el
// código de la app, con datos raros, cuentas y huérfanos; después la abre la app y se revisa la regla
// de «no perder nada» tabla por tabla. Si la migración falla a mitad, la base queda en v5 tal como estaba.
// También: desde v3, con varias migraciones seguidas, la v6 no pisa lo que cambió la v4.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { db, openDB, setDB, setFalloBase } from "../src/db/idb";
import { DB_VERSION } from "../src/db/schema";
import { contarHuerfanos } from "../src/db/huerfanos";
import { leerRespaldo, fotoDeRespaldo, desdeV1 } from "../src/backup/restore";
import { CATEGORIAS_EJEMPLO, MOVIMIENTOS_EJEMPLO } from "./cuentas-ejemplo";
import {
  abrirCruda,
  crearV3,
  crearV5,
  escribir,
  leerTodo,
  revisarSinCambios,
  sinArchivadoV7,
  TABLAS_V5,
} from "./migracion-ayudas";

const r1 = desdeV1(leerRespaldo(TEXTO));
const data = leerRespaldo(TEXTO);
/** Animales como eran hasta la v5: sin origen. */
const animalesV5 = r1.animals.map(({ origen: _, ...a }) => a);
const jpeg = (n: number) =>
  new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, n])], { type: "image/jpeg" });

/** Datos v5 raros: animales con HTML, emojis, campos de más y de menos; cuentas; huérfanos; una etapa a mitad. */
function filasV5() {
  return {
    potreros: [
      ...r1.potreros.map(({ archivado: _, ...p }) => p),
      { id: "pt-html", creado: 0, nombre: "<b>x</b>", tipo: "propio" },
    ],
    animals: [
      ...animalesV5,
      { ...animalesV5[0], id: "html", arete: '<img src=x onerror="alert(1)">', nombre: "🐄🇨🇷" },
      // Un animal raro, con un campo que la app no conoce y sin `notas`: se conserva tal cual.
      { id: "raro", arete: "9", extra: { a: 1 }, estado: "vendido" },
      // Uno que ya trae origen (no debería pasar en una v5): no se toca.
      { ...animalesV5[0], id: "con-origen", origen: "comprado" },
    ],
    events: [...r1.events, { ...r1.events[0], id: "ev-huerfano", animalId: "borrado" }],
    reminders: [
      ...r1.reminders,
      {
        id: "rem-huerfano",
        animalId: "borrado",
        fecha: "2026-01-01",
        texto: "x",
        hecho: false,
        creado: 1,
      },
    ],
    photos: [
      ...data.photos.map((p) => ({
        id: p.id,
        animalId: p.animalId,
        fecha: p.fecha,
        nota: p.nota,
        creado: p.creado,
        thumb: jpeg(1),
      })),
      {
        id: "foto-sin-animal",
        animalId: "borrado",
        fecha: "2026-01-01",
        nota: "",
        creado: 1,
        thumb: jpeg(2),
      },
    ],
    full: [
      ...data.photos.map((p) => ({ id: p.id, blob: fotoDeRespaldo(p.data) })),
      { id: "foto-sin-animal", blob: jpeg(3) },
      { id: "full-sin-foto", blob: jpeg(4) },
    ],
    categorias: CATEGORIAS_EJEMPLO,
    movimientos: [
      ...MOVIMIENTOS_EJEMPLO,
      { ...MOVIMIENTOS_EJEMPLO[0], id: "mov-suelto", categoriaId: "cat-borrada" },
    ],
    meta: [
      { k: "lastBackup", v: "2026-12-01T10:00:00.000Z" },
      { k: "fotosSoloMiniatura", v: ["p9"] },
    ],
    etapa: [{ id: "etapa-1", foto: { id: "etapa-1" }, full: jpeg(5) }],
  };
}
async function baseV5() {
  const d = await abrirCruda(5, crearV5);
  await escribir(d, filasV5());
  const antes = await leerTodo(d, TABLAS_V5);
  d.close();
  return antes;
}
const abrirApp = async () => {
  setDB(await openDB());
  return sinArchivadoV7(await leerTodo(db!, [...TABLAS_V5, "ventas"]));
};
/** Lo que se espera de los animales: los de antes, con origen "" al final si no lo tenían. */
const conOrigen = (antes: Record<string, Record<string, unknown>[]>) => ({
  ...antes,
  animals: antes.animals.map((a) => ("origen" in a ? a : { ...a, origen: "" })),
});

beforeEach(() => {
  db?.close();
  setDB(null);
  setFalloBase(null);
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  vi.restoreAllMocks();
});

test("la v6 es la sexta migración", () => {
  expect(DB_VERSION).toBeGreaterThanOrEqual(6);
});

test('v5 con datos raros y huérfanos pasa a v6 sin perder nada: solo origen "" al final de cada animal', async () => {
  const antes = await baseV5();
  const despues = await abrirApp();
  expect(db!.version).toBe(DB_VERSION);
  // Todas las tablas de antes iguales (mismas filas, mismos campos en el mismo orden, fotos por CRC)…
  await revisarSinCambios(
    conOrigen(antes),
    despues,
    TABLAS_V5.filter((t) => t !== "animals"),
  );
  // …y los animales, con origen "" al final (los que ya lo traían, igual que antes).
  await revisarSinCambios(conOrigen(antes), despues, ["animals"]);
  const porId = new Map(despues.animals.map((a) => [a.id, a]));
  expect(Object.keys(porId.get("raro")!)).toEqual(["id", "arete", "extra", "estado", "origen"]);
  expect(porId.get("con-origen")!.origen).toBe("comprado");
  expect(despues.ventas).toEqual([]);
  const tx = db!.transaction(["ventas"]);
  expect(tx.objectStore("ventas").keyPath).toBe("id");
  expect([...tx.objectStore("ventas").indexNames]).toEqual([]);
});

test("los datos sueltos siguen ahí y se siguen contando igual", async () => {
  await baseV5();
  await abrirApp();
  expect(await contarHuerfanos()).toEqual({
    full: ["full-sin-foto"],
    photos: ["foto-sin-animal"],
    events: ["ev-huerfano"],
    reminders: ["rem-huerfano"],
    movimientos: ["mov-suelto"],
    ventasSinIngreso: [],
    pagosSinGasto: [],
    gastosSinPago: [],
    pagos: [],
  });
});

test("si la migración falla a mitad (al cambiar un animal), la base queda en v5 tal como estaba; al volver a abrir, migra bien", async () => {
  const antes = await baseV5();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const cambiar = IDBCursor.prototype.update;
  let n = 0;
  vi.spyOn(IDBCursor.prototype, "update").mockImplementation(function (
    this: IDBCursor,
    v: unknown,
  ) {
    if (++n === 3) throw new DOMException("falla a propósito", "DataError");
    return cambiar.call(this, v);
  });
  await openDB().catch(() => {});
  vi.restoreAllMocks();
  expect(n).toBe(3); // ya había cambiado 2 animales cuando falló
  const d = await abrirCruda(5);
  expect(d.version).toBe(5);
  expect([...d.objectStoreNames]).not.toContain("ventas");
  await revisarSinCambios(antes, await leerTodo(d, TABLAS_V5), TABLAS_V5);
  d.close();
  const despues = await abrirApp();
  expect(db!.version).toBe(DB_VERSION);
  await revisarSinCambios(conOrigen(antes), despues, TABLAS_V5);
});

test("si falla al crear la tabla ventas, la base queda en v5 tal como estaba", async () => {
  const antes = await baseV5();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const crear = IDBDatabase.prototype.createObjectStore;
  vi.spyOn(IDBDatabase.prototype, "createObjectStore").mockImplementation(function (
    this: IDBDatabase,
    nombre: string,
    o?: IDBObjectStoreParameters,
  ) {
    if (nombre === "ventas") throw new Error("falla a propósito");
    return crear.call(this, nombre, o);
  });
  await openDB().catch(() => {});
  vi.restoreAllMocks();
  const d = await abrirCruda(5);
  expect(d.version).toBe(5);
  await revisarSinCambios(antes, await leerTodo(d, TABLAS_V5), TABLAS_V5);
  d.close();
});

test("desde v3, con varias migraciones seguidas, la v6 espera a la v4: potreroId y origen, los dos", async () => {
  const d = await abrirCruda(3, crearV3);
  const animals = data.animals.map((a) => ({ ...a }));
  await escribir(d, { animals });
  d.close();
  const despues = await abrirApp();
  for (const a of despues.animals) {
    expect("potrero" in a, String(a.id)).toBe(false);
    expect(typeof a.potreroId).toBe("string");
    expect(Object.keys(a).at(-1)).toBe("origen");
  }
  expect(despues.animals.find((a) => a.id === "a1")!.potreroId).toMatch(/^pt-/);
});
