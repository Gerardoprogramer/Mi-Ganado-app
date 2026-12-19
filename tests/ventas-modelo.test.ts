// Reglas puras de compras y ventas (model/ventas.ts): leer pesos con coma o punto, el monto de cada
// animal redondeado al colón, el peso sugerido, «Aplicar a todos» sin pisar lo escrito a mano, armar
// la venta, la ganancia o pérdida (sin inventar ₡0), un animal en dos ventas, «gana la venta» y las
// cuentas siempre restaurables en el respaldo.
import { expect, test } from "vitest";
import {
  animalEnDosVentas,
  aplicarATodos,
  armarVenta,
  borradorConDatos,
  borradorVenta,
  CAT_COMPRA,
  CAT_VENTA,
  conVentas,
  cuentasParaRespaldo,
  elegir,
  ERROR_DECIMALES_PESO,
  ERROR_MILES_PESO,
  escribirPrecio,
  formatoPeso,
  gananciaDe,
  gastoDeCompra,
  idCompra,
  idIngresoVenta,
  ingresoDeVenta,
  leerLinea,
  leerPeso,
  montoLinea,
  pesoParaCampo,
  pesoParaLector,
  ultimoPeso,
  ventaDe,
  compraDe,
} from "../src/model/ventas";
import type { Animal, Evento, Movimiento, Venta } from "../src/model/types";
import { ERROR_CENTIMOS } from "../src/model/cuentas";
import { VENTAS_EJEMPLO, COMPRAS_EJEMPLO, INGRESOS_VENTA } from "./ventas-ejemplo";
import { MOVIMIENTOS_EJEMPLO } from "./cuentas-ejemplo";

test("peso con coma o punto y un decimal: se guarda en décimas", () => {
  expect(leerPeso("452")).toEqual({ decimas: 4520 });
  expect(leerPeso("452,5")).toEqual({ decimas: 4525 });
  expect(leerPeso("452.5")).toEqual({ decimas: 4525 });
  expect(leerPeso(" 452,5 kg ")).toEqual({ decimas: 4525 });
  expect(leerPeso("452,5KG")).toEqual({ decimas: 4525 });
  expect(leerPeso("0,1")).toEqual({ decimas: 1 });
  expect(leerPeso("3000")).toEqual({ decimas: 30000 });
  expect(leerPeso("1200")).toEqual({ decimas: 12000 });
});

test("peso: con 3 cifras después del separador no se adivina; con 2 decimales tampoco", () => {
  expect(leerPeso("1.200").error).toBe(ERROR_MILES_PESO);
  expect(leerPeso("1,200").error).toBe(ERROR_MILES_PESO);
  expect(leerPeso("452,55").error).toBe(ERROR_DECIMALES_PESO);
  expect(leerPeso("452.5555").error).toBe(ERROR_DECIMALES_PESO);
});

test("peso: vacío, cero, negativo, letras y más de 3000 kg son error", () => {
  expect(leerPeso("").error).toBe("Escribe el peso.");
  expect(leerPeso("   ").error).toBe("Escribe el peso.");
  expect(leerPeso("0").error).toMatch(/mayor que cero/);
  expect(leerPeso("0,0").error).toMatch(/mayor que cero/);
  expect(leerPeso("-5").error).toMatch(/mayor que cero/);
  expect(leerPeso("abc").error).toBe("Escribe solo números.");
  expect(leerPeso(",5").error).toBe("Escribe solo números.");
  expect(leerPeso("4 5 2").decimas).toBe(4520); // espacios fuera
  expect(leerPeso("3000,1").error).toMatch(/3000 kg/);
});

