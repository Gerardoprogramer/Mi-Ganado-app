// Alquiler en la base (db/repo.ts): pagar es una sola transacción (pago y gasto) y nunca dos veces el
// mismo período; cambiar y borrar el pago tocan los dos; guardar el potrero revisa los datos del
// alquiler; un potrero con pagos no se une, no se borra ni vuelve a ser propio; uno con animales en
// finca no se archiva; escribir el nombre de uno archivado lo vuelve a usar.
import { beforeEach, expect, test, vi } from "vitest";
import { put } from "../src/db/idb";
import {
  borrarPagoAlquiler,
  borrarPotrero,
  cambiarPagoAlquiler,
  guardarAnimal,
  guardarPotrero,
  pagarAlquiler,
  PagoRepetido,
  PotreroConAnimales,
  PotreroConPagos,
  unirPotreros,
} from "../src/db/repo";
import {
  alquileresPorPagar,
  contexto,
  gastoDeAlquiler,
  armarPago,
  porPagar,
} from "../src/model/alquiler";
import { resolverPotrero } from "../src/model/potreros";
import type { Animal, PagoAlquiler, Potrero, PotreroAlquilado } from "../src/model/types";
import { S, loadAll } from "../src/state";
import { baseNueva, filas } from "./helpers";

const ALQ: PotreroAlquilado = {
  id: "P",
  creado: 1,
  nombre: "El Alquilado",
  tipo: "alquilado",
  archivado: false,
  tarifa: 31000,
  diaPago: 31,
  modo: "prorrateo",
  desde: "2025-01-01",
  hasta: "",
  alDiaHasta: "",
};
const PROPIO: Potrero = { id: "Q", creado: 2, nombre: "Propio", tipo: "propio", archivado: false };
const vaca = (x: Partial<Animal> = {}): Animal => ({
  id: "a",
  creado: new Date(2024, 0, 1).getTime(),
  portadaId: null,
  arete: "1",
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

beforeEach(async () => {
  await baseNueva();
  await put("potreros", ALQ);
  await put("potreros", PROPIO);
  await put("animals", vaca({ potreroId: "Q" }));
  await put("events", {
    id: "e1",
    animalId: "a",
    tipo: "Cambio de potrero",
    fecha: "2024-12-01",
    detalle: "",
    peso: "",
    potreroId: "P",
    creado: 1,
  });
  await put("events", {
    id: "e2",
    animalId: "a",
    tipo: "Cambio de potrero",
    fecha: "2025-03-01",
    detalle: "",
    peso: "",
    potreroId: "Q",
    creado: 2,
  });
  await loadAll();
});

/** El pago del primer vencido de P, como lo arma la hoja de pagar. */
function pagoDeEnero(monto?: number): PagoAlquiler {
  const c = contexto(S.animals, S.events, S.movimientos);
  const x = porPagar(ALQ, S.pagosAlquiler, c, "2025-02-05").vencidos[0];
  return armarPago(x, monto ?? x.cobro.monto, "2025-02-05", 10);
}

test("pagar guarda el pago y su gasto «Alquiler de potrero» juntos", async () => {
  const pg = pagoDeEnero();
  // Del 1 al 31 ene: 30 días de 31 → 31 000 × 30 / 31 = 30 000.
  expect(pg.calculado).toBe(30000);
  await pagarAlquiler(pg);
  expect(await filas("pagosAlquiler")).toEqual([pg]);
  expect(await filas("movimientos")).toEqual([gastoDeAlquiler(pg)]);
  await loadAll();
  // Ya no sale como vencido; sale el siguiente.
  const c = contexto(S.animals, S.events, S.movimientos);
  expect(
    alquileresPorPagar(S.potreros, S.pagosAlquiler, c, "2025-02-05")[0].vencidos.map(
      (x) => x.periodo.vence,
    ),
  ).toEqual([]);
});

test("pagar dos veces el mismo período falla con PagoRepetido y no cambia nada", async () => {
  const pg = pagoDeEnero();
  await pagarAlquiler(pg);
  await expect(pagarAlquiler({ ...pg, monto: 1 })).rejects.toBeInstanceOf(PagoRepetido);
  expect((await filas("pagosAlquiler"))[0].monto).toBe(30000);
  expect((await filas("movimientos"))[0].monto).toBe(30000);
});

test("un monto distinto de lo calculado se guarda (lo pagado manda), lo calculado queda en el pago", async () => {
  const pg = pagoDeEnero(28000);
  await pagarAlquiler(pg);
  expect((await filas("pagosAlquiler"))[0]).toMatchObject({ calculado: 30000, monto: 28000 });
  expect((await filas("movimientos"))[0].monto).toBe(28000);
});

test.each([
  ["monto 0", { monto: 0 }],
  ["monto con decimales", { monto: 1.5 }],
  ["un pago que no cuadra", { calculado: 1 }],
  [
    "un potrero que no es alquilado",
    { potreroId: "Q", id: "alq_Q_20250131", movimientoId: "alq_Q_20250131" },
  ],
] as const)("no se paga %s, y no cambia nada", async (_, cambio) => {
  await expect(
    pagarAlquiler({ ...pagoDeEnero(), ...(cambio as Partial<PagoAlquiler>) }),
  ).rejects.toThrow();
  expect(await filas("pagosAlquiler")).toEqual([]);
  expect(await filas("movimientos")).toEqual([]);
});

test("pagar es una sola transacción: si el gasto falla, tampoco queda el pago", async () => {
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const putOrig = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    v,
    k,
  ) {
    if (this.name === "movimientos") throw new Error("falla a propósito");
    return putOrig.call(this, v, k);
  });
  await expect(pagarAlquiler(pagoDeEnero())).rejects.toThrow("falla a propósito");
  vi.restoreAllMocks();
  expect(await filas("pagosAlquiler")).toEqual([]);
  expect(await filas("movimientos")).toEqual([]);
});

