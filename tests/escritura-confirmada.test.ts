// put y del solo dan por bueno el cambio cuando la transacción termina. La falta de espacio
// (QuotaExceededError) llega al cerrar la transacción, después de que la petición ya salió bien:
// aquí se imita cancelando la transacción justo en ese momento.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { del, put } from "../src/db/idb";
import { baseNueva, filas } from "./helpers";
import type { Recordatorio } from "../src/model/types";

const rem: Recordatorio = {
  id: "r1",
  animalId: "a1",
  fecha: "2026-03-10",
  texto: "Vacunar",
  hecho: false,
  creado: 1,
};

beforeEach(baseNueva);
afterEach(() => vi.restoreAllMocks());

/** La próxima petición `metodo` sale bien, pero su transacción se cancela enseguida (como sin espacio). */
function cancelarAlTerminar(metodo: "put" | "delete") {
  const orig = IDBObjectStore.prototype[metodo] as (...a: unknown[]) => IDBRequest;
  vi.spyOn(IDBObjectStore.prototype, metodo).mockImplementationOnce(function (
    this: IDBObjectStore,
    ...a: unknown[]
  ) {
    const r = orig.apply(this, a);
    r.addEventListener("success", () => r.transaction!.abort());
    return r;
  });
}

test("put: si la transacción se cancela después de la petición, falla y no queda nada", async () => {
  cancelarAlTerminar("put");
  await expect(put("reminders", rem)).rejects.toBeTruthy();
  expect(await filas("reminders")).toEqual([]);
});

test("del: si la transacción se cancela después de la petición, falla y la fila sigue", async () => {
  await put("reminders", rem);
  cancelarAlTerminar("delete");
  await expect(del("reminders", "r1")).rejects.toBeTruthy();
  expect(await filas("reminders")).toHaveLength(1);
});

test("put y del normales siguen funcionando", async () => {
  await expect(put("reminders", rem)).resolves.toBe("r1");
  expect(await filas("reminders")).toHaveLength(1);
  await expect(del("reminders", "r1")).resolves.toBeUndefined();
  expect(await filas("reminders")).toEqual([]);
});
