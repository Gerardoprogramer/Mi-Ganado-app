// Cálculo del alquiler (model/alquiler.ts), regla por regla y con una tabla de casos: fechas de pago
// (febrero de año bisiesto y no bisiesto con día 29, 30 y 31), períodos (primero, último, «hasta»,
// cambio del día de pago, «Pagos al día hasta»), estancias [entrada, salida) (A→B→C el mismo día,
// reentradas, «Sin potrero», venta a mitad), presentes (cabezas el día del pago, estimado) y prorrateo
// (redondeo por animal, total = suma de lo redondeado, tope de una tarifa), animales sin fecha de
// entrada o de salida, el pago congelado y lo que se revisa de él, combinar y el respaldo.
// Cada monto esperado está sacado a mano en el comentario de su caso.
import { describe, expect, test } from "vitest";
import {
  alquilerParaRespaldo,
  alquileresPorPagar,
  anteriorFechaDePago,
  armarPago,
  calcular,
  combinarPagos,
  contexto,
  dariaHoy,
  esFechaDePago,
  estancias,
  fechaDePago,
  gastoDeAlquiler,
  idPago,
  periodos,
  porPagar,
  problemaDePago,
  restar,
  sePuedePagar,
  siguienteFechaDePago,
  vencidosAlquiler,
  vencidosSinPagar,
  type PeriodoAlquiler,
  type PorPagar,
} from "../src/model/alquiler";
import { gastoDeCompra, recuperado } from "../src/model/ventas";
import type {
  Animal,
  Evento,
  Movimiento,
  PagoAlquiler,
  Potrero,
  PotreroAlquilado,
} from "../src/model/types";
import {
  EVENTOS_ALQUILER,
  GASTOS_ALQUILER,
  LOMA,
  NORTE,
  PAGOS_EJEMPLO,
  POTRERO_LOMA,
  potrerosConAlquiler,
} from "./alquiler-ejemplo";

// Datos de prueba.

/** Timestamp (ms) del mediodía local de una fecha: `creado` de un animal anotado ese día. */
const ms = (f: string) => {
  const [y, m, d] = f.split("-").map(Number);
  return new Date(y, m - 1, d, 12).getTime();
};
const animal = (id: string, x: Partial<Animal> = {}): Animal => ({
  id,
  creado: ms("2024-06-01"),
  portadaId: null,
  arete: id,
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
  ...x,
});
let n = 0;
const cambio = (animalId: string, fecha: string, potreroId: string): Evento => ({
  id: "e" + ++n,
  animalId,
  tipo: "Cambio de potrero",
  fecha,
  detalle: "",
  peso: "",
  potreroId,
  creado: ++n,
});
const nota = (animalId: string, fecha: string): Evento => ({
  ...cambio(animalId, fecha, ""),
  tipo: "Nota",
});
const alq = (x: Partial<PotreroAlquilado> = {}): PotreroAlquilado => ({
  id: "P",
  creado: 1,
  nombre: "Alquilado",
  tipo: "alquilado",
  archivado: false,
  tarifa: 30000,
  diaPago: 31,
  modo: "prorrateo",
  desde: "2025-01-01",
  hasta: "",
  alDiaHasta: "",
  ...x,
});
/** Los primeros `k` períodos del potrero. */
const primeros = (p: PotreroAlquilado, k: number, pagos: PagoAlquiler[] = []) => {
  const l: PeriodoAlquiler[] = [];
  for (const per of periodos(p, pagos)) {
    l.push(per);
    if (l.length === k) break;
  }
  return l;
};
/** El período que vence ese día. */
const periodo = (p: PotreroAlquilado, vence: string, pagos: PagoAlquiler[] = []) => {
  for (const per of periodos(p, pagos)) if (per.vence >= vence) return per;
  throw new Error("sin período " + vence);
};
/** Calcula el período que vence ese día con esos animales y registros. */
function cobro(
  p: PotreroAlquilado,
  vence: string,
  animals: Animal[],
  events: Evento[],
  hoy = "2030-01-01",
  movimientos: Movimiento[] = [],
) {
  const per = periodo(p, vence);
  expect(per.vence).toBe(vence);
  return calcular(
    {
      potreroId: p.id,
      tarifa: p.tarifa,
      modo: p.modo,
      desdeAlquiler: p.desde,
      tramos: per.tramos,
      diasPeriodo: per.diasPeriodo,
      conteo: per.conteo,
    },
    contexto(animals, events, movimientos),
    hoy,
  );
}
/** Un animal que entra al potrero P ese día (con su cambio de potrero). */
const entra = (id: string, fecha: string, x: Partial<Animal> = {}) => ({
  a: animal(id, { potreroId: "P", ...x }),
  e: cambio(id, fecha, "P"),
});

// Fechas de pago.

