// Reglas de las cuentas (src/model/cuentas.ts): leer el monto, mostrarlo, el resultado en palabras,
// los períodos con sus bordes, los totales, el orden de las categorías para elegir, nombres
// repetidos, combinar categorías de un respaldo y las categorías que van al respaldo.
import { describe, expect, test } from "vitest";
import {
  CATEGORIAS_FIJAS,
  categoriaDe,
  categoriasParaElegir,
  categoriasParaRespaldo,
  combinarCategorias,
  delPeriodo,
  ERROR_CENTIMOS,
  esFija,
  formatoMonto,
  leerMonto,
  limites,
  MONTO_MAX,
  montoParaLector,
  nombreCategoriaUsado,
  resultado,
  totales,
} from "../src/model/cuentas";
import type { Categoria, Movimiento } from "../src/model/types";

const cat = (
  id: string,
  nombre: string,
  tipo: Categoria["tipo"] = "gasto",
  archivada = false,
): Categoria => ({ id, creado: 1, nombre, tipo, archivada });
const mov = (
  id: string,
  fecha: string,
  monto: number,
  categoriaId = "fija-medicina",
  tipo: Movimiento["tipo"] = "gasto",
  creado = 1,
): Movimiento => ({
  id,
  creado,
  tipo,
  fecha,
  monto,
  categoriaId,
  detalle: "",
  animalId: "",
  origen: "manual",
  refId: "",
});

describe("leerMonto", () => {
  test.each([
    ["1500", 1500],
    ["1.500", 1500],
    ["1,500", 1500],
    ["1 500", 1500],
    ["1.500.000", 1500000],
    ["1,500,000", 1500000],
    ["₡1 500 000", 1500000],
    ["₡ 25000", 25000],
    ["  7 ", 7],
    ["1\u00a0500", 1500], // espacio sin corte, como lo escribe Intl
    ["1\u202f500", 1500],
    ["100.000.000.000", MONTO_MAX],
    ["1", 1],
  ])("«%s» es %d colones", (t, n) => {
    expect(leerMonto(t)).toEqual({ monto: n });
  });
  test.each(["1500,50", "1500.50", "1,5", "1.5", "₡99,99", "1.500,25"])(
    "«%s» tiene céntimos: error, nunca se lee como otro monto",
    (t) => {
      expect(leerMonto(t)).toEqual({ error: ERROR_CENTIMOS });
    },
  );
  test("«1500,50» nunca es 150 050", () => {
    expect(leerMonto("1500,50").monto).toBeUndefined();
  });
  test.each([
    ["", "Escribe el monto."],
    ["   ", "Escribe el monto."],
    ["₡", "Escribe el monto."],
    ["0", "El monto tiene que ser mayor que cero."],
    ["000", "El monto tiene que ser mayor que cero."],
    ["-500", "El monto tiene que ser mayor que cero."],
    ["100000000001", "El monto es demasiado grande (el máximo es ₡100 000 000 000)."],
    ["abc", "Escribe solo números."],
    ["1e5", "Escribe solo números."],
    ["15.00.000", "Escribe solo números."],
    ["1.5000", "Escribe solo números."],
    ["12,34,567", "Escribe solo números."],
    ["0x10", "Escribe solo números."],
    ["1500.", "Escribe solo números."],
  ])("«%s» da «%s»", (t, error) => {
    expect(leerMonto(t)).toEqual({ error });
  });
});

test("formato es-CR en colones sin decimales, siempre positivo; el lector oye el número entero", () => {
  expect(formatoMonto(1500000)).toBe("₡1\u00a0500\u00a0000");
  expect(formatoMonto(-20000)).toBe("₡20\u00a0000");
  expect(formatoMonto(0)).toBe("₡0");
  expect(formatoMonto(MONTO_MAX)).toBe("₡100\u00a0000\u00a0000\u00a0000");
  expect(montoParaLector(1500000)).toBe("1500000 colones");
  expect(montoParaLector(-20000)).toBe("20000 colones");
  expect(montoParaLector(1)).toBe("1 colón");
});

test("el resultado siempre dice Ganancia, Pérdida o «Sin ganancia ni pérdida»", () => {
  expect(resultado(100, 40)).toEqual({ valor: 60, palabra: "Ganancia", clase: "ganancia" });
  expect(resultado(40, 100)).toEqual({ valor: -60, palabra: "Pérdida", clase: "perdida" });
  expect(resultado(50, 50)).toEqual({ valor: 0, palabra: "Sin ganancia ni pérdida", clase: "" });
});

