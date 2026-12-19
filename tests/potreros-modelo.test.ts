// Reglas de model/potreros.ts, una prueba por regla: el texto de antes a potreros, el id estable,
// Combinar al restaurar y el potrero que se escribe en un formulario.
import { expect, test } from "vitest";
import {
  combinarPotreros,
  conPotreroId,
  desdeTexto,
  idDeNombre,
  ordenarPotreros,
  PotrerosDeTexto,
  resolverPotrero,
} from "../src/model/potreros";
import type { Animal, AnimalConTexto, Evento, EventoConTexto, Potrero } from "../src/model/types";

const p = (id: string, nombre: string, creado = 1): Potrero => ({
  id,
  creado,
  nombre,
  tipo: "propio",
  archivado: false,
});
const animalTexto = (id: string, potrero: string, creado = 1) =>
  ({ id, creado, arete: id, padre: "", potrero, estado: "finca" }) as unknown as AnimalConTexto;
const eventoTexto = (id: string, potrero: string, creado = 1) =>
  ({
    id,
    animalId: "a1",
    tipo: "Cambio de potrero",
    peso: "",
    potrero,
    creado,
  }) as unknown as EventoConTexto;
const animal = (id: string, potreroId: string) => ({ id, potreroId }) as Animal;
const evento = (id: string, potreroId: string) => ({ id, potreroId }) as Evento;

test("el id de un potrero del texto de antes es siempre el mismo para el mismo nombre, y no choca con uid()", () => {
  expect(idDeNombre("La Loma")).toBe(idDeNombre("La Loma"));
  expect(idDeNombre("La Loma")).not.toBe(idDeNombre("la loma"));
  expect(idDeNombre("La Loma")).toMatch(/^pt-[0-9a-z]+$/);
  expect(idDeNombre("x".repeat(200)).length).toBeLessThanOrEqual(64); // cabe en el id del respaldo
});

test("un nombre por potrero: sin espacios en los bordes; vacío o solo espacios no crea potrero", () => {
  const t = new PotrerosDeTexto();
  expect(t.id(" Norte ", 5)).toBe(t.id("Norte", 9));
  expect(t.id("", 1)).toBe("");
  expect(t.id("   ", 1)).toBe("");
  expect(t.id(undefined, 1)).toBe("");
  expect(t.id(null, 1)).toBe("");
  expect(t.potreros().map((x) => x.nombre)).toEqual(["Norte"]);
});

test("no une nombres que solo cambian en mayúsculas o tildes; los espacios de adentro se conservan", () => {
  const t = new PotrerosDeTexto();
  const ids = ["Quebrada", "quebrada", "Quebráda", "La  Loma", "La Loma"].map((n) => t.id(n, 1));
  expect(new Set(ids).size).toBe(5);
  expect(t.potreros().map((x) => x.nombre)).toContain("La  Loma");
});

test("un número como potrero (dato raro) se conserva como texto", () => {
  const t = new PotrerosDeTexto();
  t.id(7, 1);
  expect(t.potreros()[0].nombre).toBe("7");
});

test("creado del potrero: el de la fila más vieja que lo usa; 0 si ninguna trae uno válido", () => {
  const t = new PotrerosDeTexto();
  t.id("A", 50);
  t.id("A", 20);
  t.id("A", 90);
  t.id("B", undefined);
  t.id("B", -1);
  t.id("B", Number.NaN);
  // Del texto de antes salen sin `archivado`: lo pone la migración v7 (o la lectura del respaldo).
  const sin = ({ archivado: _, ...x }: Potrero) => x;
  expect(t.potreros()).toEqual([sin(p(idDeNombre("A"), "A", 20)), sin(p(idDeNombre("B"), "B", 0))]);
});

test("si dos nombres dieran el mismo id, el segundo lleva un número y no se pisan", () => {
  const t = new PotrerosDeTexto(() => "pt-igual");
  const a = t.id("Norte", 1),
    b = t.id("Sur", 1),
    c = t.id("Este", 1);
  expect([a, b, c]).toEqual(["pt-igual", "pt-igual-2", "pt-igual-3"]);
  expect(t.id("Sur", 1)).toBe("pt-igual-2");
});

test("conPotreroId pone potreroId en el lugar de potrero y conserva el resto, también un «__proto__»", () => {
  const fila = JSON.parse(
    '{"id":"a1","padre":"","potrero":"Norte","estado":"finca","__proto__":{"x":1}}',
  );
  const r = conPotreroId(fila, "pt-1");
  expect(Object.keys(r)).toEqual(["id", "padre", "potreroId", "estado", "__proto__"]);
  expect(Object.getPrototypeOf(r)).toBe(Object.prototype);
  expect(({} as Record<string, unknown>).x).toBeUndefined();
  expect(Object.keys(conPotreroId({ id: "a2" }, ""))).toEqual(["id", "potreroId"]);
});

