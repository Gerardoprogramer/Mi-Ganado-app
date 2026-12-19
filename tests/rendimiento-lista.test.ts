// @vitest-environment jsdom
// Con 1000 animales y 5000 fotos, pintar la lista (y cada tecla en el buscador) no puede recorrer
// todas las fotos por cada tarjeta: eran unos 5 millones de pasos por tecla en un celular viejo.
// Las fotos se agrupan por animal una vez por render.
import { afterEach, beforeAll, expect, test } from "vitest";
import { ir, montarApp, cargarEjemplo } from "./a11y-entorno";
import { S } from "../src/state";
import { photosOf } from "../src/model/queries";
import type { Animal, Foto } from "../src/model/types";

beforeAll(montarApp);
afterEach(cargarEjemplo);

/** Lista que cuenta cuántas veces se recorre entera (filter, map, for…of, etc.). */
function contada<T>(l: T[]) {
  const c = { veces: 0 };
  const recorre = new Set<PropertyKey>([
    "filter",
    "map",
    "forEach",
    "find",
    "findIndex",
    "some",
    "every",
    "reduce",
    Symbol.iterator,
  ]);
  const p = new Proxy(l, {
    get(o, k, r) {
      if (recorre.has(k)) c.veces++;
      return Reflect.get(o, k, r);
    },
  });
  return { lista: p, c };
}

function hatoGrande() {
  const animals: Animal[] = Array.from({ length: 1000 }, (_, i) => ({
    id: "g" + i,
    creado: i,
    portadaId: null,
    arete: String(i),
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
  }));
  const fotos: Foto[] = animals.flatMap((a) =>
    Array.from({ length: 5 }, (_, k) => ({
      id: a.id + "f" + k,
      animalId: a.id,
      fecha: "2026-0" + (5 - k) + "-01",
      nota: "",
      thumb: new Blob(["x"]),
      creado: k,
    })),
  );
  return { animals, fotos };
}

test("pintar el hato recorre las fotos unas pocas veces, no una por animal", async () => {
  const { animals, fotos } = hatoGrande();
  const { lista, c } = contada(fotos);
  S.animals = animals;
  S.photos = lista;
  S.events = [];
  S.reminders = [];
  await ir("");
  expect(document.querySelectorAll("#lista .card.animal")).toHaveLength(1000);
  expect(c.veces).toBeLessThan(10);
});

test("photosOf sigue dando las fotos del animal ordenadas, también después de cambiar S.photos", () => {
  const { animals, fotos } = hatoGrande();
  S.animals = animals;
  S.photos = fotos;
  expect(photosOf("g3").map((p) => p.id)).toEqual(["g3f4", "g3f3", "g3f2", "g3f1", "g3f0"]);
  S.photos = fotos.filter((p) => p.id !== "g3f4");
  expect(photosOf("g3").map((p) => p.id)).toEqual(["g3f3", "g3f2", "g3f1", "g3f0"]);
  expect(photosOf(null)).toEqual([]);
  expect(photosOf("no-existe")).toEqual([]);
});
