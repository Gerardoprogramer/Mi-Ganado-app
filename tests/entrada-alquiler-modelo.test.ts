// Entrada anotada al salir (src/model/alquiler.ts y src/model/lote.ts), una prueba por regla: el
// ejemplo del informe con números a mano (A por días ₡9000 desde el 5 ene, un animal sin cambio hacia A
// que sale a C el 1 mar), lo mismo en cabezas presentes, cuándo se anota y cuándo no, la fecha (la
// misma de «sin fecha de entrada»), el grupo (Revisar, armar, revisarLote) y qué borra «Deshacer».
import { describe, expect, test } from "vitest";
import {
  calcular,
  contexto,
  datosDe,
  DETALLE_ENTRADA,
  entradaAlSalir,
  eventoEntrada,
  periodos,
} from "../src/model/alquiler";
import {
  armarLote,
  borradorLote,
  planDeshacer,
  revisarCambio,
  revisarLote,
} from "../src/model/lote";
import { idCompra } from "../src/model/ventas";
import type { Animal, Evento, Movimiento, Potrero, UltimoLote } from "../src/model/types";

const HOY = "2026-06-15";
const alquilado = (id: string, modo: "presentes" | "prorrateo", o: Partial<Potrero> = {}) =>
  ({
    id,
    creado: 1,
    nombre: id === "A" ? "La Loma" : id,
    tipo: "alquilado",
    archivado: false,
    tarifa: 9000,
    diaPago: 5,
    modo,
    desde: "2026-01-05",
    hasta: "",
    alDiaHasta: "",
    ...o,
  }) as Potrero;
const propio = (id: string): Potrero => ({
  id,
  creado: 1,
  nombre: id,
  tipo: "propio",
  archivado: false,
});
const animal = (id: string, o: Partial<Animal> = {}): Animal => ({
  id,
  creado: new Date(2026, 0, 1, 12).getTime(),
  portadaId: null,
  arete: id.toUpperCase(),
  nombre: "",
  areteOficial: "",
  sexo: "H",
  raza: "",
  nacimiento: "",
  madre: "",
  padre: "",
  potreroId: "A",
  estado: "finca",
  estadoFecha: "",
  estadoNota: "",
  notas: "",
  origen: "",
  ...o,
});
const cambio = (id: string, animalId: string, fecha: string, potreroId: string): Evento => ({
  id,
  animalId,
  tipo: "Cambio de potrero",
  fecha,
  detalle: "",
  peso: "",
  potreroId,
  creado: 10,
});
const ctx = (as: Animal[], evs: Evento[] = [], movs: Movimiento[] = []) => contexto(as, evs, movs);

/** Montos de los 3 primeros períodos de A (vencen el 5 feb, el 5 mar y el 5 abr). */
function montos(A: Potrero, as: Animal[], evs: Evento[]) {
  const p = A as Extract<Potrero, { tipo: "alquilado" }>;
  const it = periodos(p, []),
    c = ctx(as, evs);
  const r: number[] = [];
  for (let i = 0; i < 3; i++) r.push(calcular(datosDe(p, it.next().value), c, HOY).monto);
  return r;
}

describe("el ejemplo del informe, con números a mano", () => {
  const salida = cambio("s", "x", "2026-03-01", "C");
  test("por días: sin la entrada, al salir A cobra 0; con ella, 9000, 7714 y 0", () => {
    const A = alquilado("A", "prorrateo");
    // Antes de salir: sin fecha de entrada, cuenta desde el 5 ene (el «desde» de A).
    expect(montos(A, [animal("x")], [])).toEqual([9000, 9000, 9000]);
    // Hoy (el error): sale a C el 1 mar sin entrada anotada y A deja de cobrarlo del todo.
    expect(montos(A, [animal("x", { potreroId: "C" })], [salida])).toEqual([0, 0, 0]);
    // La entrada que se anota: el 5 ene, el día desde el que ya se cobraba.
    const x = entradaAlSalir(animal("x"), "C", "2026-03-01", [A], ctx([animal("x")]))!;
    expect(x.fecha).toBe("2026-01-05");
    const ent = eventoEntrada("x", { potreroId: "A", fecha: x.fecha }, "ent", 11);
    // 5 ene a 5 feb: 31 de 31 días = 9000. 5 feb a 1 mar: 24 de 28 días, 9000 × 24 / 28 = 7714,29 → 7714.
    // Desde el 5 mar ya no está.
    expect(montos(A, [animal("x", { potreroId: "C" })], [ent, salida])).toEqual([9000, 7714, 0]);
    expect(Math.round((9000 * 24) / 28)).toBe(7714);
  });
  test("cabezas presentes: sin la entrada, 0; con ella, 9000 (estaba el 5 feb) y 0 (no estaba el 5 mar)", () => {
    const A = alquilado("A", "presentes");
    expect(montos(A, [animal("x", { potreroId: "C" })], [salida])).toEqual([0, 0, 0]);
    const ent = eventoEntrada("x", { potreroId: "A", fecha: "2026-01-05" }, "ent", 11);
    expect(montos(A, [animal("x", { potreroId: "C" })], [ent, salida])).toEqual([9000, 0, 0]);
  });
  test("el registro de la entrada es un «Cambio de potrero» normal con su detalle", () => {
    expect(eventoEntrada("x", { potreroId: "A", fecha: "2026-01-05" }, "ent", 11)).toEqual({
      id: "ent",
      animalId: "x",
      tipo: "Cambio de potrero",
      fecha: "2026-01-05",
      detalle: "Entrada anotada al salir (no tenía fecha)",
      peso: "",
      potreroId: "A",
      creado: 11,
    });
    expect(DETALLE_ENTRADA).toBe("Entrada anotada al salir (no tenía fecha)");
  });
});