describe("períodos", () => {
  test("este mes: del 1 al último día (febrero bisiesto y no bisiesto, diciembre)", () => {
    expect(limites({ tipo: "mes" }, "2026-03-10")).toEqual({
      desde: "2026-03-01",
      hasta: "2026-03-31",
    });
    expect(limites({ tipo: "mes" }, "2028-02-15")!.hasta).toBe("2028-02-29");
    expect(limites({ tipo: "mes" }, "2026-02-15")!.hasta).toBe("2026-02-28");
    expect(limites({ tipo: "mes" }, "2026-12-31")).toEqual({
      desde: "2026-12-01",
      hasta: "2026-12-31",
    });
  });
  test("este año: del 1 de enero al 31 de diciembre", () => {
    expect(limites({ tipo: "anio" }, "2026-03-10")).toEqual({
      desde: "2026-01-01",
      hasta: "2026-12-31",
    });
  });
  test("rango: los dos días incluidos; al revés o incompleto no da límites", () => {
    expect(
      limites({ tipo: "rango", desde: "2026-01-05", hasta: "2026-01-05" }, "2026-03-10"),
    ).toEqual({ desde: "2026-01-05", hasta: "2026-01-05" });
    expect(limites({ tipo: "rango", desde: "2026-02-01", hasta: "2026-01-01" }, "x")).toBeNull();
    expect(limites({ tipo: "rango", desde: "", hasta: "2026-01-01" }, "x")).toBeNull();
    expect(limites({ tipo: "rango", desde: "2026-01-01", hasta: "" }, "x")).toBeNull();
  });
  test("los bordes del período cuentan; el día antes y el día después no", () => {
    const ms = [
      mov("antes", "2026-02-28", 1),
      mov("primero", "2026-03-01", 10),
      mov("medio", "2026-03-15", 100),
      mov("ultimo", "2026-03-31", 1000),
      mov("despues", "2026-04-01", 10000),
    ];
    const l = limites({ tipo: "mes" }, "2026-03-10")!;
    expect(delPeriodo(ms, l).map((m) => m.id)).toEqual(["ultimo", "medio", "primero"]);
    expect(totales(delPeriodo(ms, l)).gastos).toBe(1110);
    const r = limites({ tipo: "rango", desde: "2026-02-28", hasta: "2026-03-01" }, "x")!;
    expect(delPeriodo(ms, r).map((m) => m.id)).toEqual(["primero", "antes"]);
  });
  test("fechas futuras también cuentan si están en el período", () => {
    const l = limites({ tipo: "anio" }, "2026-03-10")!;
    expect(delPeriodo([mov("futuro", "2026-11-30", 5)], l)).toHaveLength(1);
  });
  test("mismo día: primero el anotado después", () => {
    const l = limites({ tipo: "mes" }, "2026-03-10")!;
    const ms = [
      mov("viejo", "2026-03-05", 1, undefined, "gasto", 1),
      mov("nuevo", "2026-03-05", 1, undefined, "gasto", 2),
    ];
    expect(delPeriodo(ms, l).map((m) => m.id)).toEqual(["nuevo", "viejo"]);
  });
});

test("totales: ingresos, gastos y por categoría de mayor a menor (una archivada sigue contando)", () => {
  const ms = [
    mov("g1", "2026-03-01", 500, "fija-medicina"),
    mov("g2", "2026-03-02", 300, "fija-medicina"),
    mov("g3", "2026-03-03", 2000, "archivada"),
    mov("i1", "2026-03-04", 5000, "fija-venta-leche", "ingreso"),
  ];
  const t = totales(ms);
  expect(t.ingresos).toBe(5000);
  expect(t.gastos).toBe(2800);
  expect(t.categorias).toEqual([
    { categoriaId: "fija-venta-leche", tipo: "ingreso", total: 5000, n: 1 },
    { categoriaId: "archivada", tipo: "gasto", total: 2000, n: 1 },
    { categoriaId: "fija-medicina", tipo: "gasto", total: 800, n: 2 },
  ]);
  expect(totales([])).toEqual({ ingresos: 0, gastos: 0, categorias: [] });
});

