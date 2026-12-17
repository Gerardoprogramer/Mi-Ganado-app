// Abrir la base: el motivo que ve el usuario cuando no se puede (navegador sin almacenamiento,
// modo privado, base de una versión más nueva, otro error) y las escrituras en una sola transacción.
// La ventana vieja que bloquea y el versionchange están en migracion.test.ts.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import {
  enTransaccion,
  falloBase,
  getOne,
  NoSeAbrio,
  openDB,
  setDB,
  setFalloBase,
} from "../src/db/idb";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";

const original = globalThis.indexedDB;
afterEach(() => {
  globalThis.indexedDB = original;
  vi.restoreAllMocks();
  setFalloBase(null);
});

/** Un indexedDB que en vez de abrir avisa un error con ese nombre. */
function conErrorAlAbrir(nombre: string) {
  globalThis.indexedDB = {
    open: () => {
      const r = { error: new DOMException("x", nombre) } as unknown as IDBOpenDBRequest;
      setTimeout(() => r.onerror?.(new Event("error")));
      return r;
    },
  } as unknown as IDBFactory;
}
const motivo = (p: Promise<unknown>) =>
  p.then(
    () => "abrió",
    (e) => (e instanceof NoSeAbrio ? e.motivo : "otro: " + e),
  );

test("sin IndexedDB en el navegador: «sin-soporte»", async () => {
  globalThis.indexedDB = undefined as unknown as IDBFactory;
  expect(await motivo(openDB())).toBe("sin-soporte");
});

test("si abrir lanza (algunos modos privados): «sin-soporte», con la causa guardada", async () => {
  const causa = new DOMException("no", "SecurityError");
  globalThis.indexedDB = {
    open: () => {
      throw causa;
    },
  } as unknown as IDBFactory;
  const e = await openDB().catch((x) => x);
  expect(e).toBeInstanceOf(NoSeAbrio);
  expect(e.motivo).toBe("sin-soporte");
  expect(e.cause).toBe(causa);
});

test("cada error al abrir da su motivo", async () => {
  for (const [nombre, m] of [
    ["VersionError", "copia-vieja"],
    ["SecurityError", "sin-soporte"],
    ["InvalidStateError", "sin-soporte"],
    ["UnknownError", "error"],
  ] as const) {
    conErrorAlAbrir(nombre);
    expect(await motivo(openDB()), nombre).toBe(m);
  }
});

test("cuando otra ventana cierra una conexión que no es la de la app, no marca el fallo", async () => {
  globalThis.indexedDB = new IDBFactory();
  const d = await openDB();
  setDB(null);
  d.onversionchange?.(new IDBVersionChangeEvent("versionchange"));
  expect(falloBase).toBeNull();
});

describe("enTransaccion", () => {
  beforeEach(baseNueva);
  const animal = (id: string) => ({ id, arete: id }) as Animal;

  test("si la función falla a mitad, no queda nada guardado y llega el error", async () => {
    const e = await enTransaccion(["animals"], (w) => {
      w.put("animals", animal("a"));
      throw new Error("a mitad");
    }).catch((x) => x);
    expect(e).toEqual(new Error("a mitad"));
    expect(await filas("animals")).toEqual([]);
  });

  test("put, del y clear juntos", async () => {
    await enTransaccion(["animals"], (w) => {
      w.put("animals", animal("a"));
      w.put("animals", animal("b"));
    });
    await enTransaccion(["animals"], (w) => {
      w.del("animals", "a");
    });
    expect(await getOne("animals", "b")).toMatchObject({ id: "b" });
    expect((await filas("animals")).map((a) => a.id)).toEqual(["b"]);
    await enTransaccion(["animals"], (w) => {
      w.clear("animals");
    });
    expect(await filas("animals")).toEqual([]);
  });
});
