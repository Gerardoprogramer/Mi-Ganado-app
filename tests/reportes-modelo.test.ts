// Reportes (model/reportes.ts), regla por regla: los meses de cada período (año hasta hoy, rango
// recortado, tope de 24, cambio de año, febrero bisiesto), el resultado por mes (bordes, mes sin
// movimientos), ventas en el borde del rango y precio promedio al colón, alquileres por fecha de pago
// (archivados solo con pagos del período, sin próximo), y ganancia por animal (sin compra nunca ₡0,
// vendidos a mano fuera). Cada cifra esperada está sacada a mano en su comentario.
import { describe, expect, test } from "vitest";
import {
  alquileresDelPeriodo,
  gananciaPorAnimal,
  mesesDelPeriodo,
  resultadoPorMes,
  ventasDelPeriodo,
} from "../src/model/reportes";
import { contexto } from "../src/model/alquiler";
import { gastoDeCompra } from "../src/model/ventas";
import type { Animal, Movimiento, PotreroAlquilado, Venta } from "../src/model/types";
import { VENTAS_EJEMPLO, COMPRAS_EJEMPLO } from "./ventas-ejemplo";
import { PAGOS_EJEMPLO, POTRERO_LOMA, NORTE } from "./alquiler-ejemplo";

const mov = (fecha: string, tipo: Movimiento["tipo"], monto: number): Movimiento => ({
  id: fecha + tipo + monto,
  creado: 1,
  tipo,
  fecha,
  monto,
  categoriaId: tipo === "gasto" ? "fija-otros-gastos" : "fija-otros-ingresos",
  detalle: "",
  animalId: "",
  origen: "manual",
  refId: "",
});

describe("meses del período", () => {
  test("«Este mes» no tiene resultado por mes (sería lo mismo que el resumen)", () => {
    expect(
      mesesDelPeriodo({ tipo: "mes" }, { desde: "2026-03-01", hasta: "2026-03-31" }, "2026-03-10"),
    ).toEqual({ meses: [], recortado: false });
  });

  test("«Este año» llega hasta el mes de hoy, que termina hoy", () => {
    const r = mesesDelPeriodo(
      { tipo: "anio" },
      { desde: "2026-01-01", hasta: "2026-12-31" },
      "2026-03-10",
    );
    expect(r.meses).toEqual([
      { desde: "2026-01-01", hasta: "2026-01-31" },
      { desde: "2026-02-01", hasta: "2026-02-28" },
      { desde: "2026-03-01", hasta: "2026-03-10" },
    ]);
  });

  test("un rango: todos los meses que toca, el primero y el último recortados; febrero bisiesto", () => {
    const rango = { tipo: "rango" as const, desde: "2027-12-15", hasta: "2028-03-05" };
    expect(mesesDelPeriodo(rango, rango, "2026-03-10").meses).toEqual([
      { desde: "2027-12-15", hasta: "2027-12-31" },
      { desde: "2028-01-01", hasta: "2028-01-31" },
      { desde: "2028-02-01", hasta: "2028-02-29" },
      { desde: "2028-03-01", hasta: "2028-03-05" },
    ]);
  });

  test("un rango dentro de un mes: un solo mes con esos días", () => {
    const rango = { tipo: "rango" as const, desde: "2026-03-03", hasta: "2026-03-03" };
    expect(mesesDelPeriodo(rango, rango, "2026-03-10").meses).toEqual([
      { desde: "2026-03-03", hasta: "2026-03-03" },
    ]);
  });

  test("más de 24 meses: los últimos 24, y avisa que se recortó", () => {
    // De ene 2024 a jun 2026 son 30 meses: quedan jul 2024 … jun 2026.
    const rango = { tipo: "rango" as const, desde: "2024-01-01", hasta: "2026-06-30" };
    const r = mesesDelPeriodo(rango, rango, "2026-03-10");
    expect(r.recortado).toBe(true);
    expect(r.meses).toHaveLength(24);
    expect(r.meses[0]).toEqual({ desde: "2024-07-01", hasta: "2024-07-31" });
    expect(r.meses[23]).toEqual({ desde: "2026-06-01", hasta: "2026-06-30" });
    // 24 justos no se recortan.
    const justo = { tipo: "rango" as const, desde: "2024-07-01", hasta: "2026-06-30" };
    expect(mesesDelPeriodo(justo, justo, "2026-03-10").recortado).toBe(false);
  });
});

