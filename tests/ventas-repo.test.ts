// Compras y ventas en la base (src/db/repo.ts y huerfanos.ts): guardar una venta es UNA transacción
// (venta, animales vendidos e ingreso) y si algo falla a mitad no cambia nada; borrarla devuelve los
// animales a la finca y borra su ingreso; un animal en una venta no se borra ni cambia de estado a
// mano; el precio de compra es el gasto compra_<id> (se crea, cambia, se mueve de fecha y se borra con
// el animal); los datos sueltos nuevos se cuentan y «Limpiar» rehace el ingreso que falta.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { put } from "../src/db/idb";
import {
  AnimalEnVenta,
  AnimalNoDisponible,
  borrarAnimal,
  borrarVenta,
  guardarAnimal,
  guardarMovimiento,
  guardarVenta,
  revisarVenta,
} from "../src/db/repo";
import { contarHuerfanos, limpiarHuerfanos, totalHuerfanos } from "../src/db/huerfanos";
import { gastoDeCompra, ingresoDeVenta } from "../src/model/ventas";
import { loadAll, S } from "../src/state";
import { baseNueva, filas } from "./helpers";
import type { Animal, Venta } from "../src/model/types";

const animal = (id: string, o: Partial<Animal> = {}): Animal => ({
  id,
  creado: 1,
  portadaId: null,
  arete: id.toUpperCase(),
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
  ...o,
});
/** Venta de los animales dados, cada uno 452,5 kg a ₡1215 (₡549 788). */
const venta = (id: string, ids: string[], fecha = "2026-03-10"): Venta => ({
  id,
  creado: 9,
  fecha,
  comprador: "Don <b>Juan</b>",
  notas: "",
  total: 549788 * ids.length,
  movimientoId: "venta_" + id,
  lineas: ids.map((a) => ({
    animalId: a,
    arete: a.toUpperCase(),
    nombre: "",
    pesoDecimas: 4525,
    precioKilo: 1215,
    monto: 549788,
  })),
});
const todo = async () => ({
  animals: await filas("animals"),
  ventas: await filas("ventas"),
  movimientos: await filas("movimientos"),
});

beforeEach(async () => {
  await baseNueva();
  for (const id of ["a1", "a2", "a3"]) await put("animals", animal(id));
  await put("animals", animal("muerta", { estado: "muerto", estadoFecha: "2026-01-01" }));
  await loadAll();
});
afterEach(() => vi.restoreAllMocks());

test("guardar una venta: la venta, cada animal vendido con la fecha y el comprador, y su ingreso", async () => {
  const v = venta("v1", ["a1", "a2", "a3"]);
  await guardarVenta(v);
  const t = await todo();
  expect(t.ventas).toEqual([v]);
  for (const a of t.animals.filter((x) => x.id !== "muerta"))
    expect([a.estado, a.estadoFecha, a.estadoNota]).toEqual([
      "vendido",
      "2026-03-10",
      "Don <b>Juan</b>",
    ]);
  expect(t.movimientos).toEqual([ingresoDeVenta(v)]);
  expect(t.movimientos[0]).toMatchObject({ monto: 549788 * 3, refId: "v1", origen: "venta" });
});

test("falla a la mitad (un animal ya no está en finca): no cambia nada", async () => {
  const antes = await todo();
  const e = await guardarVenta(venta("v1", ["a1", "muerta", "a3"])).catch((x: unknown) => x);
  expect(e).toBeInstanceOf(AnimalNoDisponible);
  expect((e as AnimalNoDisponible).animalId).toBe("muerta");
  expect(await todo()).toEqual(antes);
});

test("falla a la mitad (un animal que no existe): no cambia nada", async () => {
  const antes = await todo();
  await expect(guardarVenta(venta("v1", ["a1", "borrado"]))).rejects.toBeInstanceOf(
    AnimalNoDisponible,
  );
  expect(await todo()).toEqual(antes);
});

test("falla del motor al guardar el ingreso (después de marcar los animales): no cambia nada", async () => {
  const antes = await todo();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const poner = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    v: unknown,
    k?: IDBValidKey,
  ) {
    if (this.name === "movimientos") throw new DOMException("sin espacio", "QuotaExceededError");
    return poner.call(this, v, k);
  });
  await expect(guardarVenta(venta("v1", ["a1", "a2"]))).rejects.toThrow(/sin espacio/);
  vi.restoreAllMocks();
  expect(await todo()).toEqual(antes);
});