describe("fecha de pago del mes: el día de pago o el último día del mes", () => {
  test.each([
    [2025, 1, 31, "2025-01-31"],
    [2025, 2, 29, "2025-02-28"],
    [2025, 2, 30, "2025-02-28"],
    [2025, 2, 31, "2025-02-28"],
    [2028, 2, 28, "2028-02-28"],
    [2028, 2, 29, "2028-02-29"],
    [2028, 2, 30, "2028-02-29"],
    [2028, 2, 31, "2028-02-29"],
    [2026, 4, 31, "2026-04-30"],
    [2026, 3, 31, "2026-03-31"],
    [2026, 3, 1, "2026-03-01"],
  ])("%i-%i con día %i → %s", (y, m, dia, f) => {
    expect(fechaDePago(y, m, dia)).toBe(f);
    expect(esFechaDePago(f, dia)).toBe(true);
  });

  test.each([
    ["2028-02-28", 29],
    ["2028-02-28", 31],
    ["2026-01-30", 31],
    ["2026-03-30", 31],
    ["2025-02-27", 29],
  ])("%s no es fecha de pago con día %i", (f, dia) => {
    expect(esFechaDePago(f, dia)).toBe(false);
  });

  test.each([
    ["2025-01-29", 29, "2025-02-28"],
    ["2025-02-28", 29, "2025-03-29"],
    ["2028-01-31", 30, "2028-02-29"],
    ["2028-02-29", 30, "2028-03-30"],
    ["2026-03-10", 15, "2026-03-15"],
    ["2026-03-15", 15, "2026-04-15"],
    ["2026-12-31", 31, "2027-01-31"],
  ])("la siguiente después de %s (día %i) es %s, sin contar ese día", (f, dia, g) => {
    expect(siguienteFechaDePago(f, dia)).toBe(g);
  });

  test.each([
    ["2025-03-29", 29, "2025-02-28"],
    ["2028-03-31", 31, "2028-02-29"],
    ["2027-01-15", 15, "2026-12-15"],
    ["2026-03-16", 15, "2026-03-15"],
  ])("la anterior a %s (día %i) es %s", (f, dia, g) => {
    expect(anteriorFechaDePago(f, dia)).toBe(g);
  });

  test("el id del pago lleva el potrero y la fecha sin guiones", () => {
    expect(idPago("abc", "2026-02-28")).toBe("alq_abc_20260228");
  });
});

describe("tabla de casos: períodos de febrero con día de pago 29, 30 y 31", () => {
  // [año, día de pago, vence en febrero, días del período de febrero, vence en marzo, días de marzo]
  // 2025: 29 → del 29 ene al 28 feb = 2 + 28 = 30; del 28 feb al 29 mar = 29.
  // 2028 (bisiesto): 29 → del 29 ene al 29 feb = 2 + 29 = 31; al 29 mar = 29.
  // 30: 2025 del 30 ene al 28 feb = 1 + 28 = 29, al 30 mar = 30; 2028 del 30 ene al 29 feb = 30, al 30 mar = 30.
  // 31: 2025 del 31 ene al 28 feb = 28, al 31 mar = 31; 2028 del 31 ene al 29 feb = 29, al 31 mar = 31.
  test.each([
    [2025, 29, "2025-02-28", 30, "2025-03-29", 29],
    [2028, 29, "2028-02-29", 31, "2028-03-29", 29],
    [2025, 30, "2025-02-28", 29, "2025-03-30", 30],
    [2028, 30, "2028-02-29", 30, "2028-03-30", 30],
    [2025, 31, "2025-02-28", 28, "2025-03-31", 31],
    [2028, 31, "2028-02-29", 29, "2028-03-31", 31],
  ])("%i, día %i: vence %s (%i días) y %s (%i días)", (y, dia, feb, dFeb, mar, dMar) => {
    const p = alq({ diaPago: dia, desde: y + "-01-01" });
    const [ene, f, m] = primeros(p, 3);
    // El primero empieza el 1 de enero (desde), no en la fecha de pago de diciembre.
    expect(ene.vence).toBe(y + "-01-" + dia);
    expect(ene.desde).toBe(y + "-01-01");
    expect([f.vence, f.diasPeriodo, f.desde, f.hasta]).toEqual([feb, dFeb, ene.vence, feb]);
    expect([m.vence, m.diasPeriodo, m.desde, m.hasta]).toEqual([mar, dMar, feb, mar]);
    expect(m.tramos).toEqual([[feb, mar]]);
    expect(m.conteo).toBe(mar);
  });

  test("prorrateo en febrero de 2025 con día 29: el período es de 30 días, no de 28", () => {
    // Todo el período (30 días) → 30 000. Entra el 14 feb: 14 días → 30 000 × 14 / 30 = 14 000.
    const p = alq({ diaPago: 29 });
    const x = entra("a", "2024-12-01"),
      y = entra("b", "2025-02-14");
    const r = cobro(p, "2025-02-28", [x.a, y.a], [x.e, y.e]);
    expect(r.detalle).toEqual([
      { animalId: "a", dias: 30, monto: 30000 },
      { animalId: "b", dias: 14, monto: 14000 },
    ]);
  });
});

// Estancias.

