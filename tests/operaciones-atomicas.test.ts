// H5: agregar o borrar una foto, y guardar o borrar un registro, hacían varias escrituras sueltas
// (foto y luego su versión completa; registro, luego el recordatorio "repetir", luego el potrero).
// Si la segunda fallaba (sin espacio, app cerrada a mitad), quedaba todo a medias: una foto sin
// versión completa, un registro sin su recordatorio, o el potrero del animal desfasado del historial.
// Ahora cada acción es una sola transacción: o se guarda todo o no cambia nada.
import { beforeEach, expect, test } from "vitest";
import { getOne, put } from "../src/db/idb";
import { S, loadAll } from "../src/state";
import {
  agregarFotos,
  borrarFoto,
  borrarRegistro,
  guardarRegistro,
  type FotoNueva,
} from "../src/db/repo";
import { baseNueva, filas } from "./helpers";
import type { Animal, Evento, Recordatorio } from "../src/model/types";

const animal = (o: Partial<Animal> = {}): Animal => ({
  id: "a1",
  creado: 1,
  portadaId: null,
  arete: "1",
  nombre: "",
  areteOficial: "",
  sexo: "H",
  raza: "",
  nacimiento: "",
  madre: "",
  padre: "",
  potreroId: "Norte",
  estado: "finca",
  estadoFecha: "",
  estadoNota: "",
  notas: "",
  origen: "",
  ...o,
});
const foto = (n: string): FotoNueva => ({
  full: new Blob(["full" + n], { type: "image/jpeg" }),
  thumb: new Blob(["mini" + n], { type: "image/jpeg" }),
  fecha: "2026-12-15",
});
/** Algo que IndexedDB no puede guardar (DataCloneError): simula un fallo a mitad de la operación. */
const malo = (() => 1) as unknown as string;
const cambio = (id: string, fecha: string, potreroId: string): Evento => ({
  id,
  animalId: "a1",
  tipo: "Cambio de potrero",
  fecha,
  detalle: "",
  peso: "",
  potreroId,
  creado: 1,
});
const recordatorio = (o: Partial<Recordatorio> = {}): Recordatorio => ({
  id: "r1",
  animalId: "a1",
  fecha: "2027-01-15",
  texto: "Vacuna (repetir)",
  hecho: false,
  creado: 1,
  ...o,
});
const potrero = async () => (await getOne("animals", "a1"))!.potreroId;
/** Hace que guardar el animal falle (lo que está en memoria trae un dato que la base no acepta). */
const romperAnimalEnMemoria = () => {
  S.animals[0].notas = malo;
};

beforeEach(baseNueva);

test("agregar fotos guarda miniatura y completa de cada una y pone portada si no había", async () => {
  await put("animals", animal());
  await loadAll();
  const ids = await agregarFotos(S.animals[0].id, [foto("1"), foto("2")]);
  expect((await filas("photos")).map((p) => p.id).sort()).toEqual([...ids].sort());
  expect((await filas("full")).map((p) => p.id).sort()).toEqual([...ids].sort());
  expect((await getOne("animals", "a1"))!.portadaId).toBe(ids[0]);
});

test("exploit: si una foto falla, no queda ninguna a medias (ni miniatura sin completa ni portada rota)", async () => {
  await put("animals", animal());
  await loadAll();
  await expect(
    agregarFotos(S.animals[0].id, [foto("1"), { ...foto("2"), full: malo as unknown as Blob }]),
  ).rejects.toThrow();
  expect((await filas("photos")).length).toBe(0);
  expect((await filas("full")).length).toBe(0);
  expect((await getOne("animals", "a1"))!.portadaId).toBeNull();
});

test("borrar la foto de portada borra miniatura y completa y quita la portada", async () => {
  await put("animals", animal());
  await loadAll();
  const [id] = await agregarFotos(S.animals[0].id, [foto("1")]);
  await loadAll();
  await borrarFoto(S.animals[0], id);
  expect((await filas("photos")).length).toBe(0);
  expect((await filas("full")).length).toBe(0);
  expect((await getOne("animals", "a1"))!.portadaId).toBeNull();
});

test("exploit: si no se puede quitar la portada, la foto no se borra a medias", async () => {
  await put("animals", animal());
  await loadAll();
  const [id] = await agregarFotos(S.animals[0].id, [foto("1")]);
  await loadAll();
  romperAnimalEnMemoria();
  await expect(borrarFoto(S.animals[0], id)).rejects.toThrow();
  expect((await filas("photos")).length).toBe(1);
  expect((await filas("full")).length).toBe(1);
  expect((await getOne("animals", "a1"))!.portadaId).toBe(id);
});

test("guardar un cambio de potrero con 'repetir' guarda registro, recordatorio y potrero juntos", async () => {
  await put("animals", animal());
  await loadAll();
  await guardarRegistro(cambio("e1", "2026-12-15", "Quebrada"), recordatorio());
  expect((await filas("events")).length).toBe(1);
  expect((await filas("reminders")).length).toBe(1);
  expect(await potrero()).toBe("Quebrada");
});

test("exploit: si el recordatorio falla, el registro no queda guardado sin él", async () => {
  await put("animals", animal());
  await loadAll();
  await expect(
    guardarRegistro(cambio("e1", "2026-12-15", "Quebrada"), recordatorio({ texto: malo })),
  ).rejects.toThrow();
  expect((await filas("events")).length).toBe(0);
  expect((await filas("reminders")).length).toBe(0);
  expect(await potrero()).toBe("Norte");
});

test("exploit: si no se puede actualizar el potrero, el registro no queda desfasado del animal", async () => {
  await put("animals", animal());
  await loadAll();
  romperAnimalEnMemoria();
  await expect(
    guardarRegistro(cambio("e1", "2026-12-15", "Quebrada"), recordatorio()),
  ).rejects.toThrow();
  expect((await filas("events")).length).toBe(0);
  expect((await filas("reminders")).length).toBe(0);
  expect(await potrero()).toBe("Norte");
});

test("editar un cambio de potrero a otro tipo devuelve el potrero del cambio anterior", async () => {
  await put("animals", animal({ potreroId: "Quebrada" }));
  await put("events", cambio("e1", "2026-01-01", "Sur"));
  await put("events", cambio("e2", "2026-02-01", "Quebrada"));
  await loadAll();
  await guardarRegistro(
    { ...cambio("e2", "2026-02-01", ""), tipo: "Nota", detalle: "era nota" },
    null,
    "Cambio de potrero",
  );
  expect(await potrero()).toBe("Sur");
});

test("borrar el cambio de potrero más reciente vuelve al anterior en la misma operación", async () => {
  await put("animals", animal({ potreroId: "Quebrada" }));
  await put("events", cambio("e1", "2026-01-01", "Sur"));
  await put("events", cambio("e2", "2026-02-01", "Quebrada"));
  await loadAll();
  await borrarRegistro(S.events.find((e) => e.id === "e2")!);
  expect((await filas("events")).map((e) => e.id)).toEqual(["e1"]);
  expect(await potrero()).toBe("Sur");
});

test("exploit: si no se puede volver al potrero anterior, el registro no se borra", async () => {
  await put("animals", animal({ potreroId: "Quebrada" }));
  await put("events", cambio("e1", "2026-01-01", "Sur"));
  await put("events", cambio("e2", "2026-02-01", "Quebrada"));
  await loadAll();
  romperAnimalEnMemoria();
  await expect(borrarRegistro(S.events.find((e) => e.id === "e2")!)).rejects.toThrow();
  expect((await filas("events")).length).toBe(2);
  expect(await potrero()).toBe("Quebrada");
});
