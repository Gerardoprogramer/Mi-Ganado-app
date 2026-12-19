// B-4: borrarAnimal y borrarTodo usaban una transacción por fila o por tabla. Un fallo a medias
// dejaba un borrado incompleto (fotos huérfanas, el animal sin sus registros…). Ahora cada
// operación es una sola transacción: se borra todo o nada.
import { beforeEach, expect, test, vi } from "vitest";
import { put, db } from "../src/db/idb";
import { borrarAnimal, borrarTodo } from "../src/db/repo";
import { S, loadAll } from "../src/state";
import { baseNueva, filas } from "./helpers";
import type { Animal, Foto } from "../src/model/types";

const foto = (id: string, animalId: string): Foto => ({
  id,
  animalId,
  fecha: "2026-01-01",
  nota: "",
  thumb: new Blob(["t"]),
  creado: 1,
});

beforeEach(async () => {
  await baseNueva();
  for (const id of ["a1", "a2"]) {
    await put("animals", { id } as Animal);
    await put("photos", foto("f-" + id, id));
    await put("full", { id: "f-" + id, blob: new Blob(["f"]) });
    await put("events", {
      id: "e-" + id,
      animalId: id,
      tipo: "Nota",
      fecha: "2026-01-01",
      detalle: "",
      peso: "",
      potreroId: "",
      creado: 1,
    });
    await put("reminders", {
      id: "r-" + id,
      animalId: id,
      fecha: "2026-01-01",
      texto: "x",
      hecho: false,
      creado: 1,
    });
  }
  await put("meta", { k: "lastBackup", v: "2026-01-01T00:00:00.000Z" });
  await put("categorias", {
    id: "c1",
    creado: 1,
    nombre: "Combustible",
    tipo: "gasto",
    archivada: false,
  });
  await put("movimientos", {
    id: "m1",
    creado: 1,
    tipo: "gasto",
    fecha: "2026-01-01",
    monto: 5000,
    categoriaId: "c1",
    detalle: "",
    animalId: "",
    origen: "manual",
    refId: "",
  });
  await loadAll();
});

const todo = async () => ({
  animals: (await filas("animals")).length,
  photos: (await filas("photos")).length,
  full: (await filas("full")).length,
  events: (await filas("events")).length,
  reminders: (await filas("reminders")).length,
  categorias: (await filas("categorias")).length,
  movimientos: (await filas("movimientos")).length,
  meta: (await filas("meta")).length,
});

test("borrarAnimal borra el animal y todo lo suyo, y nada de los demás", async () => {
  await borrarAnimal("a1");
  expect(await todo()).toEqual({
    animals: 1,
    photos: 1,
    full: 1,
    events: 1,
    reminders: 1,
    categorias: 1,
    movimientos: 1,
    meta: 1,
  });
});

test("exploit: si un borrado falla a medias, borrarAnimal no deja nada a medio borrar", async () => {
  // Borrar los recordatorios falla después de haber borrado fotos y registros en la misma transacción.
  const proto: IDBObjectStore = Object.getPrototypeOf(
    db!.transaction("reminders").objectStore("reminders"),
  );
  // oxlint-disable-next-line typescript/unbound-method -- se llama con original.call(this, …)
  const original = proto.delete;
  const spy = vi.spyOn(proto, "delete").mockImplementation(function (
    this: IDBObjectStore,
    k: IDBValidKey | IDBKeyRange,
  ) {
    if (this.name === "reminders") throw new Error("falla a mitad");
    return original.call(this, k);
  });
  try {
    await expect(borrarAnimal("a1")).rejects.toThrow("falla a mitad");
  } finally {
    spy.mockRestore();
  }
  expect(await todo()).toEqual({
    animals: 2,
    photos: 2,
    full: 2,
    events: 2,
    reminders: 2,
    categorias: 1,
    movimientos: 1,
    meta: 1,
  });
});

// H7: borrarAnimal tomaba la lista de fotos, registros y recordatorios de S (la copia en memoria).
// Si S estaba desactualizada, quedaban filas huérfanas del animal borrado en la base.
test("exploit: borra lo del animal aunque la copia en memoria esté desactualizada", async () => {
  await put("photos", foto("f-nueva", "a1"));
  await put("full", { id: "f-nueva", blob: new Blob(["f"]) });
  await put("events", {
    id: "e-nuevo",
    animalId: "a1",
    tipo: "Nota",
    fecha: "2026-01-02",
    detalle: "",
    peso: "",
    potreroId: "",
    creado: 2,
  });
  S.photos = [];
  S.events = [];
  S.reminders = []; // S no sabe nada de lo del animal
  await borrarAnimal("a1");
  expect(await todo()).toEqual({
    animals: 1,
    photos: 1,
    full: 1,
    events: 1,
    reminders: 1,
    categorias: 1,
    movimientos: 1,
    meta: 1,
  });
  expect((await filas("photos")).map((p) => p.animalId)).toEqual(["a2"]);
});

test("borrarAnimal y borrarTodo usan una sola transacción cada uno", async () => {
  const spy = vi.spyOn(db!, "transaction");
  await borrarAnimal("a1");
  expect(spy).toHaveBeenCalledTimes(1);
  spy.mockClear();
  await borrarTodo();
  expect(spy).toHaveBeenCalledTimes(1);
  expect(spy.mock.calls[0][0]).toEqual([
    "animals",
    "photos",
    "full",
    "events",
    "reminders",
    "potreros",
    "categorias",
    "movimientos",
    "ventas",
    "pagosAlquiler",
    "meta",
  ]);
  expect(await todo()).toEqual({
    animals: 0,
    photos: 0,
    full: 0,
    events: 0,
    reminders: 0,
    categorias: 0,
    movimientos: 0,
    meta: 0,
  });
});

test("borrar un animal no borra gastos ni ingresos: la plata se gastó igual", async () => {
  await borrarAnimal("a1");
  expect((await filas("movimientos")).map((m) => m.id)).toEqual(["m1"]);
  expect((await filas("categorias")).map((c) => c.id)).toEqual(["c1"]);
});
