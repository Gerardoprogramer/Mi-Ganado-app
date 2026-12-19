// Migración v6 → v7: llega la tabla `pagosAlquiler` (vacía) y cada potrero recibe `archivado: false`
// al final si no lo tiene (todos quedan propios, como eran). Nada más cambia. La base v6 se arma con
// el esquema congelado (migracion-ayudas.ts) y sin el código de la app, con datos raros, cuentas,
// ventas y huérfanos; después la abre la app y se revisa la regla de «no perder nada» tabla por tabla.
// Si la migración falla a mitad, la base queda en v6 tal como estaba. También: la cadena completa
// desde v3, con varias migraciones seguidas, deja potreroId (v4), origen (v6) y archivado (v7).
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { db, openDB, setDB, setFalloBase } from "../src/db/idb";
import { DB_VERSION } from "../src/db/schema";
import { contarHuerfanos } from "../src/db/huerfanos";
import { leerRespaldo, desdeV1 } from "../src/backup/restore";
import { CATEGORIAS_EJEMPLO, MOVIMIENTOS_EJEMPLO } from "./cuentas-ejemplo";
import { animalesConVentas, INGRESOS_VENTA, VENTAS_EJEMPLO } from "./ventas-ejemplo";
import {
  abrirCruda,
  crearV3,
  crearV6,
  escribir,
  leerTodo,
  revisarSinCambios,
  TABLAS_V6,
} from "./migracion-ayudas";

const r1 = desdeV1(leerRespaldo(TEXTO));
const data = leerRespaldo(TEXTO);
/** Potreros como eran hasta la v6: sin archivado. */
const potrerosV6 = r1.potreros.map(({ archivado: _, ...p }) => p);