describe("estancias [entrada, salida)", () => {
  const c = (animals: Animal[], events: Evento[], movs: Movimiento[] = []) =>
    contexto(animals, events, movs);

  test("el día del cambio cuenta para el potrero nuevo y no para el de antes", () => {
    const a = animal("a", { potreroId: "Q" });
    const evs = [cambio("a", "2025-01-05", "P"), cambio("a", "2025-01-20", "Q")];
    expect(estancias(a, "P", "2025-01-01", c([a], evs)).tramos).toEqual([
      ["2025-01-05", "2025-01-20"],
    ]);
    expect(estancias(a, "Q", "2025-01-01", c([a], evs)).tramos).toEqual([["2025-01-20", null]]);
  });

  test("A→B→C el mismo día: B suma 0 días (y no queda tramo vacío)", () => {
    const a = animal("a", { potreroId: "C" });
    const evs = [
      cambio("a", "2025-01-01", "A"),
      cambio("a", "2025-02-10", "B"),
      cambio("a", "2025-02-10", "C"),
    ];
    const ctx = c([a], evs);
    expect(estancias(a, "A", "2025-01-01", ctx).tramos).toEqual([["2025-01-01", "2025-02-10"]]);
    expect(estancias(a, "B", "2025-01-01", ctx).tramos).toEqual([]);
    expect(estancias(a, "C", "2025-01-01", ctx).tramos).toEqual([["2025-02-10", null]]);
  });

  test("los cambios del mismo día se ordenan por hora de creación, no por el orden en la lista", () => {
    const a = animal("a", { potreroId: "C" });
    const b = cambio("a", "2025-02-10", "B"),
      cc = cambio("a", "2025-02-10", "C");
    const ctx = c([a], [cc, b]);
    expect(estancias(a, "C", "2025-01-01", ctx).tramos).toEqual([["2025-02-10", null]]);
  });

  test("reentrada: dos estancias en el mismo potrero", () => {
    const a = animal("a", { potreroId: "P" });
    const evs = [
      cambio("a", "2025-01-05", "P"),
      cambio("a", "2025-01-10", "Q"),
      cambio("a", "2025-01-20", "P"),
    ];
    expect(estancias(a, "P", "2025-01-01", c([a], evs)).tramos).toEqual([
      ["2025-01-05", "2025-01-10"],
      ["2025-01-20", null],
    ]);
  });

  test("«Sin potrero» (potreroId vacío) cierra la estancia", () => {
    const a = animal("a");
    const evs = [cambio("a", "2025-01-05", "P"), cambio("a", "2025-01-12", "")];
    const e = estancias(a, "P", "2025-01-01", c([a], evs));
    expect(e.tramos).toEqual([["2025-01-05", "2025-01-12"]]);
    expect(e.sinEntrada).toBeNull();
  });

  test("vendido o muerto: la fecha de salida no cuenta", () => {
    const a = animal("a", { potreroId: "P", estado: "vendido", estadoFecha: "2025-01-15" });
    expect(estancias(a, "P", "2025-01-01", c([a], [cambio("a", "2025-01-05", "P")]))).toEqual({
      tramos: [["2025-01-05", "2025-01-15"]],
      sinEntrada: null,
      sinSalida: false,
    });
    // Salió del potrero antes de morir: la muerte no alarga nada.
    const m = animal("m", { potreroId: "Q", estado: "muerto", estadoFecha: "2025-03-01" });
    const evs = [cambio("m", "2025-01-05", "P"), cambio("m", "2025-01-10", "Q")];
    expect(estancias(m, "P", "2025-01-01", c([m], evs)).tramos).toEqual([
      ["2025-01-05", "2025-01-10"],
    ]);
  });

  test("vendido o muerto sin fecha: sale el día de su último registro, marcado", () => {
    const a = animal("a", { potreroId: "P", estado: "muerto" });
    const evs = [cambio("a", "2025-01-05", "P"), nota("a", "2025-02-03")];
    expect(estancias(a, "P", "2025-01-01", c([a], evs))).toEqual({
      tramos: [["2025-01-05", "2025-02-03"]],
      sinEntrada: null,
      sinSalida: true,
    });
  });

  test("vendido sin fecha y sin registros: el día en que se anotó en la app", () => {
    const a = animal("a", { potreroId: "P", estado: "vendido", creado: ms("2025-01-20") });
    const e = estancias(a, "P", "2025-01-01", c([a], []));
    // Entra y sale el mismo día: ningún día.
    expect(e.tramos).toEqual([]);
    expect(e.sinSalida).toBe(false);
  });

  // Sin fecha de entrada: el día más tardío entre «desde», el día en que se anotó, el nacimiento (si
  // nació en la finca), la fecha de compra y el último cambio de potrero.
  test.each([
    ["solo «desde»", {}, [], "2025-01-01"],
    ["se anotó después de «desde»", { creado: ms("2025-01-09") }, [], "2025-01-09"],
    ["nació en la finca después", { origen: "nacido", nacimiento: "2025-01-12" }, [], "2025-01-12"],
    [
      "el nacimiento no cuenta si no dice que nació en la finca",
      { nacimiento: "2025-01-12" },
      [],
      "2025-01-01",
    ],
    [
      "comprado después (fecha del gasto de compra)",
      { origen: "comprado" },
      [gastoDeCompra("a", 500000, "2025-01-25", 1)],
      "2025-01-25",
    ],
  ] as const)("sin cambio al potrero, %s → desde %s", (_, x, movs, desde) => {
    const a = animal("a", { potreroId: "P", ...(x as Partial<Animal>) });
    const e = estancias(a, "P", "2025-01-01", c([a], [], [...movs]));
    expect(e.sinEntrada).toBe(desde);
    expect(e.tramos).toEqual([[desde, null]]);
  });

  test("sin cambio a este potrero pero con cambios a otros: cuenta desde el último cambio", () => {
    const a = animal("a", { potreroId: "P" });
    const e = estancias(a, "P", "2025-01-01", c([a], [cambio("a", "2025-02-02", "Q")]));
    expect(e.sinEntrada).toBe("2025-02-02");
  });

  test("un animal de otro potrero sin cambios no está", () => {
    const a = animal("a", { potreroId: "Q" });
    expect(estancias(a, "P", "2025-01-01", c([a], []))).toEqual({
      tramos: [],
      sinEntrada: null,
      sinSalida: false,
    });
  });
});

// Presentes y prorrateo.

describe("modo presentes: cabezas el día del pago × tarifa", () => {
  const p = alq({ modo: "presentes", tarifa: 12000, diaPago: 29 });

  test("cuenta si entrada ≤ día del pago < salida", () => {
    // Vence el 28 feb 2025 (día 29). Cuentan: «todo» y «entra-ese-dia». No: vendido antes o el mismo
    // día del pago, y el que entra después. 2 × 12 000 = 24 000.
    const todo = entra("todo", "2024-12-01"),
      ese = entra("entra-ese-dia", "2025-02-28"),
      antes = entra("vendido-antes", "2024-12-01", {
        estado: "vendido",
        estadoFecha: "2025-02-10",
      }),
      mismo = entra("vendido-ese-dia", "2024-12-01", {
        estado: "vendido",
        estadoFecha: "2025-02-28",
      }),
      despues = entra("entra-despues", "2025-03-01");
    const r = cobro(
      p,
      "2025-02-28",
      [todo.a, ese.a, antes.a, mismo.a, despues.a],
      [todo.e, ese.e, antes.e, mismo.e, despues.e],
    );
    expect(r.detalle.map((x) => x.animalId)).toEqual(["todo", "entra-ese-dia"]);
    expect([r.cabezas, r.monto, r.estimado]).toEqual([2, 24000, false]);
    // Los días quedan como dato (todo el período: 30; el que entró el día del pago: 0).
    expect(r.detalle.map((x) => x.dias)).toEqual([30, 0]);
  });

  test("antes del día del pago se cuentan las de hoy: estimado", () => {
    const x = entra("a", "2024-12-01"),
      y = entra("b", "2025-02-20");
    const r = cobro(p, "2025-02-28", [x.a, y.a], [x.e, y.e], "2025-02-15");
    expect([r.cabezas, r.monto, r.estimado]).toEqual([1, 12000, true]);
  });

  test("sin animales: 0 cabezas, ₡0", () => {
    expect(cobro(p, "2025-02-28", [], [])).toMatchObject({ cabezas: 0, monto: 0, detalle: [] });
  });
});