test("desdeTexto: animales y registros con el mismo nombre comparten potrero; los de solo registros también entran", () => {
  const r = desdeTexto(
    [animalTexto("a1", "Norte", 10), animalTexto("a2", " Norte"), animalTexto("a3", "")],
    [eventoTexto("e1", "Norte", 5), eventoTexto("e2", "Solo aquí")],
  );
  expect(r.potreros.map((x) => [x.nombre, x.creado])).toEqual([
    ["Norte", 1],
    ["Solo aquí", 1],
  ]);
  const norte = r.potreros[0].id;
  expect(r.animals.map((a) => a.potreroId)).toEqual([norte, norte, ""]);
  expect(r.events.map((e) => e.potreroId)).toEqual([norte, r.potreros[1].id]);
  expect(r.animals.every((a) => !("potrero" in a))).toBe(true);
});

test("Combinar: mismo id, el del archivo reemplaza al del celular", () => {
  const c = combinarPotreros([p("x", "Viejo")], {
    potreros: [p("x", "Nuevo")],
    animals: [animal("a1", "x")],
    events: [],
  });
  expect(c.potreros).toEqual([p("x", "Nuevo")]);
  expect(c.animals[0].potreroId).toBe("x");
});

test("Combinar: otro id con el mismo nombre exacto usa el del celular y no crea otro igual", () => {
  const c = combinarPotreros([p("cel", "Norte")], {
    potreros: [p("arch", "Norte"), p("sur", "Sur")],
    animals: [animal("a1", "arch"), animal("a2", "sur"), animal("a3", "")],
    events: [evento("e1", "arch")],
  });
  expect(c.potreros).toEqual([p("sur", "Sur")]);
  expect(c.animals.map((a) => a.potreroId)).toEqual(["cel", "sur", ""]);
  expect(c.events[0].potreroId).toBe("cel");
});

test("Combinar: un nombre que solo cambia en mayúsculas es otro potrero (lo une el usuario)", () => {
  const c = combinarPotreros([p("cel", "Norte")], {
    potreros: [p("arch", "norte")],
    animals: [],
    events: [],
  });
  expect(c.potreros).toEqual([p("arch", "norte")]);
});

test("Combinar: el nombre se compara con el que queda después de los reemplazos por id", () => {
  // En el celular «Norte» es «cel»; el archivo le cambia el nombre a «Sur» y trae otro «Norte».
  const c = combinarPotreros([p("cel", "Norte")], {
    potreros: [p("cel", "Sur"), p("arch", "Norte")],
    animals: [animal("a1", "arch")],
    events: [],
  });
  expect(c.potreros).toEqual([p("cel", "Sur"), p("arch", "Norte")]);
  expect(c.animals[0].potreroId).toBe("arch");
});

test("Combinar: dos potreros del archivo con el mismo nombre quedan en uno", () => {
  const c = combinarPotreros([], {
    potreros: [p("a", "Norte"), p("b", "Norte")],
    animals: [animal("a1", "b")],
    events: [],
  });
  expect(c.potreros).toEqual([p("a", "Norte")]);
  expect(c.animals[0].potreroId).toBe("a");
});

test("formulario: vacío es sin potrero; el nombre exacto usa el que existe", () => {
  const ps = [p("n", "Norte"), p("q", "Quebrada")];
  expect(resolverPotrero("   ", ps)).toEqual({ id: "", nuevo: null });
  expect(resolverPotrero(" Norte ", ps)).toEqual({ id: "n", nuevo: null });
});

test("formulario: con otras mayúsculas o sin tildes usa el que existe (no crea «norte» al lado de «Norte»)", () => {
  const ps = [p("n", "Norte"), p("q", "Quebráda")];
  expect(resolverPotrero("NORTE", ps).id).toBe("n");
  expect(resolverPotrero("quebrada", ps).id).toBe("q");
});

test("formulario: si hay varios parecidos manda el exacto, y si no, el más viejo", () => {
  const ps = [p("b", "la loma", 5), p("a", "La Loma", 9), p("c", "LA LOMA", 1)];
  expect(resolverPotrero("la loma", ps).id).toBe("b");
  expect(resolverPotrero("La loma", ps).id).toBe("c");
});

test("formulario: un nombre nuevo trae el potrero nuevo (propio, sin espacios en los bordes)", () => {
  const r = resolverPotrero("  Potrero nuevo ", [p("n", "Norte")], 1234);
  expect(r.nuevo).toEqual({
    id: r.id,
    creado: 1234,
    nombre: "Potrero nuevo",
    tipo: "propio",
    archivado: false,
  });
  expect(r.id).not.toMatch(/-/); // id de uid(): no choca con los del texto de antes
});

test("orden como lo lee una persona: «Potrero 2» antes que «Potrero 10»", () => {
  expect(
    ordenarPotreros([p("1", "Potrero 10"), p("2", "Potrero 2"), p("3", "Árbol")]).map(
      (x) => x.nombre,
    ),
  ).toEqual(["Árbol", "Potrero 2", "Potrero 10"]);
});