test("peso para mostrar, para el campo y para el lector", () => {
  expect(formatoPeso(4525)).toBe("452,5 kg");
  expect(formatoPeso(4520)).toBe("452 kg");
  expect(pesoParaCampo(4525)).toBe("452,5");
  expect(pesoParaCampo(12000)).toBe("1200");
  expect(leerPeso(pesoParaCampo(12345)).decimas).toBe(12345); // ida y vuelta, sin punto de miles
  expect(pesoParaLector(4525)).toBe("452,5 kilos");
  expect(pesoParaLector(10)).toBe("1 kilo");
});

test("monto de un animal: peso por precio, redondeado al colón (0,5 sube)", () => {
  expect(montoLinea(4525, 1215)).toBe(549788); // 549 787,5
  expect(montoLinea(4524, 1215)).toBe(549666); // 549 666,6
  expect(montoLinea(4521, 1215)).toBe(549302); // 549 301,5 → sube
  expect(montoLinea(4520, 1000)).toBe(452000);
  expect(montoLinea(1, 1)).toBe(0); // 0,1 kg a ₡1: la revisión lo rechaza (monto 0)
  expect(montoLinea(30000, 100_000_000_000)).toBe(300_000_000_000_000); // sin perder precisión
  expect(Number.isSafeInteger(montoLinea(30000, 100_000_000_000))).toBe(true);
});

const ev = (o: Partial<Evento>): Evento => ({
  id: "e",
  animalId: "a1",
  tipo: "Peso",
  fecha: "2026-01-01",
  detalle: "",
  peso: "",
  potreroId: "",
  creado: 1,
  ...o,
});
test("peso sugerido: el último «Peso» que se puede leer; de otro animal o ilegible no cuenta", () => {
  const events = [
    ev({ id: "1", fecha: "2026-01-01", peso: "400" }),
    ev({ id: "2", fecha: "2026-03-01", peso: "452.5", creado: 1 }),
    ev({ id: "3", fecha: "2026-03-01", peso: "mucho", creado: 2 }), // más nuevo pero ilegible
    ev({ id: "4", fecha: "2026-05-01", peso: "999", animalId: "a2" }),
    ev({ id: "5", fecha: "2026-06-01", tipo: "Vacuna", peso: "" }),
  ];
  expect(ultimoPeso("a1", events)).toEqual({ decimas: 4525, fecha: "2026-03-01" });
  expect(ultimoPeso("a3", events)).toBeNull();
});

test("«Aplicar a todos» pone el precio general solo en los que no se escribieron a mano", () => {
  const b = borradorVenta("2026-03-10", ["a", "b", "c"]);
  escribirPrecio(b.lineas.b, "1300"); // a mano
  b.general = "1200";
  aplicarATodos(b);
  expect([b.lineas.a.precio, b.lineas.b.precio, b.lineas.c.precio]).toEqual([
    "1200",
    "1300",
    "1200",
  ]);
  // Aplicado no cuenta como «a mano»: cambiar el general y volver a aplicar sí los cambia.
  b.general = "1250";
  aplicarATodos(b);
  expect([b.lineas.a.precio, b.lineas.b.precio, b.lineas.c.precio]).toEqual([
    "1250",
    "1300",
    "1250",
  ]);
  // Borrar el precio de b lo devuelve al general la próxima vez.
  escribirPrecio(b.lineas.b, "");
  expect(b.lineas.b.tocado).toBe(false);
  aplicarATodos(b);
  expect(b.lineas.b.precio).toBe("1250");
});

test("elegir y quitar animales; el que se agrega después del precio general ya lo trae", () => {
  const b = borradorVenta("2026-03-10");
  expect(b.paso).toBe(1);
  expect(borradorConDatos(b)).toBe(false);
  elegir(b, "a", true);
  elegir(b, "a", true);
  expect(b.ids).toEqual(["a"]);
  expect(borradorConDatos(b)).toBe(true);
  b.general = "1100";
  elegir(b, "b", true);
  expect(b.lineas.b.precio).toBe("1100");
  elegir(b, "a", false);
  expect(b.ids).toEqual(["b"]);
  expect(borradorConDatos(null)).toBe(false);
  // Desde la ficha: entra al paso 2 con ese animal.
  expect(borradorVenta("2026-03-10", ["x"]).paso).toBe(2);
});

