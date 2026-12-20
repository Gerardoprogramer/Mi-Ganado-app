// Consultas sobre la copia en memoria (S): fotos en orden, portada, nombre en pantalla y pendientes.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { S } from "../src/state";
import { byId, coverOf, nombreA, pendientes, photosOf, urgentes } from "../src/model/queries";
import { addDays, today } from "../src/lib/dates";
import type { Animal, Foto, Recordatorio } from "../src/model/types";
import { fijarDia } from "./helpers";

const animal = (o: Partial<Animal>): Animal => ({
  id: "a",
  creado: 1,
  portadaId: null,
  arete: "",
  nombre: "",
  areteOficial: "",
  sexo: "H",
  raza: "",
  nacimiento: "",
  madre: "",
  padre: "",
  potreroId: "",
  estado: "finca",
  estadoFecha: "",
  estadoNota: "",
  notas: "",
  origen: "",
  ...o,
});
const foto = (id: string, fecha: string, creado: number, animalId = "a"): Foto => ({
  id,
  animalId,
  fecha,
  nota: "",
  thumb: new Blob(),
  creado,
});
const rec = (id: string, animalId: string, fecha: string, hecho = false): Recordatorio => ({
  id,
  animalId,
  fecha,
  texto: id,
  hecho,
  hechoFecha: null,
  creado: 1,
});

// «Hoy» fijo: la prueba compara con today() y no depende del reloj real (ni de la medianoche).
beforeEach(() => {
  fijarDia(2026, 12, 15);
});
afterEach(() => vi.useRealTimers());
beforeEach(() => {
  S.animals = [];
  S.photos = [];
  S.events = [];
  S.reminders = [];
});

test("las fotos van por fecha y, el mismo día, en el orden en que se tomaron", () => {
  S.photos = [
    foto("c", "2026-02-01", 1),
    foto("b", "2026-01-01", 9),
    foto("a", "2026-01-01", 2),
    foto("otro", "2025-01-01", 1, "x"),
  ];
  expect(photosOf("a").map((p) => p.id)).toEqual(["a", "b", "c"]);
  expect(photosOf(null)).toEqual([]);
});

test("portada: la elegida; si no hay o ya no existe, la más reciente; sin fotos, ninguna", () => {
  S.photos = [foto("vieja", "2025-01-01", 1), foto("nueva", "2026-01-01", 1)];
  expect(coverOf(animal({ portadaId: "vieja" })).id).toBe("vieja");
  expect(coverOf(animal({ portadaId: null })).id).toBe("nueva");
  expect(coverOf(animal({ portadaId: "borrada" })).id).toBe("nueva");
  expect(coverOf(animal({ id: "sin-fotos" }))).toBeNull();
});

test("nombre en pantalla: el arete; si no, el nombre; si no, «Sin identificar»", () => {
  expect(nombreA(animal({ arete: "12", nombre: "Lola" }))).toBe("Arete 12");
  expect(nombreA(animal({ nombre: "Lola" }))).toBe("Lola");
  expect(nombreA(animal({ areteOficial: "CR-1" }))).toBe("Sin identificar");
});

test("pendientes: sin hacer, de animales en finca que existen, por fecha; urgentes son los de hoy o antes", () => {
  const hoy = today();
  S.animals = [animal({ id: "a" }), animal({ id: "v", estado: "vendido" })];
  S.reminders = [
    rec("manana", "a", addDays(hoy, 1)),
    rec("ayer", "a", addDays(hoy, -1)),
    rec("hoy", "a", hoy),
    rec("hecho", "a", hoy, true),
    rec("vendido", "v", hoy),
    rec("suelto", "no-existe", hoy),
  ];
  expect(pendientes().map((r) => r.id)).toEqual(["ayer", "hoy", "manana"]);
  expect(urgentes()).toBe(2);
  expect(byId("v")!.estado).toBe("vendido");
  expect(byId(null)).toBeUndefined();
});
