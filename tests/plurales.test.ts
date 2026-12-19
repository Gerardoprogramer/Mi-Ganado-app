// @vitest-environment jsdom
// Con uno solo, singular: «1 animal y 1 foto», «1 registro». Con 0 o más de uno, plural.
import { afterEach, beforeAll, expect, test } from "vitest";
import { cargarEjemplo, ir, montarApp } from "./a11y-entorno";
import { hastaQue } from "./helpers";
import { S } from "../src/state";
import { plural } from "../src/lib/text";
import { hojaRestaurarHTML, preguntaRespaldoHTML } from "../src/backup/restore";
import { viewAnimal } from "../src/views/animal";

beforeAll(montarApp);
afterEach(cargarEjemplo);

test("plural()", () => {
  expect(plural(0, "foto", "fotos")).toBe("0 fotos");
  expect(plural(1, "foto", "fotos")).toBe("1 foto");
  expect(plural(2, "foto", "fotos")).toBe("2 fotos");
});

test("hoja de restaurar y «¿Guardar primero un respaldo?» con un animal y una foto", () => {
  expect(hojaRestaurarHTML({ animals: [{}], photos: [{}], fecha: "" })).toContain(
    "1 animal y 1 foto.",
  );
  expect(hojaRestaurarHTML({ animals: [], photos: [{}, {}], fecha: "" })).toContain(
    "0 animales y 2 fotos.",
  );
  expect(preguntaRespaldoHTML({ animals: [{}], photos: [{}], lastBackup: null })).toContain(
    "1 animal y 1 foto.",
  );
});

test("historial con un solo registro", () => {
  S.events = S.events
    .filter((e) => e.animalId !== "a1")
    .concat({
      id: "e1",
      animalId: "a1",
      tipo: "Nota",
      fecha: "2026-01-01",
      detalle: "",
      peso: "",
      potreroId: "",
      creado: 1,
    });
  expect(viewAnimal("a1")).toContain("<small>1 registro</small>");
});

test("Respaldo: espacio usado con un animal y una foto", async () => {
  S.animals = S.animals.slice(0, 1);
  S.photos = S.photos.slice(0, 1);
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    value: { estimate: async () => ({ usage: 0 }), persisted: async () => true },
  });
  await ir("ajustes");
  await hastaQue(
    () => /animal/.test(document.querySelector("#stor")?.textContent ?? ""),
    "calcular el espacio usado",
  );
  expect(document.querySelector("#stor")!.textContent).toMatch(/^1 animal, 1 foto\./);
  Reflect.deleteProperty(navigator, "storage");
});
