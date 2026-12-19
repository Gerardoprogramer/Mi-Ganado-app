// Respaldo v5 (compras y ventas): validación estricta de las ventas (monto = round(peso × precio),
// total = suma, sin recalcular), de los movimientos ligados (compra_<id> de un animal del archivo,
// venta_<id> de una venta del archivo con su total y su fecha) y del origen de los animales; restaurar
// con ventas (gana la venta, Combinar sin un animal en dos ventas) y que el respaldo siempre salga
// restaurable aunque haya datos sueltos.
import ZIP4 from "./fixtures/respaldo-v4.zip?inline";
import ZIP5 from "./fixtures/respaldo-v5.zip?inline";
import { beforeEach, expect, test } from "vitest";
import { put } from "../src/db/idb";
import { S, loadAll } from "../src/state";
import {
  aplicarRespaldo,
  conflictoVentas,
  leerArchivoRespaldo,
  mensajeConflicto,
  motivoArchivo,
  VentasEnConflicto,
} from "../src/backup/restore";
import { buildBackup } from "../src/backup/export";
import { crearZip } from "../src/backup/zip";
import { validarDatos, validarDatosV5, VERSION_MAX } from "../src/backup/validar";
import { gastoDeCompra, ingresoDeVenta } from "../src/model/ventas";
import { baseNueva, filas } from "./helpers";
import { COMPRADOR, FECHA_VENTA, VENTAS_EJEMPLO } from "./ventas-ejemplo";
import type { Venta } from "../src/model/types";

const miniatura = async (full: Blob) => ({
  full,
  thumb: new Blob(["mini"], { type: "image/jpeg" }),
});
const bytes = (u: string) => {
  const b = atob(u.slice(u.indexOf(",") + 1)),
    a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
};
/** datos.json del fixture v5, sin fotos (las fotos se prueban aparte). */
async function datosV5() {
  const r = await leerArchivoRespaldo(new Blob([bytes(ZIP5)]));
  return {
    app: "mi-ganado",
    version: 5,
    fecha: r.fecha,
    // Sin archivado: así venían (al leerlo se agrega archivado false, como la migración v7).
    potreros: r.potreros.map(({ archivado: _, ...p }) => p),
    animals: r.animals,
    events: r.events,
    reminders: r.reminders,
    categorias: r.categorias,
    movimientos: r.movimientos,
    ventas: r.ventas,
    photos: [],
  } as Record<string, any>; // se rompe a propósito, campo por campo
}
type D = Awaited<ReturnType<typeof datosV5>>;
const rechaza = async (cambio: (d: D) => void, que: RegExp) => {
  const d = await datosV5();
  cambio(d);
  expect(() => validarDatosV5(JSON.parse(JSON.stringify(d)))).toThrow(que);
};
const zipDe = (d: unknown) =>
  crearZip(
    [{ nombre: "datos.json", datos: new TextEncoder().encode(JSON.stringify(d)) }],
    new Date(0),
  );
const venta = (d: D) => d.ventas[0] as Record<string, any>; // se rompe a propósito
const ingreso = (d: D) => d.movimientos.find((m: { id: string }) => m.id === "venta_venta1");
const compra = (d: D) => d.movimientos.find((m: { id: string }) => m.id === "compra_a1");

beforeEach(baseNueva);

test("el fixture v5 pasa la validación tal cual y trae la venta y la compra de ejemplo", async () => {
  const d = await datosV5();
  expect(validarDatosV5(JSON.parse(JSON.stringify(d)))).toEqual(d);
  expect(d.ventas).toEqual(VENTAS_EJEMPLO);
  expect(VERSION_MAX).toBe(6);
  expect(validarDatos(JSON.parse(JSON.stringify(d))).version).toBe(5);
});

test("monto de cada animal = round(peso × precio) al colón; si no cuadra, DANADO sin recalcular", async () => {
  await rechaza((d) => (venta(d).lineas[0].monto = 549787), /lineas\[0\]\.monto: no es el peso/);
  await rechaza((d) => (venta(d).lineas[0].monto = 549787.5), /número inválido/);
  await rechaza((d) => (venta(d).lineas[0].precioKilo = 1216), /no es el peso/);
  await rechaza((d) => (venta(d).lineas[1].pesoDecimas = 3802), /no es el peso/);
});

