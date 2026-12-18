// A-3: "Reemplazar todo" vaciaba las tablas y después escribía fila por fila. Si algo fallaba
// a medias (foto corrupta, espacio lleno), el usuario se quedaba sin sus datos.
// Ahora las fotos se preparan en la tabla `etapa` y todo se escribe al final en una sola transacción.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { beforeEach, expect, test } from "vitest";
import { put, enTransaccion } from "../src/db/idb";
import { aplicarRespaldo, desdeV1, leerRespaldo } from "../src/backup/restore";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";

const miniatura = async (full: Blob) => ({
  full,
  thumb: new Blob(["mini"], { type: "image/jpeg" }),
});
const MIO = { id: "mio", arete: "propio" } as Animal;

/** Lo que hay en la base, tabla por tabla (sin meta). */
const estado = async () => ({
  animals: (await filas("animals")).map((a) => a.id),
  events: (await filas("events")).map((e) => e.id),
  reminders: (await filas("reminders")).map((r) => r.id),
  photos: (await filas("photos")).map((p) => p.id),
  full: (await filas("full")).map((p) => p.id),
});

beforeEach(async () => {
  await baseNueva();
  await put("animals", MIO);
  await put("events", {
    id: "ev-mio",
    animalId: "mio",
    tipo: "Nota",
    fecha: "2026-01-01",
    detalle: "",
    peso: "",
    potreroId: "",
    creado: 1,
  });
});
const ANTES = { animals: ["mio"], events: ["ev-mio"], reminders: [], photos: [], full: [] };

test("exploit: foto con base64 roto en Reemplazar todo no borra lo que había", async () => {
  const d = JSON.parse(TEXTO);
  d.photos[2].data = "data:image/jpeg;base64,AAAAA"; // pasa la forma, pero atob falla
  await expect(
    aplicarRespaldo(leerRespaldo(JSON.stringify(d)), "rep", miniatura),
  ).rejects.toThrow();
  expect(await estado()).toEqual(ANTES);
});

test("exploit: imagen que no se puede decodificar (falla la miniatura) no borra nada", async () => {
  const falla = async () => {
    throw new Error("no es una imagen");
  };
  await expect(aplicarRespaldo(leerRespaldo(TEXTO), "rep", falla)).rejects.toThrow(
    "no es una imagen",
  );
  expect(await estado()).toEqual(ANTES);
});

test("si el paso final falla a medias (fila inválida al final), se revierte todo, también el vaciado", async () => {
  const r = desdeV1(leerRespaldo(TEXTO));
  r.reminders.push({ texto: "sin id" } as never); // sin id: IndexedDB rechaza la fila
  await expect(aplicarRespaldo(r, "rep", miniatura)).rejects.toThrow();
  expect(await estado()).toEqual(ANTES);
  expect(await filas("etapa")).toEqual([]);
});

test("enTransaccion: una clave inválida después de vaciar revierte también el vaciado", async () => {
  await expect(
    enTransaccion(["animals", "events"], (w) => {
      w.clear("animals");
      w.clear("events");
      w.put("animals", { id: "nuevo" } as Animal);
      w.put("animals", { id: { no: "es una clave" } } as unknown as Animal);
    }),
  ).rejects.toThrow();
  expect(await estado()).toEqual(ANTES);
});

test("cuando todo sale bien, Reemplazar deja exactamente el contenido del archivo", async () => {
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  expect(await estado()).toEqual({
    animals: ["a1", "a2", "a3"],
    events: ["e1", "e2", "e3", "e4", "e5"],
    reminders: ["r1", "r2", "r3", "r4"],
    photos: ["p1", "p2", "p3"],
    full: ["p1", "p2", "p3"],
  });
});
