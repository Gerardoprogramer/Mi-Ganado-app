// Migración v4 → v5: llegan las tablas `categorias` y `movimientos` (las cuentas), vacías. No cambia
// ninguna fila de antes. La base v4 se arma con el esquema congelado (migracion-ayudas.ts) y sin el
// código de la app, con datos raros y huérfanos; después la abre la app y se revisa la regla de «no
// perder nada» tabla por tabla. Si la migración falla a mitad, la base queda en v4 tal como estaba.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { db, openDB, setDB, setFalloBase } from "../src/db/idb";
import { DB_VERSION } from "../src/db/schema";
import { contarHuerfanos } from "../src/db/huerfanos";
import { leerRespaldo, fotoDeRespaldo, desdeV1 } from "../src/backup/restore";
import {
  abrirCruda,
  crearV4,
  escribir,
  leerTodo,
  revisarSinCambios,
  sinArchivadoV7,
  sinOrigenV6,
  TABLAS_V4,
} from "./migracion-ayudas";

const r1 = desdeV1(leerRespaldo(TEXTO));
// Los animales como eran en la v4 y la v5: sin origen (llegó con la v6).
const v1 = {
  ...r1,
  potreros: r1.potreros.map(({ archivado: _, ...p }) => p),
  animals: r1.animals.map(({ origen: _, ...a }) => a),
};
const data = leerRespaldo(TEXTO);
const jpeg = (n: number) =>
  new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, n])], { type: "image/jpeg" });

/** Datos v4 raros: potreros con HTML, emojis, mayúsculas y el tope; huérfanos; una etapa a mitad. */
function filasV4() {
  const potreros = [
    ...v1.potreros,
    { id: "pt-html", creado: 0, nombre: '<img src=x onerror="alert(1)">', tipo: "propio" },
    { id: "pt-emoji", creado: 5, nombre: "🐄 Norte 🇨🇷", tipo: "propio" },
    { id: "pt-largo", creado: 6, nombre: "P".repeat(200), tipo: "propio" },
    { id: "pt-sin-uso", creado: 7, nombre: "la loma", tipo: "propio" },
  ];
  return {
    potreros,
    animals: [
      ...v1.animals,
      { ...v1.animals[0], id: "html", arete: "<b>1</b>", potreroId: "pt-html" },
      { ...v1.animals[0], id: "sin-potrero", arete: "2", potreroId: "" },
    ],
    events: [
      ...v1.events,
      { ...v1.events[0], id: "ev-huerfano", animalId: "borrado", potreroId: "pt-emoji" },
    ],
    reminders: [
      ...v1.reminders,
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
    meta: [
      { k: "lastBackup", v: "2026-12-01T10:00:00.000Z" },
      { k: "fotosSoloMiniatura", v: ["p9"] },
    ],
    etapa: [{ id: "etapa-1", foto: { id: "etapa-1" }, full: jpeg(5) }],
  };
}
async function baseV4() {
  const d = await abrirCruda(4, crearV4);
  await escribir(d, filasV4());
  const antes = await leerTodo(d, TABLAS_V4);
  d.close();
  return antes;
}
const abrirApp = async () => {
  setDB(await openDB());
  return sinArchivadoV7(
    sinOrigenV6(await leerTodo(db!, [...TABLAS_V4, "categorias", "movimientos"])),
  );
};

beforeEach(() => {
  db?.close();
  setDB(null);
  setFalloBase(null);
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  vi.restoreAllMocks();
});

test("la v5 es la quinta migración (después vienen otras)", () => {
  expect(DB_VERSION).toBeGreaterThanOrEqual(5);
});

test("v4 con datos raros y huérfanos pasa a v5 sin perder nada (fila por fila, campos en el mismo orden)", async () => {
  const antes = await baseV4();
  const despues = await abrirApp();
  expect(db!.version).toBe(DB_VERSION);
  await revisarSinCambios(antes, despues, TABLAS_V4);
  expect(despues.categorias).toEqual([]);
  expect(despues.movimientos).toEqual([]);
  const tx = db!.transaction(["categorias", "movimientos"]);
  expect(tx.objectStore("categorias").keyPath).toBe("id");
  expect(tx.objectStore("movimientos").keyPath).toBe("id");
  expect([...tx.objectStore("movimientos").indexNames].sort()).toEqual(["animalId", "fecha"]);
});

test("los datos sueltos siguen ahí y se siguen contando igual", async () => {
  await baseV4();
  await abrirApp();
  expect(await contarHuerfanos()).toEqual({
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
});

test("si la migración falla a mitad, la base queda en v4 tal como estaba; al volver a abrir, migra bien", async () => {
  const antes = await baseV4();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const crear = IDBDatabase.prototype.createObjectStore;
  vi.spyOn(IDBDatabase.prototype, "createObjectStore").mockImplementation(function (
    this: IDBDatabase,
    nombre: string,
    o?: IDBObjectStoreParameters,
  ) {
    if (nombre === "movimientos") throw new Error("falla a propósito");
    return crear.call(this, nombre, o);
  });
  await openDB().catch(() => {});
  vi.restoreAllMocks();
  const d = await abrirCruda(4);
  expect(d.version).toBe(4);
  expect([...d.objectStoreNames]).not.toContain("categorias");
  await revisarSinCambios(antes, await leerTodo(d, TABLAS_V4), TABLAS_V4);
  d.close();
  const despues = await abrirApp();
  expect(db!.version).toBe(DB_VERSION);
  await revisarSinCambios(antes, despues, TABLAS_V4);
});
