// Cuentas en la base (src/db/repo.ts y huerfanos.ts): lo que se guarda tiene que poder restaurarse;
// una categoría usada nunca se borra; los movimientos sin categoría son datos sueltos, que solo se
// cuentan y se borran con el botón.
import { beforeEach, expect, test } from "vitest";
import { put } from "../src/db/idb";
import {
  borrarCategoria,
  borrarMovimiento,
  CategoriaEnUso,
  CategoriaRepetida,
  guardarCategoria,
  guardarMovimiento,
} from "../src/db/repo";
import { contarHuerfanos, limpiarHuerfanos, totalHuerfanos } from "../src/db/huerfanos";
import { loadAll, S } from "../src/state";
import { baseNueva, filas } from "./helpers";
import type { Categoria, Movimiento } from "../src/model/types";

const cat = (id: string, nombre: string, tipo: Categoria["tipo"] = "gasto"): Categoria => ({
  id,
  creado: 1,
  nombre,
  tipo,
  archivada: false,
});
const mov = (id: string, categoriaId: string, extra: Partial<Movimiento> = {}): Movimiento => ({
  id,
  creado: 1,
  tipo: "gasto",
  fecha: "2026-03-10",
  monto: 1000,
  categoriaId,
  detalle: "",
  animalId: "",
  origen: "manual",
  refId: "",
  ...extra,
});

beforeEach(async () => {
  await baseNueva();
  await put("categorias", cat("c1", "Combustible"));
  await loadAll();
});

test("guardar y borrar un movimiento", async () => {
  await guardarMovimiento(mov("m1", "fija-transporte"));
  await guardarMovimiento(mov("m2", "c1", { detalle: "Diésel" }));
  expect((await filas("movimientos")).map((m) => m.id)).toEqual(["m1", "m2"]);
  await guardarMovimiento(mov("m2", "c1", { monto: 2500 })); // editar: mismo id
  expect((await filas("movimientos")).find((m) => m.id === "m2")!.monto).toBe(2500);
  await borrarMovimiento("m1");
  expect((await filas("movimientos")).map((m) => m.id)).toEqual(["m2"]);
});

test("no guarda lo que el respaldo no podría restaurar", async () => {
  for (const malo of [
    mov("a", "c1", { monto: 0 }),
    mov("b", "c1", { monto: 1.5 }),
    mov("c", "c1", { monto: 100000000001 }),
    mov("d", "c1", { monto: Number.NaN }),
    mov("e", "no-existe"),
    mov("f", "fija-venta-leche"), // es de ingreso
    mov("g", "fija-venta-animales", { tipo: "ingreso" }), // automática
    mov("h", "c1", { animalId: "a1" }),
    mov("i", "c1", { refId: "x" }),
  ])
    await expect(guardarMovimiento(malo), malo.id).rejects.toThrow();
  expect(await filas("movimientos")).toEqual([]);
});

test("categoría propia: no vacía, no repetida (mayúsculas y tildes no cuentan), nunca con id fija-", async () => {
  await expect(guardarCategoria(cat("c2", "  "))).rejects.toThrow();
  await expect(guardarCategoria(cat("c2", "combustible"))).rejects.toBeInstanceOf(
    CategoriaRepetida,
  );
  await expect(guardarCategoria(cat("c2", "Transporte"))).rejects.toBeInstanceOf(CategoriaRepetida);
  await expect(guardarCategoria(cat("fija-x", "Nueva"))).rejects.toThrow();
  // Con el mismo nombre pero de ingresos sí se puede; y se guarda sin espacios en los bordes.
  await guardarCategoria(cat("c2", " Combustible ", "ingreso"));
  expect((await filas("categorias")).find((c) => c.id === "c2")!.nombre).toBe("Combustible");
  // Renombrar o archivar la misma no choca consigo misma.
  await guardarCategoria({ ...cat("c1", "Combustible"), archivada: true });
  expect((await filas("categorias")).find((c) => c.id === "c1")!.archivada).toBe(true);
});

test("una categoría usada no se borra (se busca en la base, no en la copia en memoria)", async () => {
  await put("movimientos", mov("m1", "c1"));
  S.movimientos = []; // la copia en memoria no sabe del movimiento
  await expect(borrarCategoria("c1")).rejects.toBeInstanceOf(CategoriaEnUso);
  expect((await filas("categorias")).map((c) => c.id)).toEqual(["c1"]);
  await borrarMovimiento("m1");
  await borrarCategoria("c1");
  expect(await filas("categorias")).toEqual([]);
});

test("datos sueltos: un movimiento de una categoría que no existe se cuenta, y solo se borra con el botón", async () => {
  await put("movimientos", mov("bien-fija", "fija-medicina"));
  await put("movimientos", mov("bien-propia", "c1"));
  await put("movimientos", mov("suelto", "ya-no-existe"));
  await put("movimientos", mov("de-animal-borrado", "fija-medicina", { animalId: "borrado" }));
  const h = await contarHuerfanos();
  expect(h.movimientos).toEqual(["suelto"]);
  expect(totalHuerfanos(h)).toBe(1);
  expect((await filas("movimientos")).length).toBe(4); // contar no borra
  expect(await limpiarHuerfanos()).toBe(1);
  expect((await filas("movimientos")).map((m) => m.id).sort()).toEqual([
    "bien-fija",
    "bien-propia",
    "de-animal-borrado",
  ]);
});