describe("modo prorrateo: cada animal round(tarifa × días / días del período)", () => {
  test("redondeo por animal y total = suma de lo redondeado", () => {
    // Enero 2025 con día 31: del 31 dic al 31 ene = 31 días, tarifa 10 000.
    // a y b: entran el 21 ene → 10 días → 10 000 × 10 / 31 = 3225,8 → 3226 cada uno.
    // c: entra el 26 ene → 5 días → 1612,9 → 1613.
    // d: entra el 29 ene → 2 días → 645,2 → 645.
    // e: entra el 30 ene → 1 día → 322,6 → 323.
    // Total: 3226 + 3226 + 1613 + 645 + 323 = 9033. Redondear al final daría
    // round(10 000 × 28 / 31) = 9032: el total es la suma de lo ya redondeado.
    const p = alq({ tarifa: 10000, desde: "2024-12-31" });
    const l = [
      entra("a", "2025-01-21"),
      entra("b", "2025-01-21"),
      entra("c", "2025-01-26"),
      entra("d", "2025-01-29"),
      entra("e", "2025-01-30"),
    ];
    const r = cobro(
      p,
      "2025-01-31",
      l.map((x) => x.a),
      l.map((x) => x.e),
    );
    expect(r.detalle.map((x) => [x.dias, x.monto])).toEqual([
      [10, 3226],
      [10, 3226],
      [5, 1613],
      [2, 645],
      [1, 323],
    ]);
    expect([r.cabezas, r.animalDias, r.monto]).toEqual([5, 28, 9033]);
    expect(Math.round((10000 * 28) / 31)).toBe(9032);
  });

  test("vendido a mitad: cuenta hasta el día antes de la venta", () => {
    // Febrero 2025, día 28 de pago con día 31: del 31 ene al 28 feb = 28 días, tarifa 28 000.
    // Vendido el 10 feb: del 31 ene al 9 feb = 10 días → 10 000. Vendido el 28 feb (día del pago):
    // 28 días → 28 000 (en presentes no contaría).
    const p = alq({ tarifa: 28000 });
    const x = entra("a", "2024-12-01", { estado: "vendido", estadoFecha: "2025-02-10" }),
      y = entra("b", "2024-12-01", { estado: "vendido", estadoFecha: "2025-02-28" });
    const r = cobro(p, "2025-02-28", [x.a, y.a], [x.e, y.e]);
    expect(r.detalle).toEqual([
      { animalId: "a", dias: 10, monto: 10000 },
      { animalId: "b", dias: 28, monto: 28000 },
    ]);
  });

  test("A→B→C el mismo día: B no paga nada", () => {
    const p = alq({ id: "B" });
    const a = animal("a", { potreroId: "C" });
    const evs = [
      cambio("a", "2025-01-01", "A"),
      cambio("a", "2025-01-10", "B"),
      cambio("a", "2025-01-10", "C"),
    ];
    expect(cobro(p, "2025-01-31", [a], evs).detalle).toEqual([]);
  });

  test("reentrada: suma los días de las dos estancias", () => {
    // Desde el 1 ene 2025, día 31: período del 1 al 31 ene (31 días del período completo).
    // Del 5 al 9 (5 días) y del 20 al 30 (11 días) = 16 → 31 000 × 16 / 31 = 16 000.
    const p = alq({ tarifa: 31000 });
    const a = animal("a", { potreroId: "P" });
    const evs = [
      cambio("a", "2025-01-05", "P"),
      cambio("a", "2025-01-10", "Q"),
      cambio("a", "2025-01-20", "P"),
    ];
    expect(cobro(p, "2025-01-31", [a], evs).detalle).toEqual([
      { animalId: "a", dias: 16, monto: 16000 },
    ]);
  });

  test("tope: nunca más de una tarifa por animal y período", () => {
    const r = calcular(
      {
        potreroId: "P",
        tarifa: 30000,
        modo: "prorrateo",
        desdeAlquiler: "2025-01-01",
        tramos: [["2025-01-01", "2025-02-15"]],
        diasPeriodo: 30,
        conteo: "2025-02-15",
      },
      contexto([animal("a", { potreroId: "P" })], [cambio("a", "2024-12-01", "P")], []),
      "2030-01-01",
    );
    expect(r.detalle).toEqual([{ animalId: "a", dias: 30, monto: 30000 }]);
  });

  test("sin fecha de entrada: se cuenta desde el día más tardío y queda marcado", () => {
    // Comprado el 21 ene 2025 (gasto de compra), sin cambio de potrero: 10 días de 31 → 30 000 × 10 / 31 = 9677,4 → 9677.
    const p = alq({ desde: "2024-12-31" });
    const a = animal("a", { potreroId: "P", origen: "comprado" });
    const r = cobro(p, "2025-01-31", [a], [], "2030-01-01", [
      gastoDeCompra("a", 1, "2025-01-21", 1),
    ]);
    expect(r.detalle).toEqual([{ animalId: "a", dias: 10, monto: 9677 }]);
    expect(r.sinEntrada).toEqual([{ animalId: "a", desde: "2025-01-21" }]);
  });

  test("vendido sin fecha: sale el día de su último registro y queda marcado", () => {
    // Último registro el 11 ene: del 31 dic al 10 ene = 11 días → 31 000 × 11 / 31 = 11 000.
    const p = alq({ desde: "2024-12-31", tarifa: 31000 });
    const x = entra("a", "2024-12-01", { estado: "vendido" });
    const r = cobro(p, "2025-01-31", [x.a], [x.e, nota("a", "2025-01-11")]);
    expect(r.detalle).toEqual([{ animalId: "a", dias: 11, monto: 11000 }]);
    expect(r.sinSalida).toEqual(["a"]);
  });
});