test("leer una línea: peso y precio, o el error de cada uno (sin céntimos)", () => {
  expect(leerLinea({ peso: "452,5", precio: "1215", tocado: true }).monto).toBe(549788);
  const mal = leerLinea({ peso: "1.200", precio: "1215,50", tocado: true });
  expect(mal.monto).toBeNull();
  expect(mal.peso.error).toBe(ERROR_MILES_PESO);
  expect(mal.precio.error).toBe(ERROR_CENTIMOS);
  expect(leerLinea(undefined).monto).toBeNull();
});

const animal = (id: string, o: Partial<Animal> = {}): Animal => ({
  id,
  creado: 1,
  portadaId: null,
  arete: "A" + id,
  nombre: "N" + id,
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

test("armar la venta: cada animal con su monto, el total es la suma, arete y nombre copiados", () => {
  const b = borradorVenta("2026-03-10", ["a1", "a2"]);
  b.lineas.a1 = { peso: "452,5", precio: "1215", tocado: true };
  b.lineas.a2 = { peso: "380.1", precio: "1300", tocado: true };
  b.comprador = "  Don Juan  ";
  const v = armarVenta(b, [animal("a1"), animal("a2")], "v9", 5);
  expect(v).toEqual({
    id: "v9",
    creado: 5,
    fecha: "2026-03-10",
    comprador: "Don Juan",
    notas: "",
    total: 549788 + 494130,
    movimientoId: "venta_v9",
    lineas: [
      {
        animalId: "a1",
        arete: "Aa1",
        nombre: "Na1",
        pesoDecimas: 4525,
        precioKilo: 1215,
        monto: 549788,
      },
      {
        animalId: "a2",
        arete: "Aa2",
        nombre: "Na2",
        pesoDecimas: 3801,
        precioKilo: 1300,
        monto: 494130,
      },
    ],
  });
  b.lineas.a2.peso = "";
  expect(() => armarVenta(b, [animal("a1"), animal("a2")], "v9", 5)).toThrow(/sin revisar/);
});

test("ingreso de una venta y gasto de compra: ids fijos, categorías fijas, ligados", () => {
  const v = VENTAS_EJEMPLO[0];
  expect(ingresoDeVenta(v)).toEqual({
    id: "venta_venta1",
    creado: v.creado,
    tipo: "ingreso",
    fecha: v.fecha,
    monto: v.total,
    categoriaId: CAT_VENTA,
    detalle: "",
    animalId: "",
    origen: "venta",
    refId: "venta1",
  });
  expect(gastoDeCompra("a1", 350000, "2025-06-01", 7)).toEqual({
    id: "compra_a1",
    creado: 7,
    tipo: "gasto",
    fecha: "2025-06-01",
    monto: 350000,
    categoriaId: CAT_COMPRA,
    detalle: "",
    animalId: "a1",
    origen: "compra",
    refId: "",
  });
  expect(idCompra("x")).toBe("compra_x");
  expect(idIngresoVenta("y")).toBe("venta_y");
});

test("ganancia o pérdida: venta menos compra; sin compra, «Sin precio de compra» (nunca ₡0)", () => {
  const c = COMPRAS_EJEMPLO[0];
  expect(gananciaDe(549788, c)).toMatchObject({
    sinCompra: false,
    valor: 199788,
    palabra: "Ganancia",
  });
  expect(gananciaDe(300000, c)).toMatchObject({ valor: -50000, palabra: "Pérdida" });
  expect(gananciaDe(350000, c)).toMatchObject({ valor: 0, palabra: "Sin ganancia ni pérdida" });
  expect(gananciaDe(494130, undefined)).toEqual({ sinCompra: true });
  expect(compraDe("a1", COMPRAS_EJEMPLO)).toBe(c);
  expect(compraDe("a4", COMPRAS_EJEMPLO)).toBeUndefined();
  expect(ventaDe("a4", VENTAS_EJEMPLO)?.id).toBe("venta1");
  expect(ventaDe("a2", VENTAS_EJEMPLO)).toBeUndefined();
});

const venta = (id: string, animales: string[], fecha = "2026-03-10"): Venta => ({
  id,
  creado: 1,
  fecha,
  comprador: "C" + id,
  notas: "",
  total: animales.length * 1000,
  movimientoId: "venta_" + id,
  lineas: animales.map((a) => ({
    animalId: a,
    arete: a,
    nombre: "",
    pesoDecimas: 10,
    precioKilo: 1000,
    monto: 1000,
  })),
});
test("un animal en dos ventas distintas se detecta; la misma venta repetida por id, no", () => {
  expect(animalEnDosVentas([venta("v1", ["a", "b"]), venta("v2", ["c"])])).toBeNull();
  const dos = animalEnDosVentas([venta("v1", ["a", "b"]), venta("v2", ["c", "b"])]);
  expect(dos?.linea.animalId).toBe("b");
  expect(dos?.ventas.map((v) => v.id)).toEqual(["v1", "v2"]);
});

test("gana la venta: un animal de una venta queda vendido con su fecha; el detalle, el comprador", () => {
  const vs = [venta("v1", ["a", "b", "c"], "2026-03-10")];
  const r = conVentas(
    [
      animal("a"), // en finca
      animal("b", { estado: "vendido", estadoFecha: "2026-03-10", estadoNota: "propio" }),
      animal("c", { estado: "vendido", estadoFecha: "2026-01-01", estadoNota: "otra" }),
      animal("d"), // no está en la venta
    ],
    vs,
  );
  expect(r.map((a) => [a.estado, a.estadoFecha, a.estadoNota])).toEqual([
    ["vendido", "2026-03-10", "Cv1"],
    ["vendido", "2026-03-10", "propio"],
    ["vendido", "2026-03-10", "otra"],
    ["finca", "", ""],
  ]);
});

test("cuentas para el respaldo: el ingreso de cada venta sale de la venta; si falta, se rehace", () => {
  const ms = [...COMPRAS_EJEMPLO, ...MOVIMIENTOS_EJEMPLO, ...INGRESOS_VENTA];
  const ids = new Set(["a1", "a4"]);
  const bien = cuentasParaRespaldo([], ms, VENTAS_EJEMPLO, ids);
  expect(bien.movimientos).toEqual(ms);
  const sinIngreso = cuentasParaRespaldo([], [...COMPRAS_EJEMPLO], VENTAS_EJEMPLO, ids);
  expect(sinIngreso.movimientos).toEqual([...COMPRAS_EJEMPLO, ...INGRESOS_VENTA]);
});

test("cuentas para el respaldo: un ingreso de venta sin venta y una compra sin animal pasan a anotados a mano (la plata no se pierde)", () => {
  const huerfano: Movimiento = { ...INGRESOS_VENTA[0], id: "venta_x", refId: "x" };
  const r = cuentasParaRespaldo([], [huerfano, ...COMPRAS_EJEMPLO], [], new Set());
  expect(r.movimientos).toEqual([
    {
      ...huerfano,
      id: "rec-venta_x",
      categoriaId: "fija-otros-ingresos",
      detalle: "Venta de animales (recuperada)",
      origen: "manual",
      animalId: "",
      refId: "",
    },
    {
      ...COMPRAS_EJEMPLO[0],
      id: "rec-compra_a1",
      detalle: "Compra de un animal que ya no está (recuperada)",
      origen: "manual",
      animalId: "",
    },
  ]);
  expect(r.movimientos.reduce((n, m) => n + m.monto, 0)).toBe(huerfano.monto + 350000);
});
