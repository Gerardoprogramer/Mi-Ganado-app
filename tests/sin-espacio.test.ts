// H4: cuando el celular se quedaba sin espacio, el error se perdía (la app no decía nada o decía
// algo genérico) y restaurar un respaldo grande trabajaba un minuto entero para fallar al final.
// Ahora se reconoce el error de falta de espacio y se avisa claro, y antes de restaurar se revisa
// con navigator.storage.estimate() si cabe.
import { beforeEach, expect, test, vi } from "vitest";
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { db } from "../src/db/idb";
import { esSinEspacio, faltaEspacio, mensajeFallo, SIN_ESPACIO } from "../src/db/errores";
import { guardarAnimal } from "../src/db/repo";
import { bytesRespaldo, leerRespaldo } from "../src/backup/restore";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";

const quota = () => new DOMException("Quota exceeded", "QuotaExceededError");
const MB = 1048576;

beforeEach(baseNueva);

test("reconoce el error de falta de espacio y nada más", () => {
  expect(esSinEspacio(quota())).toBe(true);
  expect(esSinEspacio({ name: "NS_ERROR_DOM_QUOTA_REACHED" })).toBe(true);
  expect(esSinEspacio(new DOMException("x", "DataCloneError"))).toBe(false);
  expect(esSinEspacio(new Error("otra cosa"))).toBe(false);
  expect(esSinEspacio(null)).toBe(false);
  expect(mensajeFallo(quota(), "genérico")).toBe(SIN_ESPACIO);
  expect(mensajeFallo(new Error("x"), "genérico")).toBe("genérico");
  expect(SIN_ESPACIO).toMatch(/No se cambió nada/);
});

test("exploit: sin espacio a mitad de guardar, el error llega reconocible y no queda nada guardado", async () => {
  // Simula que el navegador se queda sin espacio al guardar la foto completa.
  const proto: IDBObjectStore = Object.getPrototypeOf(db!.transaction("full").objectStore("full"));
  // oxlint-disable-next-line typescript/unbound-method -- se llama con original.call(this, …)
  const original = proto.put;
  const spy = vi.spyOn(proto, "put").mockImplementation(function (
    this: IDBObjectStore,
    v: unknown,
    k?: IDBValidKey,
  ) {
    if (this.name === "full") throw quota();
    return original.call(this, v, k);
  });
  let error: unknown;
  try {
    await guardarAnimal({ id: "a1", arete: "1", portadaId: null } as Animal, [
      { full: new Blob(["f"]), thumb: new Blob(["t"]), fecha: "2026-12-15" },
    ]);
  } catch (e) {
    error = e;
  } finally {
    spy.mockRestore();
  }
  expect(esSinEspacio(error)).toBe(true);
  expect(
    (await filas("animals")).length + (await filas("photos")).length + (await filas("full")).length,
  ).toBe(0);
});

test("faltaEspacio dice cuánto falta, o 0 si cabe", async () => {
  expect(await faltaEspacio(50 * MB, async () => ({ quota: 100 * MB, usage: 80 * MB }))).toBe(
    30 * MB,
  );
  expect(await faltaEspacio(10 * MB, async () => ({ quota: 100 * MB, usage: 80 * MB }))).toBe(0);
});

test("si el navegador no sabe o falla, no bloquea (se intenta y, si falla, no cambia nada)", async () => {
  expect(await faltaEspacio(50 * MB, null)).toBe(0);
  expect(await faltaEspacio(50 * MB, async () => ({}))).toBe(0);
  expect(
    await faltaEspacio(50 * MB, async () => {
      throw new Error("no");
    }),
  ).toBe(0);
});

test("bytesRespaldo calcula al menos lo que pesan las fotos del archivo", () => {
  const data = leerRespaldo(TEXTO);
  const fotos = data.photos.reduce(
    (n, p) => n + (p.data.length - p.data.indexOf(",") - 1) * 0.75,
    0,
  );
  expect(bytesRespaldo(data)).toBeGreaterThan(fotos);
  expect(bytesRespaldo(data)).toBeLessThan(TEXTO.length * 3);
});