// Primer y último período.

describe("primer y último período", () => {
  test("el primero empieza en «desde» y el período completo sigue siendo el del mes", () => {
    // Desde el 15 ene 2025, día 31: del 15 al 31 ene (16 días de 31) → 31 000 × 16 / 31 = 16 000.
    const p = alq({ desde: "2025-01-15", tarifa: 31000 });
    const [per] = primeros(p, 1);
    expect([per.vence, per.desde, per.hasta, per.diasPeriodo]).toEqual([
      "2025-01-31",
      "2025-01-15",
      "2025-01-31",
      31,
    ]);
    const x = entra("a", "2025-01-15");
    expect(cobro(p, "2025-01-31", [x.a], [x.e]).monto).toBe(16000);
  });

  test("«desde» el día de pago: el primero vence en el pago siguiente", () => {
    const [per] = primeros(alq({ desde: "2025-01-31" }), 1);
    expect([per.vence, per.desde, per.diasPeriodo]).toEqual(["2025-02-28", "2025-01-31", 28]);
  });

  test("«hasta» incluye ese día; el último vence en la fecha de pago normal siguiente", () => {
    // Hasta el 10 mar 2025: último período del 28 feb al 10 mar incluido (11 días de 31), vence el 31 mar.
    const p = alq({ hasta: "2025-03-10", tarifa: 31000 });
    const l = [...periodos(p, [])];
    expect(l.map((x) => x.vence)).toEqual(["2025-01-31", "2025-02-28", "2025-03-31"]);
    const u = l[2];
    expect([u.desde, u.hasta, u.conteo, u.diasPeriodo]).toEqual([
      "2025-02-28",
      "2025-03-11",
      "2025-03-10",
      31,
    ]);
    const x = entra("a", "2024-12-01");
    expect(cobro(p, "2025-03-31", [x.a], [x.e]).detalle).toEqual([
      { animalId: "a", dias: 11, monto: 11000 },
    ]);
  });

  test("presentes en el último período: las cabezas del día «hasta»", () => {
    const p = alq({ hasta: "2025-03-10", modo: "presentes", tarifa: 5000 });
    const x = entra("vendido-hasta", "2024-12-01", {
        estado: "vendido",
        estadoFecha: "2025-03-10",
      }),
      y = entra("vendido-despues", "2024-12-01", { estado: "vendido", estadoFecha: "2025-03-11" });
    const r = cobro(p, "2025-03-31", [x.a, y.a], [x.e, y.e]);
    expect(r.detalle.map((d) => d.animalId)).toEqual(["vendido-despues"]);
    expect(r.monto).toBe(5000);
  });

  test("«hasta» el mismo día de pago: queda un último período de 1 día", () => {
    const l = [...periodos(alq({ hasta: "2025-02-28" }), [])];
    expect(l.map((x) => [x.vence, x.desde, x.hasta])).toEqual([
      ["2025-01-31", "2025-01-01", "2025-01-31"],
      ["2025-02-28", "2025-01-31", "2025-02-28"],
      ["2025-03-31", "2025-02-28", "2025-03-01"],
    ]);
  });

  test("«hasta» antes del primer pago: un solo período", () => {
    const l = [...periodos(alq({ desde: "2025-01-15", hasta: "2025-01-20" }), [])];
    expect(l.map((x) => [x.vence, x.desde, x.hasta, x.conteo])).toEqual([
      ["2025-01-31", "2025-01-15", "2025-01-21", "2025-01-20"],
    ]);
  });
});

// Pagos, días ya pagados y «al día».

/** Paga el período que vence ese día con lo calculado. */
function pagar(
  p: PotreroAlquilado,
  vence: string,
  animals: Animal[],
  events: Evento[],
  pagos: PagoAlquiler[] = [],
) {
  const per = periodo(p, vence, pagos);
  const c = contexto(animals, events, []);
  const x: PorPagar = {
    potrero: p,
    periodo: per,
    cobro: calcular(
      {
        potreroId: p.id,
        tarifa: p.tarifa,
        modo: p.modo,
        desdeAlquiler: p.desde,
        tramos: per.tramos,
        diasPeriodo: per.diasPeriodo,
        conteo: per.conteo,
      },
      c,
      "2030-01-01",
    ),
  };
  return armarPago(x, x.cobro.monto, vence, 5);
}