describe("cuándo se anota la entrada", () => {
  const A = alquilado("A", "prorrateo");
  const sale = (a: Animal, ps: Potrero[], evs: Evento[] = [], fecha = "2026-03-01", a2 = "C") =>
    entradaAlSalir(a, a2, fecha, ps, ctx([a], evs));
  test("sale de un alquilado sin ningún cambio hacia él: sí, también a «Sin potrero»", () => {
    expect(sale(animal("x"), [A])).toMatchObject({ fecha: "2026-01-05" });
    expect(sale(animal("x"), [A], [], "2026-03-01", "")).toMatchObject({ fecha: "2026-01-05" });
  });
  test("un alquilado archivado también cuenta", () => {
    expect(sale(animal("x"), [{ ...A, archivado: true }])).toMatchObject({ fecha: "2026-01-05" });
  });
  test("ya tiene un cambio hacia ese potrero: no (su entrada ya está)", () => {
    expect(sale(animal("x"), [A], [cambio("e", "x", "2026-01-20", "A")])).toBeNull();
  });
  test("sale de un potrero propio: no (no se cobra)", () => {
    expect(sale(animal("x", { potreroId: "B" }), [propio("B")])).toBeNull();
  });
  test("sin potrero, o un potrero que no existe: no", () => {
    expect(sale(animal("x", { potreroId: "" }), [A])).toBeNull();
    expect(sale(animal("x", { potreroId: "Z" }), [A])).toBeNull();
  });
  test("un cambio HACIA el mismo potrero no es una salida: no (caso no cubierto)", () => {
    expect(sale(animal("x"), [A], [], "2026-03-01", "A")).toBeNull();
  });
  test("solo si la entrada es anterior a la salida: el mismo día o antes, no", () => {
    expect(sale(animal("x"), [A], [], "2026-01-05")).toBeNull();
    expect(sale(animal("x"), [A], [], "2026-01-01")).toBeNull();
    expect(sale(animal("x"), [A], [], "2026-01-06")).toMatchObject({ fecha: "2026-01-05" });
  });
  test("la fecha es la de «sin fecha de entrada»: el día más tardío (compra, nacimiento, anotado)", () => {
    const compra: Movimiento = {
      id: idCompra("x"),
      creado: 1,
      tipo: "gasto",
      fecha: "2026-02-01",
      monto: 100000,
      categoriaId: "fija-compra",
      detalle: "",
      animalId: "x",
      origen: "compra",
      refId: "",
    };
    const a = animal("x", { origen: "comprado" });
    expect(entradaAlSalir(a, "C", "2026-03-01", [A], ctx([a], [], [compra]))!.fecha).toBe(
      "2026-02-01",
    );
    const n = animal("x", { origen: "nacido", nacimiento: "2026-01-20" });
    expect(sale(n, [A])!.fecha).toBe("2026-01-20");
    const tarde = animal("x", { creado: new Date(2026, 1, 10, 9).getTime() });
    expect(sale(tarde, [A])!.fecha).toBe("2026-02-10");
  });
});