describe("categorías", () => {
  test("las fijas: ocho de gasto y tres de ingreso, con ids reservados que no cambian", () => {
    expect(CATEGORIAS_FIJAS.filter((c) => c.tipo === "gasto").map((c) => c.nombre)).toEqual([
      "Medicina y veterinario",
      "Alimento y suplementos",
      "Mano de obra",
      "Alquiler de potrero",
      "Mantenimiento y cercas",
      "Transporte",
      "Compra de animales",
      "Otros gastos",
    ]);
    expect(CATEGORIAS_FIJAS.filter((c) => c.tipo === "ingreso").map((c) => c.nombre)).toEqual([
      "Venta de animales",
      "Venta de leche",
      "Otros ingresos",
    ]);
    for (const c of CATEGORIAS_FIJAS) {
      expect(c.id.startsWith("fija-")).toBe(true);
      expect(esFija(c.id)).toBe(true);
    }
    expect(CATEGORIAS_FIJAS.find((c) => c.automatica)!.id).toBe("fija-venta-animales");
    expect(esFija("fija-inventada")).toBe(false);
  });

  test("categoriaDe encuentra fijas y propias (también archivadas)", () => {
    const propias = [cat("c1", "Combustible", "gasto", true)];
    expect(categoriaDe("fija-transporte", propias)!.nombre).toBe("Transporte");
    expect(categoriaDe("c1", propias)!.nombre).toBe("Combustible");
    expect(categoriaDe("nada", propias)).toBeUndefined();
  });

  test("para elegir: las usadas antes primero (la más reciente arriba), sin automáticas ni archivadas", () => {
    const propias = [
      cat("c1", "Combustible"),
      cat("c2", "Vieja", "gasto", true),
      cat("c3", "Queso", "ingreso"),
    ];
    const ms = [
      mov("a", "2026-03-01", 1, "fija-transporte"),
      mov("b", "2026-03-05", 1, "c1"),
      mov("c", "2026-03-05", 1, "fija-alimento", "gasto", 9), // mismo día, anotado después
      mov("d", "2026-03-09", 1, "c2"), // archivada: no sale aunque sea la más reciente
      mov("e", "2026-03-10", 1, "fija-venta-leche", "ingreso"),
    ];
    const ids = categoriasParaElegir("gasto", propias, ms).map((c) => c.id);
    expect(ids.slice(0, 3)).toEqual(["fija-alimento", "c1", "fija-transporte"]);
    expect(ids).not.toContain("c2");
    expect(ids).not.toContain("c3");
    expect(ids).toHaveLength(9); // las 8 fijas de gasto + Combustible
    const ingresos = categoriasParaElegir("ingreso", propias, ms).map((c) => c.id);
    expect(ingresos).toEqual(["fija-venta-leche", "fija-otros-ingresos", "c3"]);
    expect(ingresos).not.toContain("fija-venta-animales");
  });

  test("al editar un movimiento de una categoría archivada, esa sí sale para no perderla", () => {
    const propias = [cat("c2", "Vieja", "gasto", true)];
    expect(categoriasParaElegir("gasto", propias, [], "c2").map((c) => c.id)).toContain("c2");
  });

  test("nombre repetido: mismo tipo, sin importar mayúsculas, tildes ni espacios; fijas incluidas", () => {
    const propias = [cat("c1", "Combustible")];
    expect(nombreCategoriaUsado(" combustible ", "gasto", propias)).toBe(true);
    expect(nombreCategoriaUsado("COMBUSTIBLE", "ingreso", propias)).toBe(false);
    expect(nombreCategoriaUsado("medicina y veterinário", "gasto", propias)).toBe(true);
    expect(nombreCategoriaUsado("Combustible", "gasto", propias, "c1")).toBe(false); // ella misma
  });
});

describe("combinar categorías de un respaldo", () => {
  test("mismo id: sobrescribe; mismo nombre exacto y tipo con otro id: usa la del celular y mueve sus movimientos", () => {
    const celular = [cat("c1", "Combustible"), cat("c2", "Queso", "ingreso")];
    const r = combinarCategorias(celular, {
      categorias: [
        cat("c1", "Combustible renombrada"),
        cat("x1", "Queso", "ingreso"), // igual a c2
        cat("x2", "Queso"), // mismo nombre pero de gasto: es otra
        cat("x3", "combustible"), // otras mayúsculas: es otra (las une el usuario)
      ],
      movimientos: [mov("m1", "2026-01-01", 5, "x1", "ingreso"), mov("m2", "2026-01-01", 5, "x2")],
    });
    expect(r.categorias.map((c) => c.id)).toEqual(["c1", "x2", "x3"]);
    expect(r.movimientos.map((m) => m.categoriaId)).toEqual(["c2", "x2"]);
  });
  test("dentro del mismo archivo, dos con el mismo nombre: la segunda usa la primera", () => {
    const r = combinarCategorias([], {
      categorias: [cat("a", "Cercas"), cat("b", "Cercas")],
      movimientos: [mov("m", "2026-01-01", 1, "b")],
    });
    expect(r.categorias.map((c) => c.id)).toEqual(["a"]);
    expect(r.movimientos[0].categoriaId).toBe("a");
  });
});

test("al respaldo van las propias y, por cada categoría perdida que un movimiento usa, una «recuperada» archivada", () => {
  const propias = [cat("c1", "Combustible")];
  expect(categoriasParaRespaldo(propias, [mov("m", "2026-01-01", 1, "c1")])).toBe(propias);
  const r = categoriasParaRespaldo(propias, [
    mov("m1", "2026-01-01", 1, "perdida", "gasto", 33),
    mov("m2", "2026-01-02", 1, "perdida"),
    mov("m3", "2026-01-02", 1, "fija-transporte"),
  ]);
  expect(r).toEqual([
    ...propias,
    { id: "perdida", creado: 33, nombre: "Categoría recuperada", tipo: "gasto", archivada: true },
  ]);
});