describe("pagos", () => {
  const x = entra("a", "2024-12-01");

  test("un período pagado queda «pagado» con su pago, y el siguiente sigue pendiente", () => {
    const p = alq();
    const pg = pagar(p, "2025-01-31", [x.a], [x.e]);
    const [ene, feb] = primeros(p, 2, [pg]);
    expect([ene.estado, ene.pago]).toEqual(["pagado", pg]);
    expect(feb.estado).toBe("pendiente");
  });

  test("cambiar el día de pago: el primer período sin pagar empieza donde terminó el pagado", () => {
    // Pagado enero (del 1 al 31 ene) con día 31. Pasa a día 15: el 15 ene ya está pagado (no sale),
    // y el del 15 feb va del 31 ene al 15 feb (15 días de 31) → 31 000 × 15 / 31 = 15 000.
    const p31 = alq({ tarifa: 31000 });
    const pg = pagar(p31, "2025-01-31", [x.a], [x.e]);
    const p15 = alq({ tarifa: 31000, diaPago: 15 });
    const [per] = primeros(p15, 1, [pg]);
    expect([per.vence, per.tramos, per.diasPeriodo]).toEqual([
      "2025-02-15",
      [["2025-01-31", "2025-02-15"]],
      31,
    ]);
    const c = contexto([x.a], [x.e], []);
    const r = calcular(
      {
        potreroId: "P",
        tarifa: 31000,
        modo: "prorrateo",
        desdeAlquiler: p15.desde,
        tramos: per.tramos,
        diasPeriodo: per.diasPeriodo,
        conteo: per.conteo,
      },
      c,
      "2030-01-01",
    );
    expect(r.monto).toBe(15000);
    // Y el pago guarda solo lo que paga: del 31 ene al 15 feb.
    const pg2 = armarPago({ potrero: p15, periodo: per, cobro: r }, r.monto, "2025-02-15", 6);
    expect([pg2.periodoDesde, pg2.periodoHasta, pg2.diaPago]).toEqual([
      "2025-01-31",
      "2025-02-15",
      15,
    ]);
    expect(problemaDePago(pg2)).toBeNull();
  });

  test("cambiar a un día de pago más tarde: el período queda largo y en presentes paga una tarifa", () => {
    // Pagado enero con día 10 (del 10 dic... desde el 1 ene: del 1 al 10 ene). Pasa a día 31:
    // el del 31 ene va del 10 al 31 ene. Presentes cobra la tarifa completa (se puede editar al pagar).
    const p10 = alq({ diaPago: 10, modo: "presentes" });
    const pg = pagar(p10, "2025-01-10", [x.a], [x.e]);
    const p31 = alq({ modo: "presentes" });
    const [per] = primeros(p31, 1, [pg]);
    expect([per.vence, per.tramos]).toEqual(["2025-01-31", [["2025-01-10", "2025-01-31"]]]);
  });

  test("«Pagos al día hasta»: los que vencen hasta esa fecha no se cobran", () => {
    const p = alq({ alDiaHasta: "2025-02-28" });
    const l = primeros(p, 3);
    expect(l.map((y) => y.estado)).toEqual(["al-dia", "al-dia", "pendiente"]);
    expect(vencidosSinPagar(p, [], "2025-04-01")).toEqual(["2025-03-31"]);
    expect(vencidosSinPagar(alq(), [], "2025-04-01")).toEqual([
      "2025-01-31",
      "2025-02-28",
      "2025-03-31",
    ]);
  });

  test("vencidos y el próximo; solo se paga lo vencido y lo que vence en 7 días", () => {
    const p = alq();
    const c = contexto([x.a], [x.e], []);
    const r = porPagar(p, [], c, "2025-03-05");
    expect(r.vencidos.map((y) => y.periodo.vence)).toEqual(["2025-01-31", "2025-02-28"]);
    expect(r.proximo!.periodo.vence).toBe("2025-03-31");
    expect(sePuedePagar(r.proximo!.periodo, "2025-03-24")).toBe(true);
    expect(sePuedePagar(r.proximo!.periodo, "2025-03-23")).toBe(false);
    // El que vence hoy ya está vencido.
    expect(porPagar(p, [], c, "2025-01-31").vencidos.length).toBe(1);
    // Archivados no salen; los propios tampoco.
    const l = alquileresPorPagar(
      [
        p,
        alq({ id: "Z", archivado: true }),
        { id: "Q", creado: 1, nombre: "Q", tipo: "propio", archivado: false },
      ],
      [],
      c,
      "2025-03-05",
    );
    expect(l.length).toBe(1);
    expect(vencidosAlquiler(l)).toBe(2);
  });
});