describe("en grupo", () => {
  const A = alquilado("A", "prorrateo");
  const potreros = [A, propio("B"), alquilado("C", "prorrateo")];
  const as = [
    animal("a1"),
    animal("a2"),
    animal("a3", { potreroId: "B" }),
    animal("a4", { creado: new Date(2026, 1, 25, 9).getTime() }),
  ];
  const evs = [cambio("e-a1", "a1", "2026-01-10", "A")];
  const datos = { events: evs, potreros, pagos: [], movimientos: [] };
  let n = 0;
  const nuevoId = () => "id" + ++n;
  const b = () => ({
    ...borradorLote("2026-03-01", ["a1", "a2", "a3", "a4"]),
    tipo: "Cambio de potrero" as const,
    destino: "C",
  });
  test("Revisar lista solo a los que salen de un alquilado sin entrada, con su fecha", () => {
    const r = revisarCambio(b(), as, datos, 1000, nuevoId)!;
    expect(r.mueven).toEqual(["a1", "a2", "a3", "a4"]);
    expect(r.entradas).toEqual([
      { animalId: "a2", potreroId: "A", fecha: "2026-01-05" },
      { animalId: "a4", potreroId: "A", fecha: "2026-02-25" },
    ]);
  });
  test("armar: una entrada por animal, con id hecho una vez (guardar dos veces no repite)", () => {
    const br = b();
    const l1 = armarLote(br, as, 1000, nuevoId, datos),
      l2 = armarLote(br, as, 1000, nuevoId, datos);
    expect(l1.entradas!.map((e) => [e.animalId, e.potreroId, e.fecha, e.detalle])).toEqual([
      ["a2", "A", "2026-01-05", DETALLE_ENTRADA],
      ["a4", "A", "2026-02-25", DETALLE_ENTRADA],
    ]);
    expect(l2.entradas).toEqual(l1.entradas);
    expect(l2.eventos).toEqual(l1.eventos);
    expect(new Set([...l1.eventos, ...l1.entradas!].map((e) => e.id)).size).toBe(6);
  });
  test("sin nadie que salga de un alquilado sin entrada, el grupo no lleva entradas", () => {
    const l = armarLote({ ...b(), ids: ["a1", "a3"] }, as, 1000, nuevoId, datos);
    expect(l.entradas).toBeUndefined();
  });
  test("revisarLote: rechaza una entrada que no cuadra", () => {
    const l = armarLote(b(), as, 1000, nuevoId, datos);
    expect(() => revisarLote(l)).not.toThrow();
    const con =
      (cambiar: (e: Evento) => Evento, otro: Partial<UltimoLote> = {}) =>
      () =>
        revisarLote({ ...l, ...otro, entradas: [cambiar(l.entradas![0]), l.entradas![1]] });
    expect(con((e) => ({ ...e, fecha: "2026-03-01" }))).toThrow("entrada");
    expect(con((e) => ({ ...e, fecha: "2026-03-02" }))).toThrow("entrada");
    expect(con((e) => ({ ...e, fecha: "5 ene" }))).toThrow("entrada");
    expect(con((e) => ({ ...e, potreroId: "B" }))).toThrow("entrada");
    expect(con((e) => ({ ...e, potreroId: "C" }))).toThrow("entrada");
    expect(con((e) => ({ ...e, potreroId: "" }))).toThrow("entrada");
    expect(con((e) => ({ ...e, detalle: "otro" }))).toThrow("entrada");
    expect(con((e) => ({ ...e, tipo: "Nota" }))).toThrow("entrada");
    expect(con((e) => ({ ...e, peso: "3" }))).toThrow("entrada");
    expect(con((e) => ({ ...e, animalId: "a4" }))).toThrow("entrada");
    expect(con((e) => ({ ...e, animalId: "zz" }))).toThrow("entrada");
    // Una entrada solo va en un cambio de potrero.
    expect(() =>
      revisarLote({
        creado: 1,
        tipo: "Vacuna",
        fecha: "2026-03-01",
        eventos: [{ ...l.eventos[0], tipo: "Vacuna", potreroId: "" }],
        recordatorios: [],
        entradas: [],
      }),
    ).toThrow("potreros");
  });
  test("deshacer: la entrada se borra con su salida; si la salida se editó, las dos se quedan", () => {
    const l = armarLote(b(), as, 1000, nuevoId, datos);
    const [, s2, , s4] = l.eventos,
      [e2, e4] = l.entradas!;
    expect(planDeshacer(l, [...l.eventos, ...l.entradas!], [])).toMatchObject({
      eventos: l.eventos.map((e) => e.id),
      entradas: [e2.id, e4.id],
      editados: 0,
    });
    // a2: la salida se editó (se queda) → su entrada también. a4: la entrada se editó → se queda.
    const ahora = [
      ...l.eventos.filter((e) => e !== s2),
      { ...s2, detalle: "Con el toro" },
      e2,
      { ...e4, fecha: "2026-02-26" },
    ];
    expect(planDeshacer(l, ahora, [])).toMatchObject({
      eventos: l.eventos.filter((e) => e !== s2).map((e) => e.id),
      entradas: [],
      editados: 2,
    });
    expect(s4.animalId).toBe("a4");
  });
});