test("total = suma de los animales; si no, DANADO", async () => {
  await rechaza((d) => (venta(d).total += 1), /total: no es la suma/);
  await rechaza((d) => (venta(d).total = "1043918"), /total: número inválido/);
});

test("peso en décimas de 1 a 3000 kg y precio por kilo enteros; venta con al menos un animal", async () => {
  await rechaza((d) => (venta(d).lineas[0].pesoDecimas = 0), /pesoDecimas/);
  await rechaza((d) => (venta(d).lineas[0].pesoDecimas = 30001), /pesoDecimas/);
  await rechaza((d) => (venta(d).lineas[0].pesoDecimas = 452.5), /pesoDecimas/);
  await rechaza((d) => (venta(d).lineas[0].precioKilo = 0), /precioKilo/);
  await rechaza((d) => (venta(d).lineas[0].precioKilo = Number.NaN), /precioKilo/);
  await rechaza((d) => (venta(d).lineas = []), /venta sin animales/);
  await rechaza((d) => (venta(d).lineas = "x"), /no es una lista/);
});

test("un animal en una sola línea por venta y en una sola venta", async () => {
  await rechaza(
    (d) => (venta(d).lineas[1] = { ...venta(d).lineas[0] }),
    /lineas\[1\]\.animalId: el animal está dos veces/,
  );
  await rechaza((d) => {
    const otra = {
      ...venta(d),
      id: "venta2",
      movimientoId: "venta_venta2",
      lineas: [venta(d).lineas[0]],
      total: venta(d).lineas[0].monto,
    };
    d.ventas.push(otra);
    d.movimientos.push(ingresoDeVenta(otra as Venta));
  }, /el animal a1 está en dos ventas/);
});

test("ventaId, refId y movimientoId se apuntan entre sí", async () => {
  await rechaza(
    (d) => (venta(d).movimientoId = "venta_otra"),
    /movimientoId: no es el de la venta/,
  );
  await rechaza(
    (d) => (d.movimientos = d.movimientos.filter((m: { id: string }) => m.id !== "venta_venta1")),
    /ventas\[0\]: la venta no tiene su ingreso/,
  );
  await rechaza((d) => (ingreso(d).refId = "otra"), /refId: la venta no está/);
  await rechaza((d) => (ingreso(d).id = "venta_x"), /no es el ingreso de la venta/);
  await rechaza((d) => (ingreso(d).monto += 1), /monto: no es el total/);
  await rechaza((d) => (ingreso(d).fecha = "2026-12-11"), /fecha: no es la fecha de la venta/);
  await rechaza((d) => (ingreso(d).categoriaId = "fija-venta-leche"), /Venta de animales/);
  await rechaza((d) => (ingreso(d).animalId = "a1"), /animalId: va vacío/);
});

test("compra_<id> apunta a un animal del archivo, en «Compra de animales»", async () => {
  await rechaza(
    (d) => (d.animals = d.animals.filter((a: { id: string }) => a.id !== "a1")),
    /animalId: el animal no está en el respaldo/,
  );
  await rechaza((d) => (compra(d).id = "compra_a2"), /no es el de la compra del animal/);
  await rechaza((d) => (compra(d).categoriaId = "fija-medicina"), /Compra de animales/);
  await rechaza((d) => (compra(d).tipo = "ingreso"), /otro tipo|Compra de animales/);
  await rechaza((d) => (compra(d).refId = "venta1"), /refId: va vacío/);
  await rechaza((d) => (compra(d).animalId = 5), /animalId/);
});