describe("el pago congelado", () => {
  const x = entra("a", "2024-12-01");
  const p = alq({ tarifa: 31000 });

  test("armarPago guarda la foto del cálculo, lo calculado y lo pagado", () => {
    const per = periodo(p, "2025-01-31");
    const cobroX = calcular(
      {
        potreroId: "P",
        tarifa: 31000,
        modo: "prorrateo",
        desdeAlquiler: p.desde,
        tramos: per.tramos,
        diasPeriodo: per.diasPeriodo,
        conteo: per.conteo,
      },
      contexto([x.a], [x.e], []),
      "2030-01-01",
    );
    const pg = armarPago({ potrero: p, periodo: per, cobro: cobroX }, 30000, "2025-02-02", 7);
    expect(pg).toEqual({
      id: "alq_P_20250131",
      creado: 7,
      potreroId: "P",
      vence: "2025-01-31",
      periodoDesde: "2025-01-01",
      periodoHasta: "2025-01-31",
      diasPeriodo: 31,
      conteo: "",
      tarifa: 31000,
      modo: "prorrateo",
      diaPago: 31,
      cabezas: 1,
      animalDias: 30,
      estimado: false,
      calculado: 30000,
      monto: 30000,
      fechaPago: "2025-02-02",
      movimientoId: "alq_P_20250131",
      detalle: [{ animalId: "a", dias: 30, monto: 30000 }],
    });
    expect(problemaDePago(pg)).toBeNull();
    expect(gastoDeAlquiler(pg, "nota")).toEqual({
      id: "alq_P_20250131",
      creado: 7,
      tipo: "gasto",
      fecha: "2025-02-02",
      monto: 30000,
      categoriaId: "fija-alquiler",
      detalle: "nota",
      animalId: "",
      origen: "alquiler",
      refId: "alq_P_20250131",
    });
  });

  test("con el historial de hoy: avisa cuánto daría solo si cambió", () => {
    const pg = pagar(p, "2025-01-31", [x.a], [x.e]);
    expect(dariaHoy(pg, p.desde, contexto([x.a], [x.e], []), "2030-01-01")).toBeNull();
    // Se corrigió la entrada al 11 ene: 20 días → 20 000.
    const e2 = { ...x.e, fecha: "2025-01-11" };
    expect(dariaHoy(pg, p.desde, contexto([x.a], [e2], []), "2030-01-01")).toBe(20000);
  });

  test("los pagos del respaldo de ejemplo cuadran con lo que calcula el modelo", () => {
    // Los datos del ejemplo: a1 entra al norte el 1 nov 2026 y se vende el 10 dic; Pinta en La Loma.
    const potreros = potrerosConAlquiler([
      { id: NORTE, creado: 1, nombre: "Potrero norte", tipo: "propio", archivado: false },
    ]);
    const a1 = animal("a1", { potreroId: NORTE, estado: "vendido", estadoFecha: "2026-12-10" }),
      a3 = animal("a3", { estado: "muerto", estadoFecha: "2026-06-02" });
    const c = contexto([a1, a3], [cambio("a1", "2026-11-01", NORTE), ...EVENTOS_ALQUILER], []);
    for (const pg of PAGOS_EJEMPLO) {
      expect(problemaDePago(pg)).toBeNull();
      const pot = potreros.find((q) => q.id === pg.potreroId) as PotreroAlquilado;
      expect(dariaHoy(pg, pot.desde, c, "2027-01-01")).toBeNull();
      expect(periodo(pot, pg.vence).diasPeriodo).toBe(pg.diasPeriodo);
    }
  });

  const bueno = () => pagar(alq({ tarifa: 31000 }), "2025-01-31", [x.a], [x.e]);
  test.each([
    ["id", { id: "alq_P_20250130" }],
    ["movimientoId", { movimientoId: "otro" }],
    ["vence", { vence: "2025-01-30", id: "alq_P_20250130", movimientoId: "alq_P_20250130" }],
    ["diasPeriodo", { diasPeriodo: 30 }],
    ["periodo", { periodoDesde: "2024-12-30" }],
    ["periodo", { periodoHasta: "2025-02-01" }],
    ["conteo", { conteo: "2025-01-31" }],
    [
      "detalle repetido",
      {
        detalle: [
          { animalId: "a", dias: 1, monto: 1000 },
          { animalId: "a", dias: 1, monto: 1000 },
        ],
      },
    ],
    ["detalle.dias", { detalle: [{ animalId: "a", dias: 32, monto: 32000 }] }],
    ["detalle.monto", { detalle: [{ animalId: "a", dias: 30, monto: 29999 }] }],
    ["detalle.monto", { detalle: [{ animalId: "a", dias: 0, monto: 0 }] }],
    ["cabezas", { cabezas: 2 }],
    ["animalDias", { animalDias: 31 }],
    ["calculado", { calculado: 1 }],
  ] as const)("un pago que no cuadra se rechaza: %s", (motivo, cambiar) => {
    expect(problemaDePago({ ...bueno(), ...(cambiar as Partial<PagoAlquiler>) })).toBe(motivo);
  });

  test("presentes: el día del conteo va dentro del período y el detalle es la tarifa", () => {
    const pp = alq({ modo: "presentes", tarifa: 9000 });
    const pg = pagar(pp, "2025-01-31", [x.a], [x.e]);
    expect([pg.conteo, pg.calculado, pg.detalle]).toEqual([
      "2025-01-31",
      9000,
      [{ animalId: "a", dias: 30, monto: 9000 }],
    ]);
    expect(problemaDePago(pg)).toBeNull();
    expect(problemaDePago({ ...pg, conteo: "" })).toBe("conteo");
    expect(problemaDePago({ ...pg, detalle: [{ animalId: "a", dias: 30, monto: 8000 }] })).toBe(
      "detalle.monto",
    );
    // Lo pagado puede ser otra cosa que lo calculado.
    expect(problemaDePago({ ...pg, monto: 1 })).toBeNull();
  });
});

describe("restar días pagados", () => {
  test.each([
    [["2025-01-01", "2025-02-01"], [], [["2025-01-01", "2025-02-01"]]],
    [
      ["2025-01-01", "2025-02-01"],
      [["2025-01-10", "2025-01-20"]],
      [
        ["2025-01-01", "2025-01-10"],
        ["2025-01-20", "2025-02-01"],
      ],
    ],
    [["2025-01-01", "2025-02-01"], [["2024-12-01", "2025-03-01"]], []],
    [["2025-01-01", "2025-02-01"], [["2025-02-01", "2025-03-01"]], [["2025-01-01", "2025-02-01"]]],
  ] as [[string, string], [string, string][], [string, string][]][])(
    "%j menos %j",
    (base, quitar, queda) => {
      expect(restar(base, quitar)).toEqual(queda);
    },
  );
});

// Combinar y respaldo.

const pagoDe = (potreroId: string, vence: string, monto = 1000): PagoAlquiler => ({
  id: idPago(potreroId, vence),
  creado: 1,
  potreroId,
  vence,
  periodoDesde: anteriorFechaDePago(vence, 31),
  periodoHasta: vence,
  diasPeriodo: 31,
  conteo: "",
  tarifa: 1000,
  modo: "prorrateo",
  diaPago: 31,
  cabezas: 0,
  animalDias: 0,
  estimado: false,
  calculado: 0,
  monto,
  fechaPago: vence,
  movimientoId: idPago(potreroId, vence),
  detalle: [],
});