test("un animal que ya está en otra venta no se vuelve a vender (y no cambia nada)", async () => {
  await guardarVenta(venta("v1", ["a1"]));
  // a1 sigue «en finca» a mano en la base (dato raro): igual no entra en otra venta.
  await put("animals", animal("a1"));
  const antes = await todo();
  await expect(guardarVenta(venta("v2", ["a2", "a1"]))).rejects.toBeInstanceOf(AnimalNoDisponible);
  expect(await todo()).toEqual(antes);
});

test("la venta tiene que cuadrar como la exige el respaldo; si no, no llega a la base", async () => {
  const mal = (f: (v: Venta) => void) => {
    const v = venta("v1", ["a1", "a2"]);
    f(v);
    return guardarVenta(v);
  };
  await expect(mal((v) => (v.lineas[0].monto += 1))).rejects.toThrow(/monto/);
  await expect(mal((v) => (v.total += 1))).rejects.toThrow(/total/);
  await expect(mal((v) => (v.movimientoId = "otro"))).rejects.toThrow(/movimientoId/);
  await expect(mal((v) => (v.lineas[1].animalId = "a1"))).rejects.toThrow(/repetido/);
  await expect(mal((v) => (v.lineas = []))).rejects.toThrow(/sin animales/);
  await expect(mal((v) => (v.lineas[0].pesoDecimas = 30001))).rejects.toThrow(/peso/);
  await expect(mal((v) => (v.lineas[0].precioKilo = 1.5))).rejects.toThrow(/precio/);
  expect(() => revisarVenta(venta("v1", ["a1"]))).not.toThrow();
  expect(await filas("ventas")).toEqual([]);
});

test("borrar una venta: los animales vuelven a la finca (sin fecha ni detalle) y se borra su ingreso", async () => {
  await put("movimientos", gastoDeCompra("a1", 300000, "2025-01-01", 1));
  await guardarVenta(venta("v1", ["a1", "a2"]));
  await borrarVenta("v1");
  const t = await todo();
  expect(t.ventas).toEqual([]);
  expect(t.movimientos.map((m) => m.id)).toEqual(["compra_a1"]); // la compra no se toca
  for (const id of ["a1", "a2"]) expect(t.animals.find((a) => a.id === id)).toEqual(animal(id));
});

test("borrar una venta que falla a mitad no cambia nada; una que no existe, tampoco", async () => {
  await guardarVenta(venta("v1", ["a1", "a2"]));
  const antes = await todo();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const borrar = IDBObjectStore.prototype.delete;
  vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementation(function (
    this: IDBObjectStore,
    k: IDBValidKey | IDBKeyRange,
  ) {
    if (this.name === "ventas") throw new DOMException("se cayó", "UnknownError");
    return borrar.call(this, k);
  });
  await expect(borrarVenta("v1")).rejects.toThrow(/se cayó/);
  vi.restoreAllMocks();
  expect(await todo()).toEqual(antes);
  await expect(borrarVenta("no-existe")).rejects.toThrow(/no existe/);
  expect(await todo()).toEqual(antes);
});

test("un animal de una venta que ya no existe se salta al borrar la venta", async () => {
  await guardarVenta(venta("v1", ["a1", "a2"]));
  await put("ventas", venta("v1", ["a1", "a2"])); // misma venta
  const { del } = await import("../src/db/idb");
  await del("animals", "a2");
  await borrarVenta("v1");
  expect((await filas("animals")).map((a) => a.id).sort()).toEqual(["a1", "a3", "muerta"]);
});

test("un animal en una venta no se borra (primero la venta) y no cambia nada", async () => {
  await guardarVenta(venta("v1", ["a1"]));
  await put("photos", {
    id: "p1",
    animalId: "a1",
    fecha: "2026-01-01",
    nota: "",
    thumb: new Blob(["x"]),
    creado: 1,
  });
  const antes = await todo();
  await expect(borrarAnimal("a1")).rejects.toBeInstanceOf(AnimalEnVenta);
  expect(await todo()).toEqual(antes);
  expect((await filas("photos")).length).toBe(1);
});

test("borrar un animal borra su precio de compra, y ningún otro gasto o ingreso", async () => {
  await put("movimientos", gastoDeCompra("a1", 300000, "2025-01-01", 1));
  await put("movimientos", gastoDeCompra("a2", 200000, "2025-01-01", 1));
  await guardarMovimiento({
    id: "m1",
    creado: 1,
    tipo: "gasto",
    fecha: "2026-01-01",
    monto: 5,
    categoriaId: "fija-medicina",
    detalle: "",
    animalId: "",
    origen: "manual",
    refId: "",
  });
  await borrarAnimal("a1");
  expect((await filas("movimientos")).map((m) => m.id).sort()).toEqual(["compra_a2", "m1"]);
});

