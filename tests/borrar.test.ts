// B-4: borrarAnimal y borrarTodo usaban una transacción por fila o por tabla. Un fallo a medias
// dejaba un borrado incompleto (fotos huérfanas, el animal sin sus registros…). Ahora cada
// operación es una sola transacción: se borra todo o nada.
import { beforeEach, expect, test, vi } from "vitest";
import { put, db } from "../src/db/idb";
import { borrarAnimal, borrarTodo } from "../src/db/repo";
import { S, loadAll } from "../src/state";
import { baseNueva, filas } from "./helpers";
import type { Animal, Foto } from "../src/model/types";

const foto = (id: string, animalId: string): Foto => ({ id, animalId, fecha: "2026-01-01", nota: "", thumb: new Blob(["t"]), creado: 1 });

beforeEach(async () => {
  await baseNueva();
  for (const id of ["a1", "a2"]) {
    await put("animals", { id } as Animal);
    await put("photos", foto("f-" + id, id));
    await put("full", { id: "f-" + id, blob: new Blob(["f"]) });
    await put("events", { id: "e-" + id, animalId: id, tipo: "Nota", fecha: "2026-01-01", detalle: "", peso: "", potrero: "", creado: 1 });
    await put("reminders", { id: "r-" + id, animalId: id, fecha: "2026-01-01", texto: "x", hecho: false, creado: 1 });
  }
  await put("meta", { k: "lastBackup", v: "2026-01-01T00:00:00.000Z" });
  await loadAll();
});

const todo = async () => ({
  animals: (await filas("animals")).length, photos: (await filas("photos")).length, full: (await filas("full")).length,
  events: (await filas("events")).length, reminders: (await filas("reminders")).length, meta: (await filas("meta")).length,
});

test("borrarAnimal borra el animal y todo lo suyo, y nada de los demás", async () => {
  await borrarAnimal("a1");
  expect(await todo()).toEqual({ animals: 1, photos: 1, full: 1, events: 1, reminders: 1, meta: 1 });
});

test("exploit: si un borrado falla a medias, borrarAnimal no deja nada a medio borrar", async () => {
  // Una foto con clave inválida hace fallar el borrado después de haber borrado otras filas.
  S.photos.push({ ...foto("x", "a1"), id: { mala: true } as unknown as string });
  await expect(borrarAnimal("a1")).rejects.toThrow();
  expect(await todo()).toEqual({ animals: 2, photos: 2, full: 2, events: 2, reminders: 2, meta: 1 });
});

test("borrarAnimal y borrarTodo usan una sola transacción cada uno", async () => {
  const spy = vi.spyOn(db!, "transaction");
  await borrarAnimal("a1");
  expect(spy).toHaveBeenCalledTimes(1);
  spy.mockClear();
  await borrarTodo();
  expect(spy).toHaveBeenCalledTimes(1);
  expect(spy.mock.calls[0][0]).toEqual(["animals", "photos", "full", "events", "reminders", "meta"]);
  expect(await todo()).toEqual({ animals: 0, photos: 0, full: 0, events: 0, reminders: 0, meta: 0 });
});