test("los anotados a mano siguen sin animal, sin referencia y nunca en «Venta de animales»", async () => {
  const m = (d: D) => d.movimientos.find((x: { id: string }) => x.id === "mov1");
  await rechaza((d) => (m(d).animalId = "a1"), /animalId: va vacío/);
  await rechaza((d) => (m(d).refId = "venta1"), /refId: va vacío/);
  await rechaza((d) => {
    m(d).tipo = "ingreso";
    m(d).categoriaId = "fija-venta-animales";
  }, /la pone la app sola/);
  await rechaza((d) => (m(d).origen = "alquiler"), /origen: valor no permitido/);
});

test('el origen del animal: "", comprado o nacido; falta o cualquier otra cosa da DANADO', async () => {
  await rechaza((d) => (d.animals[0].origen = "regalo"), /animals\[0\]\.origen/);
  await rechaza((d) => delete d.animals[0].origen, /animals\[0\]\.origen/);
});

test("comprador y notas de hasta 200 y 2000; campos que no conoce se descartan", async () => {
  await rechaza((d) => (venta(d).comprador = "x".repeat(201)), /comprador/);
  await rechaza((d) => (venta(d).notas = "x".repeat(2001)), /notas/);
  await rechaza((d) => (venta(d).fecha = "2026-02-30"), /fecha inválida/);
  const d = await datosV5();
  venta(d).raro = "<script>";
  venta(d).lineas[0].extra = 1;
  const v = validarDatosV5(JSON.parse(JSON.stringify(d))).ventas[0] as unknown as Record<
    string,
    unknown
  >;
  expect(v.raro).toBeUndefined();
  expect((v.lineas as Record<string, unknown>[])[0].extra).toBeUndefined();
});

test("un archivo con una venta que no cuadra, por el camino del archivo, da DANADO", async () => {
  const d = await datosV5();
  venta(d).lineas[0].monto = 1;
  const e = await leerArchivoRespaldo(new Blob([await zipDe(d)])).catch((x: unknown) => x);
  expect(motivoArchivo(e)).toBe("DANADO");
});

test("Reemplazar con el v5 deja la venta, la compra y los animales vendidos en ella", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP5)])), "rep", miniatura);
  expect(await filas("ventas")).toEqual(VENTAS_EJEMPLO);
  const as = await filas("animals");
  for (const id of ["a1", "a4"])
    expect(as.find((a) => a.id === id)).toMatchObject({
      estado: "vendido",
      estadoFecha: FECHA_VENTA,
      estadoNota: COMPRADOR,
    });
  expect(as.find((a) => a.id === "a1")!.origen).toBe("comprado");
  expect((await filas("movimientos")).map((m) => m.id)).toContain("compra_a1");
});

test("gana la venta: un animal del archivo que dice «en finca» pero está en una venta queda vendido", async () => {
  const d = await datosV5();
  const a4 = d.animals.find((a: { id: string }) => a.id === "a4");
  Object.assign(a4, { estado: "finca", estadoFecha: "", estadoNota: "" });
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([await zipDe(d)])), "rep", miniatura);
  expect((await filas("animals")).find((a) => a.id === "a4")).toMatchObject({
    estado: "vendido",
    estadoFecha: FECHA_VENTA,
    estadoNota: COMPRADOR,
  });
});

test("Combinar: el animal vendido en el celular sigue vendido aunque el archivo lo traiga en finca", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP5)])), "rep", miniatura);
  // Un respaldo v4 (de antes de las ventas) trae a a1 en finca.
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP4)])), "mez", miniatura);
  expect((await filas("animals")).find((a) => a.id === "a1")).toMatchObject({
    estado: "vendido",
    estadoFecha: FECHA_VENTA,
  });
  expect(await filas("ventas")).toEqual(VENTAS_EJEMPLO);
});

test("Combinar el mismo respaldo dos veces no repite la venta ni su ingreso", async () => {
  const r = await leerArchivoRespaldo(new Blob([bytes(ZIP5)]));
  await aplicarRespaldo(r, "rep", miniatura);
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP5)])), "mez", miniatura);
  expect((await filas("ventas")).length).toBe(1);
  expect((await filas("movimientos")).filter((m) => m.origen === "venta").length).toBe(1);
});