test("precio de compra al guardar el animal: se crea, cambia, se mueve de fecha y se borra", async () => {
  const a = { ...animal("a1"), origen: "comprado" as const };
  await guardarAnimal(a, [], { compra: gastoDeCompra("a1", 350000, "2025-06-01", 5) });
  expect(await filas("movimientos")).toEqual([gastoDeCompra("a1", 350000, "2025-06-01", 5)]);
  // Otro precio, misma fecha y mismo creado.
  await guardarAnimal(a, [], { compra: gastoDeCompra("a1", 360000, "2025-06-01", 5) });
  // Otra fecha: el gasto se mueve.
  await guardarAnimal(a, [], { compra: gastoDeCompra("a1", 360000, "2025-07-15", 5) });
  expect(await filas("movimientos")).toEqual([gastoDeCompra("a1", 360000, "2025-07-15", 5)]);
  // Vaciado (o pasado a «nacido en finca»): se borra.
  await guardarAnimal({ ...a, origen: "nacido" }, [], { borrarCompra: true });
  expect(await filas("movimientos")).toEqual([]);
  expect((await filas("animals")).find((x) => x.id === "a1")!.origen).toBe("nacido");
});

test("el gasto de compra tiene que ser el del animal y un monto válido; si no, no se guarda nada", async () => {
  const a = animal("a1", { nombre: "cambio" });
  for (const mal of [
    gastoDeCompra("a2", 1000, "2025-01-01", 1), // de otro animal
    { ...gastoDeCompra("a1", 1000, "2025-01-01", 1), monto: 0 },
    { ...gastoDeCompra("a1", 1000, "2025-01-01", 1), monto: 10.5 },
    { ...gastoDeCompra("a1", 1000, "2025-01-01", 1), origen: "manual" as const },
  ])
    await expect(guardarAnimal(a, [], { compra: mal })).rejects.toThrow(/compra inválido/);
  expect(await filas("movimientos")).toEqual([]);
  expect((await filas("animals")).find((x) => x.id === "a1")!.nombre).toBe("");
});

test("un animal en una venta no cambia de estado ni de fecha de salida a mano", async () => {
  await guardarVenta(venta("v1", ["a1"]));
  await loadAll();
  const a = S.animals.find((x) => x.id === "a1")!;
  await expect(guardarAnimal({ ...a, estado: "finca", estadoFecha: "" })).rejects.toBeInstanceOf(
    AnimalEnVenta,
  );
  await expect(guardarAnimal({ ...a, estadoFecha: "2026-01-01" })).rejects.toBeInstanceOf(
    AnimalEnVenta,
  );
  // Lo demás sí se puede editar.
  await guardarAnimal({ ...a, nombre: "Lucera" });
  expect((await filas("animals")).find((x) => x.id === "a1")).toMatchObject({
    nombre: "Lucera",
    estado: "vendido",
  });
});

test("datos sueltos nuevos: compra sin animal, ingreso de venta sin venta y venta sin ingreso; se cuentan y no se tocan", async () => {
  const v = venta("v1", ["a1"]);
  await put("movimientos", gastoDeCompra("borrado", 1000, "2025-01-01", 1));
  await put("movimientos", { ...ingresoDeVenta(venta("vx", ["a2"])) });
  await put("ventas", v); // sin su ingreso
  const h = await contarHuerfanos();
  expect(h.movimientos.map(String).sort((a, b) => a.localeCompare(b))).toEqual([
    "compra_borrado",
    "venta_vx",
  ]);
  expect(h.ventasSinIngreso).toEqual([v]);
  expect(totalHuerfanos(h)).toBe(3);
  expect((await filas("movimientos")).length).toBe(2); // contar no borra
});

test("«Limpiar datos sueltos» borra la compra sin animal y el ingreso sin venta, y rehace el ingreso de la venta", async () => {
  const v = venta("v1", ["a1"]);
  await put("movimientos", gastoDeCompra("borrado", 1000, "2025-01-01", 1));
  await put("movimientos", ingresoDeVenta(venta("vx", ["a2"])));
  await put("ventas", v);
  expect(await limpiarHuerfanos()).toBe(3);
  expect(await filas("movimientos")).toEqual([ingresoDeVenta(v)]);
  expect(await filas("ventas")).toEqual([v]);
  expect(totalHuerfanos(await contarHuerfanos())).toBe(0);
});

test("una venta con su ingreso y una compra de un animal que existe no son datos sueltos", async () => {
  await guardarVenta(venta("v1", ["a1"]));
  await put("movimientos", gastoDeCompra("a2", 1000, "2025-01-01", 1));
  expect(totalHuerfanos(await contarHuerfanos())).toBe(0);
});