describe("combinar pagos al restaurar", () => {
  test("un pago de un potrero que se juntó por nombre pasa a ese potrero con id nuevo, y su gasto también", () => {
    const pg = pagoDe("viejo", "2025-01-31");
    const r = combinarPagos(
      { potreros: [alq({ id: "cel" })], pagos: [] },
      { potreros: [alq({ id: "viejo" })], pagosAlquiler: [pg], movimientos: [gastoDeAlquiler(pg)] },
      { potreros: [], cambio: new Map([["viejo", "cel"]]) },
    );
    expect(r.pagos.map((x) => [x.id, x.potreroId, x.movimientoId])).toEqual([
      ["alq_cel_20250131", "cel", "alq_cel_20250131"],
    ]);
    expect(r.movimientos.map((m) => [m.id, m.refId])).toEqual([
      ["alq_cel_20250131", "alq_cel_20250131"],
    ]);
    expect(r.saltados).toBe(0);
  });

  test("si ese período ya está pagado en el celular, gana el del celular y se cuenta el saltado", () => {
    const pg = pagoDe("viejo", "2025-01-31", 5);
    const r = combinarPagos(
      { potreros: [alq({ id: "cel" })], pagos: [pagoDe("cel", "2025-01-31")] },
      { potreros: [alq({ id: "viejo" })], pagosAlquiler: [pg], movimientos: [gastoDeAlquiler(pg)] },
      { potreros: [], cambio: new Map([["viejo", "cel"]]) },
    );
    expect([r.pagos, r.movimientos, r.saltados]).toEqual([[], [], 1]);
  });

  test("mismo id: el del archivo va (reemplaza al del celular, como el resto de las tablas)", () => {
    const pg = pagoDe("P", "2025-01-31", 7);
    const r = combinarPagos(
      { potreros: [alq()], pagos: [pagoDe("P", "2025-01-31")] },
      { potreros: [alq()], pagosAlquiler: [pg], movimientos: [gastoDeAlquiler(pg)] },
      { potreros: [alq()], cambio: new Map() },
    );
    expect(r.pagos).toEqual([pg]);
    expect(r.saltados).toBe(0);
  });

  test("un potrero con pagos que quedaría propio queda alquilado con los datos de la otra versión", () => {
    const propio: Potrero = {
      id: "P",
      creado: 1,
      nombre: "Alquilado",
      tipo: "propio",
      archivado: false,
    };
    const r = combinarPagos(
      { potreros: [alq({ tarifa: 4444 })], pagos: [pagoDe("P", "2025-01-31")] },
      { potreros: [propio], pagosAlquiler: [], movimientos: [] },
      { potreros: [propio], cambio: new Map() },
    );
    expect(r.potreros).toEqual([alq({ tarifa: 4444 })]);
  });
});

describe("alquileres para el respaldo", () => {
  const rec = (m: Movimiento, categoriaId: string, detalle: string) =>
    recuperado(m, categoriaId, detalle);

  test("lo del ejemplo va tal cual", () => {
    const potreros = potrerosConAlquiler([
      { id: NORTE, creado: 1, nombre: "Potrero norte", tipo: "propio", archivado: false },
    ]);
    const r = alquilerParaRespaldo(potreros, PAGOS_EJEMPLO, GASTOS_ALQUILER, rec);
    expect(r).toEqual({ potreros, pagos: PAGOS_EJEMPLO, movimientos: GASTOS_ALQUILER });
  });

  test("un pago sin su gasto: se rehace el gasto", () => {
    const r = alquilerParaRespaldo([POTRERO_LOMA], [PAGOS_EJEMPLO[0]], [], rec);
    expect(r.movimientos).toEqual([gastoDeAlquiler(PAGOS_EJEMPLO[0])]);
  });

  test("un gasto de alquiler sin su pago pasa a gasto a mano «(recuperado)»", () => {
    const g = GASTOS_ALQUILER[0];
    const r = alquilerParaRespaldo([POTRERO_LOMA], [], [g], rec);
    expect(r.movimientos).toEqual([
      {
        ...g,
        id: "rec-" + g.id,
        origen: "manual",
        refId: "",
        categoriaId: "fija-alquiler",
        detalle: "Alquiler de potrero (recuperado)",
      },
    ]);
    expect(r.pagos).toEqual([]);
  });

  test("un pago de un potrero que ya no existe va con un «Potrero recuperado» archivado", () => {
    const pg = PAGOS_EJEMPLO.find((x) => x.potreroId === LOMA)!;
    const r = alquilerParaRespaldo([], [pg], [gastoDeAlquiler(pg)], rec);
    expect(r.potreros).toEqual([
      {
        id: LOMA,
        creado: pg.creado,
        nombre: "Potrero recuperado",
        archivado: true,
        tipo: "alquilado",
        tarifa: 12000,
        diaPago: 29,
        modo: "presentes",
        desde: "2026-01-29",
        hasta: "",
        alDiaHasta: "",
      },
    ]);
  });

  test("un pago de un potrero propio deja ese potrero alquilado", () => {
    const pg = PAGOS_EJEMPLO.find((x) => x.potreroId === LOMA)!;
    const propio: Potrero = {
      id: LOMA,
      creado: 3,
      nombre: "La Loma",
      tipo: "propio",
      archivado: false,
    };
    const r = alquilerParaRespaldo([propio], [pg], [], rec);
    expect(r.potreros[0]).toMatchObject({
      id: LOMA,
      nombre: "La Loma",
      tipo: "alquilado",
      tarifa: 12000,
    });
  });

  test("un pago que no cuadra no va, y su gasto pasa a gasto a mano", () => {
    const malo = { ...PAGOS_EJEMPLO[0], calculado: 1 };
    const r = alquilerParaRespaldo([POTRERO_LOMA], [malo], [gastoDeAlquiler(malo)], rec);
    expect(r.pagos).toEqual([]);
    expect(r.movimientos.map((m) => m.origen)).toEqual(["manual"]);
  });
});

describe("prorrateo: un monto que cae justo en ,5", () => {
  test("sube al colón siguiente (como Math.round con montos positivos)", () => {
    // Abril 2025 con día 31: del 31 mar al 30 abr = 30 días. Entra el 15 abr: del 15 al 29 = 15 días.
    // 10 001 × 15 / 30 = 5000,5 → ₡5001. Un ,5 exacto se representa sin error en coma flotante.
    const x = entra("a", "2025-04-15");
    const r = cobro(alq({ tarifa: 10001, desde: "2025-03-31" }), "2025-04-30", [x.a], [x.e]);
    expect(r.detalle.map((d) => [d.dias, d.monto])).toEqual([[15, 5001]]);
    expect(r.monto).toBe(5001);
  });
});