test("Combinar con un animal vendido en dos ventas distintas (celular y archivo) no cambia nada", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP5)])), "rep", miniatura);
  // En el celular, otra venta con a1.
  await put("ventas", { ...VENTAS_EJEMPLO[0], id: "otra", movimientoId: "venta_otra" });
  await put(
    "movimientos",
    ingresoDeVenta({ ...VENTAS_EJEMPLO[0], id: "otra", movimientoId: "venta_otra" }),
  );
  await put("ventas", { ...VENTAS_EJEMPLO[0] }); // misma
  const antes = {
    a: await filas("animals"),
    v: await filas("ventas"),
    m: await filas("movimientos"),
  };
  // El archivo trae venta1 con a1; el celular tiene «otra» con a1.
  await loadAll();
  const r = await leerArchivoRespaldo(new Blob([bytes(ZIP5)]));
  // Con «otra» y venta1 en el celular ya hay conflicto entre ellas; para probar el del archivo se quita venta1.
  const { del } = await import("../src/db/idb");
  await del("ventas", "venta1");
  await loadAll();
  const l = conflictoVentas(S.ventas, r.ventas);
  expect(l?.animalId).toBe("a1");
  expect(mensajeConflicto(l!)).toBe(
    "El animal con arete 1234 está vendido en dos ventas distintas: una en este celular y otra en el respaldo. Para combinar, borra primero una de las dos ventas. No se cambió nada. Código: DANADO.",
  );
  const sinVenta1 = {
    a: await filas("animals"),
    v: await filas("ventas"),
    m: await filas("movimientos"),
  };
  const e = await aplicarRespaldo(r, "mez", miniatura).catch((x: unknown) => x);
  expect(e).toBeInstanceOf(VentasEnConflicto);
  expect(motivoArchivo(e)).toBe("DANADO");
  expect({
    a: await filas("animals"),
    v: await filas("ventas"),
    m: await filas("movimientos"),
  }).toEqual(sinVenta1);
  expect(antes.v.length).toBe(2);
  // Reemplazar no tiene ese problema: queda lo del archivo.
  await aplicarRespaldo(r, "rep", miniatura);
  expect(await filas("ventas")).toEqual(VENTAS_EJEMPLO);
});

test("conflicto: sin ventas que se crucen no hay conflicto; la misma venta (mismo id) tampoco", () => {
  expect(conflictoVentas([], VENTAS_EJEMPLO)).toBeNull();
  expect(conflictoVentas(VENTAS_EJEMPLO, VENTAS_EJEMPLO)).toBeNull();
  expect(mensajeConflicto({ animalId: "x9", arete: "", nombre: "Lucera" })).toMatch(
    /^El animal Lucera está vendido/,
  );
});

test("exploit: datos sueltos de ventas y compras no dejan un respaldo sin poder restaurar", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP5)])), "rep", miniatura);
  const { del } = await import("../src/db/idb");
  await del("movimientos", "venta_venta1"); // venta sin su ingreso
  await put("movimientos", gastoDeCompra("borrado", 1000, "2025-01-01", 1)); // compra sin animal
  await put(
    "movimientos",
    ingresoDeVenta({ ...VENTAS_EJEMPLO[0], id: "vx", movimientoId: "venta_vx" }),
  ); // ingreso sin venta
  await loadAll();
  const archivo = await buildBackup(new Date("2026-12-15T12:00:00.000Z"));
  const r = await leerArchivoRespaldo(archivo); // no lanza: se puede restaurar
  expect(r.movimientos.find((m) => m.id === "venta_venta1")).toEqual(
    ingresoDeVenta(VENTAS_EJEMPLO[0]),
  );
  expect(r.movimientos.find((m) => m.id === "rec-compra_borrado")).toMatchObject({
    origen: "manual",
    categoriaId: "fija-compra-animales",
    monto: 1000,
  });
  expect(r.movimientos.find((m) => m.id === "rec-venta_vx")).toMatchObject({
    origen: "manual",
    categoriaId: "fija-otros-ingresos",
  });
});