describe("resultado por mes", () => {
  test("cada mes suma sus ingresos y gastos con los dos bordes; un mes sin movimientos queda en 0 movimientos", () => {
    // Enero: ingreso 50 000 el 1 y gasto 15 000 el 31 → Ganancia 35 000.
    // Febrero: nada. Marzo (hasta el 10): gasto 8 000 el 10; el del 11 queda fuera.
    const ms = [
      mov("2026-01-01", "ingreso", 50000),
      mov("2026-01-31", "gasto", 15000),
      mov("2026-03-10", "gasto", 8000),
      mov("2026-03-11", "gasto", 999),
      mov("2025-12-31", "ingreso", 999),
    ];
    const { meses } = mesesDelPeriodo(
      { tipo: "anio" },
      { desde: "2026-01-01", hasta: "2026-12-31" },
      "2026-03-10",
    );
    expect(
      resultadoPorMes(ms, meses).map((m) => [m.mes, m.ingresos, m.gastos, m.movimientos]),
    ).toEqual([
      ["2026-01", 50000, 15000, 2],
      ["2026-02", 0, 0, 0],
      ["2026-03", 0, 8000, 1],
    ]);
  });
});

describe("ventas por lote", () => {
  const venta = (id: string, fecha: string, x: Partial<Venta> = {}): Venta => ({
    ...VENTAS_EJEMPLO[0],
    id,
    fecha,
    movimientoId: "venta_" + id,
    ...x,
  });

  test("entran las del período con los dos bordes, de la más nueva a la más vieja", () => {
    const vs = [
      venta("antes", "2026-11-30"),
      venta("borde1", "2026-12-01"),
      venta("medio", "2026-12-10"),
      venta("borde2", "2026-12-31"),
      venta("despues", "2027-01-01"),
    ];
    expect(
      ventasDelPeriodo(vs, { desde: "2026-12-01", hasta: "2026-12-31" }).map((x) => x.venta.id),
    ).toEqual(["borde2", "medio", "borde1"]);
  });

  test("animales, kilos y precio promedio por kilo al colón", () => {
    // Venta de ejemplo: 452,5 kg + 380,1 kg = 832,6 kg (8326 décimas); total ₡1 043 918.
    // 1 043 918 ÷ 832,6 = 1253,80… → ₡1254 por kilo.
    const [x] = ventasDelPeriodo(VENTAS_EJEMPLO, { desde: "2026-12-01", hasta: "2026-12-31" });
    expect([x.animales, x.pesoDecimas, x.venta.total, x.precioKilo]).toEqual([
      2, 8326, 1043918, 1254,
    ]);
  });

  test("precio promedio que cae justo en ,5: sube; con un solo animal es su precio", () => {
    // ₡12 345 por 10,0 kg (100 décimas): 1234,5 → ₡1235 por kilo.
    const linea = {
      ...VENTAS_EJEMPLO[0].lineas[0],
      pesoDecimas: 100,
      precioKilo: 1234,
      monto: 12345,
    };
    const v = venta("medio", "2026-12-10", { lineas: [linea], total: 12345 });
    const [x] = ventasDelPeriodo([v], { desde: "2026-12-01", hasta: "2026-12-31" });
    expect(x.precioKilo).toBe(1235);
    const [y] = ventasDelPeriodo(
      [venta("uno", "2026-12-10", { lineas: [VENTAS_EJEMPLO[0].lineas[0]], total: 549788 })],
      {
        desde: "2026-12-01",
        hasta: "2026-12-31",
      },
    );
    // 549 788 ÷ 452,5 = 1215,0 → ₡1215, el precio de la línea.
    expect(y.precioKilo).toBe(1215);
  });
});