/** Datos v6 raros: potreros con HTML, uno raro sin tipo, uno que ya trae archivado; ventas; huérfanos. */
function filasV6() {
  return {
    potreros: [
      ...potrerosV6,
      { id: "pt-html", creado: 0, nombre: '<img src=x onerror="alert(1)">🐄', tipo: "propio" },
      // Uno raro, con un campo que la app no conoce: se conserva tal cual, con archivado al final.
      { id: "raro", nombre: "Raro", extra: { a: 1 } },
      // Uno que ya trae archivado (no debería pasar en una v6): no se toca.
      { id: "ya", creado: 1, nombre: "Ya", tipo: "propio", archivado: true },
    ],
    animals: [...animalesConVentas(r1.animals), { id: "a-raro", arete: "9", origen: "" }],
    events: [...r1.events, { ...r1.events[0], id: "ev-huerfano", animalId: "borrado" }],
    reminders: r1.reminders,
    categorias: CATEGORIAS_EJEMPLO,
    movimientos: [
      ...MOVIMIENTOS_EJEMPLO,
      ...INGRESOS_VENTA,
      { ...MOVIMIENTOS_EJEMPLO[0], id: "mov-suelto", categoriaId: "cat-borrada" },
    ],
    ventas: VENTAS_EJEMPLO,
    meta: [{ k: "lastBackup", v: "2026-12-01T10:00:00.000Z" }],
  };
}
async function baseV6() {
  const d = await abrirCruda(6, crearV6);
  await escribir(d, filasV6());
  const antes = await leerTodo(d, TABLAS_V6);
  d.close();
  return antes;
}
const abrirApp = async () => {
  setDB(await openDB());
  return leerTodo(db!, [...TABLAS_V6, "pagosAlquiler"]);
};
/** Lo que se espera: los potreros de antes, con archivado false al final si no lo tenían. */
const conArchivado = (antes: Record<string, Record<string, unknown>[]>) => ({
  ...antes,
  potreros: antes.potreros.map((p) => ("archivado" in p ? p : { ...p, archivado: false })),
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

test("la v7 es la séptima migración", () => {
  expect(DB_VERSION).toBe(7);
});

test("v6 con datos raros pasa a v7 sin perder nada: solo archivado false al final de cada potrero", async () => {
  const antes = await baseV6();
  const despues = await abrirApp();
  expect(db!.version).toBe(7);
  await revisarSinCambios(conArchivado(antes), despues, TABLAS_V6);
  const porId = new Map(despues.potreros.map((p) => [p.id, p]));
  expect(Object.keys(porId.get("raro")!)).toEqual(["id", "nombre", "extra", "archivado"]);
  expect(porId.get("ya")!.archivado).toBe(true);
  for (const p of despues.potreros) expect(Object.keys(p).at(-1)).toBe("archivado");
  // Todos siguen siendo lo que eran (ninguno pasa a alquilado).
  expect(despues.potreros.filter((p) => p.tipo === "alquilado")).toEqual([]);
  expect(despues.pagosAlquiler).toEqual([]);
  const tx = db!.transaction(["pagosAlquiler"]);
  expect(tx.objectStore("pagosAlquiler").keyPath).toBe("id");
  expect([...tx.objectStore("pagosAlquiler").indexNames]).toEqual([]);
});

test("los datos sueltos siguen ahí y se siguen contando igual", async () => {
  await baseV6();
  await abrirApp();
  expect(await contarHuerfanos()).toMatchObject({
    events: ["ev-huerfano"],
    movimientos: ["mov-suelto"],
    pagosSinGasto: [],
    gastosSinPago: [],
    pagos: [],
  });
});

test("si la migración falla a mitad (al cambiar un potrero), la base queda en v6 tal como estaba; al volver a abrir, migra bien", async () => {
  const antes = await baseV6();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const cambiar = IDBCursor.prototype.update;
  let n = 0;
  vi.spyOn(IDBCursor.prototype, "update").mockImplementation(function (
    this: IDBCursor,
    v: unknown,
  ) {
    if (++n === 2) throw new DOMException("falla a propósito", "DataError");
    return cambiar.call(this, v);
  });
  await openDB().catch(() => {});
  vi.restoreAllMocks();
  expect(n).toBe(2); // ya había cambiado un potrero cuando falló
  const d = await abrirCruda(6);
  expect(d.version).toBe(6);
  expect([...d.objectStoreNames]).not.toContain("pagosAlquiler");
  await revisarSinCambios(antes, await leerTodo(d, TABLAS_V6), TABLAS_V6);
  d.close();
  const despues = await abrirApp();
  expect(db!.version).toBe(7);
  await revisarSinCambios(conArchivado(antes), despues, TABLAS_V6);
});

test("si falla al crear la tabla pagosAlquiler, la base queda en v6 tal como estaba", async () => {
  const antes = await baseV6();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const crear = IDBDatabase.prototype.createObjectStore;
  vi.spyOn(IDBDatabase.prototype, "createObjectStore").mockImplementation(function (
    this: IDBDatabase,
    nombre: string,
    o?: IDBObjectStoreParameters,
  ) {
    if (nombre === "pagosAlquiler") throw new Error("falla a propósito");
    return crear.call(this, nombre, o);
  });
  await openDB().catch(() => {});
  vi.restoreAllMocks();
  const d = await abrirCruda(6);
  expect(d.version).toBe(6);
  await revisarSinCambios(antes, await leerTodo(d, TABLAS_V6), TABLAS_V6);
  d.close();
});

test("cadena desde v3 hasta v7 de una vez: cada migración espera a la anterior (potreroId, origen y archivado)", async () => {
  const d = await abrirCruda(3, crearV3);
  await escribir(d, { animals: data.animals.map((a) => ({ ...a })), events: data.events });
  d.close();
  const despues = await abrirApp();
  expect(db!.version).toBe(7);
  for (const a of despues.animals) {
    expect("potrero" in a, String(a.id)).toBe(false);
    expect(typeof a.potreroId).toBe("string");
    expect(Object.keys(a).at(-1)).toBe("origen");
  }
  // Los potreros que creó la v4 recibieron archivado de la v7 (la v7 esperó a la v4).
  expect(despues.potreros.map((p) => String(p.nombre)).sort((a, b) => a.localeCompare(b))).toEqual([
    "Potrero norte",
    "Potrero sur",
  ]);
  for (const p of despues.potreros) {
    expect(p.tipo).toBe("propio");
    expect(Object.keys(p).at(-1)).toBe("archivado");
    expect(p.archivado).toBe(false);
  }
  expect(despues.ventas).toEqual([]);
  expect(despues.pagosAlquiler).toEqual([]);
});