test("cambiar el gasto cambia el pago: monto, fecha y detalle; la categoría no cambia", async () => {
  const pg = pagoDeEnero();
  await pagarAlquiler(pg);
  const nuevo = { ...pg, monto: 25000, fechaPago: "2025-02-07" };
  await cambiarPagoAlquiler(nuevo, { ...gastoDeAlquiler(nuevo), detalle: "Con recibo" });
  expect((await filas("pagosAlquiler"))[0]).toMatchObject({
    monto: 25000,
    fechaPago: "2025-02-07",
  });
  expect((await filas("movimientos"))[0]).toMatchObject({
    monto: 25000,
    fecha: "2025-02-07",
    detalle: "Con recibo",
    categoriaId: "fija-alquiler",
  });
  await expect(
    cambiarPagoAlquiler(nuevo, { ...gastoDeAlquiler(nuevo), categoriaId: "fija-otros-gastos" }),
  ).rejects.toThrow();
});

test("borrar el pago borra también su gasto y el período vuelve a estar pendiente", async () => {
  const pg = pagoDeEnero();
  await pagarAlquiler(pg);
  await borrarPagoAlquiler(pg);
  expect(await filas("pagosAlquiler")).toEqual([]);
  expect(await filas("movimientos")).toEqual([]);
  await loadAll();
  expect(pagoDeEnero().id).toBe(pg.id);
});

test("con pagos no se borra, no se une con otro y no vuelve a ser propio", async () => {
  const pg = pagoDeEnero();
  await pagarAlquiler(pg);
  await loadAll();
  await put("animals", vaca({ potreroId: "Q" }));
  await expect(borrarPotrero("P")).rejects.toBeInstanceOf(PotreroConPagos);
  await expect(unirPotreros("P", "Q")).rejects.toBeInstanceOf(PotreroConPagos);
  await expect(
    guardarPotrero({
      id: "P",
      creado: 1,
      nombre: "El Alquilado",
      tipo: "propio",
      archivado: false,
    }),
  ).rejects.toBeInstanceOf(PotreroConPagos);
  expect((await filas("potreros")).find((p) => p.id === "P")).toEqual(ALQ);
  expect(await filas("events")).toHaveLength(2);
  // Sí se puede unir otro potrero hacia él (el que desaparece no tiene pagos).
  await unirPotreros("Q", "P");
  expect((await filas("potreros")).map((p) => p.id)).toEqual(["P"]);
  // Y archivarlo (sus animales en finca pasaron a él: primero hay que sacarlos).
  await loadAll();
  await expect(guardarPotrero({ ...ALQ, archivado: true })).rejects.toBeInstanceOf(
    PotreroConAnimales,
  );
});

test("sin pagos, pasar de alquilado a propio quita los datos del alquiler", async () => {
  await guardarPotrero({
    id: "P",
    creado: 1,
    nombre: "El Alquilado",
    tipo: "propio",
    archivado: false,
  });
  expect((await filas("potreros")).find((p) => p.id === "P")).toEqual({
    id: "P",
    creado: 1,
    nombre: "El Alquilado",
    tipo: "propio",
    archivado: false,
  });
});

test("archivar: no con animales en finca; sin ellos, sí", async () => {
  await expect(guardarPotrero({ ...PROPIO, archivado: true })).rejects.toBeInstanceOf(
    PotreroConAnimales,
  );
  await guardarPotrero({ ...ALQ, archivado: true });
  expect((await filas("potreros")).find((p) => p.id === "P")!.archivado).toBe(true);
});

test.each([
  ["tarifa 0", { tarifa: 0 }],
  ["tarifa sobre el tope", { tarifa: 100_000_001 }],
  ["tarifa con decimales", { tarifa: 10.5 }],
  ["día de pago 0", { diaPago: 0 }],
  ["día de pago 32", { diaPago: 32 }],
  ["modo desconocido", { modo: "otro" }],
  ["«desde» antes del 2000", { desde: "1999-12-31" }],
  ["«hasta» antes de «desde»", { hasta: "2024-12-31" }],
  ["«al día» mal escrito", { alDiaHasta: "31/01/2025" }],
] as const)("un alquiler con %s no se guarda", async (_, cambio) => {
  await expect(guardarPotrero({ ...ALQ, ...cambio } as Potrero)).rejects.toThrow();
  expect((await filas("potreros")).find((p) => p.id === "P")).toEqual(ALQ);
});

test("escribir el nombre de un potrero archivado en la ficha lo vuelve a usar", async () => {
  await guardarPotrero({ ...ALQ, archivado: true });
  await loadAll();
  const r = resolverPotrero("el alquilado", S.potreros);
  expect(r.id).toBe("P");
  expect(r.nuevo).toMatchObject({ id: "P", archivado: false, tipo: "alquilado" });
  await guardarAnimal(vaca({ id: "b", arete: "2", potreroId: r.id }), [], { potrero: r.nuevo });
  expect((await filas("potreros")).find((p) => p.id === "P")!.archivado).toBe(false);
  expect((await filas("animals")).find((a) => a.id === "b")!.potreroId).toBe("P");
});