describe("alquileres por potrero", () => {
  const potreroNorte: PotreroAlquilado = {
    id: NORTE,
    creado: 1,
    nombre: "Potrero norte",
    tipo: "alquilado",
    archivado: false,
    tarifa: 15000,
    diaPago: 31,
    modo: "prorrateo",
    desde: "2026-10-15",
    hasta: "",
    // Octubre (15 al 30) se pagó fuera de la app: el primer pendiente es el de noviembre.
    alDiaHasta: "2026-10-31",
  };
  const animal = (id: string, x: Partial<Animal>): Animal => ({
    id,
    creado: new Date(2024, 0, 1).getTime(),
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
  // Dos vacas en finca en el norte desde el 1 nov; una vendida que también decía norte (no cuenta hoy).
  const animals = [
    animal("v1", { potreroId: NORTE }),
    animal("v2", { potreroId: NORTE }),
    animal("v3", { potreroId: NORTE, estado: "vendido", estadoFecha: "2026-11-15" }),
  ];
  const events = ["v1", "v2", "v3"].map((id, i) => ({
    id: "e" + id,
    animalId: id,
    tipo: "Cambio de potrero",
    fecha: "2026-11-01",
    detalle: "",
    peso: "",
    potreroId: NORTE,
    creado: i,
  }));
  const c = contexto(animals, events, []);
  const propio = {
    id: "q",
    creado: 1,
    nombre: "Propio",
    tipo: "propio" as const,
    archivado: false,
  };

  test("pagado por fecha de pago dentro del período; cabezas en finca hoy; solo alquilados", () => {
    // El pago del norte (vence 30 nov) se pagó el 1 dic por ₡14 000: entra en diciembre, no en noviembre.
    const dic = alquileresDelPeriodo(
      [propio, potreroNorte],
      PAGOS_EJEMPLO,
      c,
      { desde: "2026-12-01", hasta: "2026-12-31" },
      "2026-12-20",
    );
    expect(dic.map((x) => [x.potrero.nombre, x.pagado, x.pagos, x.cabezas])).toEqual([
      ["Potrero norte", 14000, 1, 2],
    ]);
    const nov = alquileresDelPeriodo(
      [potreroNorte],
      PAGOS_EJEMPLO,
      c,
      { desde: "2026-11-01", hasta: "2026-11-30" },
      "2026-12-20",
    );
    expect([nov[0].pagado, nov[0].pagos]).toEqual([0, 0]);
  });

  test("próximo pago: el pendiente más viejo, con su monto y cabezas", () => {
    // Pagado el 30 nov; el próximo vence el 31 dic: del 30 nov al 30 dic, 31 días de 31.
    // v1 y v2: 31 días → ₡15 000 cada una. v3 salió el 15 nov: no está. Total ₡30 000, 2 cabezas.
    const [x] = alquileresDelPeriodo(
      [potreroNorte],
      PAGOS_EJEMPLO,
      c,
      { desde: "2026-12-01", hasta: "2026-12-31" },
      "2027-01-05",
    );
    expect(x.proximo).toEqual({ vence: "2026-12-31", monto: 30000, cabezas: 2, estimado: false });
    // Sin el pago de noviembre (ya vencido), el más viejo pendiente es ese: vence el 30 nov.
    const [y] = alquileresDelPeriodo(
      [potreroNorte],
      [],
      c,
      { desde: "2026-12-01", hasta: "2026-12-31" },
      "2027-01-05",
    );
    expect(y.proximo!.vence).toBe("2026-11-30");
  });

  test("en presentes, antes del día de pago el próximo es «estimado»", () => {
    const [x] = alquileresDelPeriodo(
      [{ ...potreroNorte, modo: "presentes" }],
      PAGOS_EJEMPLO,
      c,
      { desde: "2026-12-01", hasta: "2026-12-31" },
      "2026-12-20",
    );
    expect(x.proximo).toEqual({ vence: "2026-12-31", monto: 30000, cabezas: 2, estimado: true });
  });

  test("un potrero archivado sale solo si tiene pagos en el período, y sin próximo pago", () => {
    // La Loma (archivado) se pagó el 1 mar 2026 por ₡12 000.
    const mar = alquileresDelPeriodo(
      [POTRERO_LOMA],
      PAGOS_EJEMPLO,
      c,
      { desde: "2026-03-01", hasta: "2026-03-31" },
      "2026-12-20",
    );
    expect(mar.map((x) => [x.potrero.nombre, x.pagado, x.proximo])).toEqual([
      ["Finca <i>La Loma</i>", 12000, null],
    ]);
    expect(
      alquileresDelPeriodo(
        [POTRERO_LOMA],
        PAGOS_EJEMPLO,
        c,
        { desde: "2026-04-01", hasta: "2026-04-30" },
        "2026-12-20",
      ),
    ).toEqual([]);
  });

  test("un alquilado sin pagos en el período sale igual (con ₡0 pagado y su próximo)", () => {
    const [x] = alquileresDelPeriodo(
      [potreroNorte],
      PAGOS_EJEMPLO,
      c,
      { desde: "2027-01-01", hasta: "2027-01-31" },
      "2027-01-05",
    );
    expect([x.pagado, x.pagos, x.proximo!.vence]).toEqual([0, 0, "2026-12-31"]);
  });
});

describe("ganancia por animal vendido", () => {
  const dic = { desde: "2026-12-01", hasta: "2026-12-31" };

  test("venta menos compra; sin compra dice que falta (nunca ₡0); el total solo con los que tienen compra", () => {
    // a1: vendida en ₡549 788, comprada en ₡350 000 → Ganancia ₡199 788.
    // a4: vendido en ₡494 130, nacido en la finca, sin precio de compra → no entra en el total.
    const g = gananciaPorAnimal(VENTAS_EJEMPLO, COMPRAS_EJEMPLO, dic);
    expect(g.animales.map((a) => [a.animalId, a.montoVenta, a.compra, a.ganancia])).toEqual([
      ["a1", 549788, 350000, 199788],
      ["a4", 494130, null, null],
    ]);
    expect([g.total, g.conCompra, g.sinCompra]).toEqual([199788, 1, 1]);
  });

  test("una pérdida resta del total", () => {
    // a4 comprado en ₡600 000 → Pérdida 105 870. Total: 199 788 − 105 870 = 93 918.
    const g = gananciaPorAnimal(
      VENTAS_EJEMPLO,
      [...COMPRAS_EJEMPLO, gastoDeCompra("a4", 600000, "2025-01-10", 1)],
      dic,
    );
    expect(g.animales.map((a) => a.ganancia)).toEqual([199788, -105870]);
    expect([g.total, g.conCompra, g.sinCompra]).toEqual([93918, 2, 0]);
  });

  test("solo las ventas del período (borde incluido); los vendidos a mano no entran", () => {
    const fuera = gananciaPorAnimal(VENTAS_EJEMPLO, COMPRAS_EJEMPLO, {
      desde: "2026-12-11",
      hasta: "2026-12-31",
    });
    expect(fuera.animales).toEqual([]);
    const borde = gananciaPorAnimal(VENTAS_EJEMPLO, COMPRAS_EJEMPLO, {
      desde: "2026-12-10",
      hasta: "2026-12-10",
    });
    expect(borde.animales).toHaveLength(2);
    // Un animal «vendido» a mano no está en ninguna venta: no aparece.
    expect(borde.animales.map((a) => a.animalId)).not.toContain("a2");
  });
});
