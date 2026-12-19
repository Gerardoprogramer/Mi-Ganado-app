// Respaldo v6 (alquiler de potreros): validación estricta de los potreros (tipo, archivado, datos del
// alquiler) y de los pagos (id = alq_<potrero>_<vence>, vence es fecha de pago de su día, pago y
// gasto se apuntan entre sí, montos enteros dentro de los topes, lo calculado cuadra con el detalle);
// el cambio a «Sin potrero»; restaurar (Reemplazar y Combinar, sin pagos repetidos), el aviso al
// reemplazar con un respaldo de antes, y que el respaldo siempre salga restaurable con datos sueltos.
import ZIP5 from "./fixtures/respaldo-v5.zip?inline";
import ZIP6 from "./fixtures/respaldo-v6.zip?inline";
import { beforeEach, expect, test } from "vitest";
import { del, put } from "../src/db/idb";
import { S, loadAll } from "../src/state";
import {
  aplicarRespaldo,
  AVISO_ANTES_DE_ALQUILERES,
  avisoAlReemplazar,
  leerArchivoRespaldo,
  motivoArchivo,
} from "../src/backup/restore";
import { buildBackup } from "../src/backup/export";
import { crearZip } from "../src/backup/zip";
import { validarDatos, validarDatosV6 } from "../src/backup/validar";
import { gastoDeAlquiler } from "../src/model/alquiler";
import type { PotreroAlquilado } from "../src/model/types";
import { baseNueva, filas } from "./helpers";
import { DETALLE_PAGO, GASTOS_ALQUILER, LOMA, NORTE, PAGOS_EJEMPLO } from "./alquiler-ejemplo";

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
/** datos.json del fixture v6, sin fotos (las fotos se prueban aparte). */
async function datosV6() {
  const r = await leerArchivoRespaldo(new Blob([bytes(ZIP6)]));
  return {
    app: "mi-ganado",
    version: 6,
    fecha: r.fecha,
    potreros: r.potreros,
    animals: r.animals,
    events: r.events,
    reminders: r.reminders,
    categorias: r.categorias,
    movimientos: r.movimientos,
    ventas: r.ventas,
    pagosAlquiler: r.pagosAlquiler,
    photos: [],
  } as Record<string, any>; // se rompe a propósito, campo por campo
}
type D = Awaited<ReturnType<typeof datosV6>>;
const rechaza = async (cambio: (d: D) => void, que: RegExp = /./) => {
  const d = await datosV6();
  cambio(d);
  expect(() => validarDatosV6(JSON.parse(JSON.stringify(d)))).toThrow(que);
};
const zipDe = (d: unknown) =>
  crearZip(
    [{ nombre: "datos.json", datos: new TextEncoder().encode(JSON.stringify(d)) }],
    new Date(0),
  );
const potrero = (d: D, id: string) => d.potreros.find((p: { id: string }) => p.id === id);
const pago = (d: D, potreroId: string) =>
  d.pagosAlquiler.find((p: { potreroId: string }) => p.potreroId === potreroId);
const gasto = (d: D, potreroId: string) =>
  d.movimientos.find((m: { id: string }) => m.id === pago(d, potreroId).id);
/** Cambia el vence de un pago y, con él, su id y el de su gasto (para probar solo el vence). */
function moverVence(d: D, potreroId: string, vence: string) {
  const pg = pago(d, potreroId),
    m = gasto(d, potreroId);
  const id = "alq_" + potreroId + "_" + vence.replaceAll("-", "");
  Object.assign(pg, { vence, id, movimientoId: id });
  Object.assign(m, { id, refId: id });
}

beforeEach(baseNueva);

test("el fixture v6 pasa la validación tal cual: potreros alquilados, archivado, pagos y «Sin potrero»", async () => {
  const d = await datosV6();
  expect(validarDatosV6(JSON.parse(JSON.stringify(d)))).toEqual(d);
  expect(validarDatos(JSON.parse(JSON.stringify(d))).version).toBe(6);
  expect(d.pagosAlquiler).toEqual(PAGOS_EJEMPLO);
  expect(potrero(d, LOMA)).toMatchObject({ archivado: true, tipo: "alquilado", modo: "presentes" });
  expect(potrero(d, NORTE)).toMatchObject({
    archivado: false,
    tipo: "alquilado",
    modo: "prorrateo",
  });
  expect(d.events.find((e: { id: string }) => e.id === "e7")).toMatchObject({
    tipo: "Cambio de potrero",
    potreroId: "",
  });
  expect(gasto(d, NORTE).detalle).toBe(DETALLE_PAGO);
});

test("potreros: tipo, archivado y datos del alquiler, revisados contra sus listas y topes", async () => {
  await rechaza((d) => (potrero(d, NORTE).tipo = "prestado"), /tipo/);
  await rechaza((d) => delete potrero(d, NORTE).archivado, /archivado/);
  await rechaza((d) => (potrero(d, NORTE).archivado = "no"), /archivado/);
  await rechaza((d) => (potrero(d, NORTE).modo = "cabezas"), /modo/);
  await rechaza((d) => (potrero(d, NORTE).tarifa = 0), /tarifa/);
  await rechaza((d) => (potrero(d, NORTE).tarifa = 100_000_001), /tarifa/);
  await rechaza((d) => (potrero(d, NORTE).tarifa = 1500.5), /tarifa/);
  await rechaza((d) => (potrero(d, NORTE).diaPago = 0), /diaPago/);
  await rechaza((d) => (potrero(d, NORTE).diaPago = 32), /diaPago/);
  await rechaza((d) => (potrero(d, NORTE).desde = "1999-12-31"), /desde/);
  await rechaza((d) => (potrero(d, NORTE).desde = ""), /desde/);
  await rechaza((d) => (potrero(d, LOMA).hasta = "2026-01-09"), /hasta/);
  await rechaza((d) => (potrero(d, LOMA).alDiaHasta = "29/01/2026"), /alDiaHasta/);
  // Un propio no trae (ni guarda) datos de alquiler.
  const d = await datosV6();
  const sur = d.potreros.find((p: { nombre: string }) => p.nombre === "Potrero sur");
  sur.tarifa = 5;
  expect(
    validarDatosV6(JSON.parse(JSON.stringify(d))).potreros.find((p) => p.id === sur.id),
  ).toEqual({
    id: sur.id,
    creado: sur.creado,
    nombre: "Potrero sur",
    tipo: "propio",
    archivado: false,
  });
});

test("pago: id = alq_<potrero>_<vence> y vence es una fecha de pago de su día (29 → 28 feb en 2026)", async () => {
  await rechaza((d) => (pago(d, LOMA).id = "alq_" + LOMA + "_20260229"));
  await rechaza((d) => moverVence(d, LOMA, "2026-02-27"), /vence/);
  // El 29 no existe en febrero de 2026: no es fecha válida.
  await rechaza((d) => moverVence(d, LOMA, "2026-02-29"));
  await rechaza((d) => (pago(d, LOMA).vence = "1999-02-28"));
  await rechaza((d) => (pago(d, LOMA).diaPago = 28), /vence|diasPeriodo|periodo/);
});

test("pago y gasto se apuntan entre sí; el gasto va en «Alquiler de potrero» con lo pagado y su fecha", async () => {
  await rechaza(
    (d) =>
      (d.movimientos = d.movimientos.filter((m: { id: string }) => m.id !== pago(d, NORTE).id)),
    /gasto/,
  );
  await rechaza((d) => (pago(d, NORTE).movimientoId = "otro"));
  await rechaza((d) => (gasto(d, NORTE).refId = "alq_x_20261130"), /refId/);
  await rechaza((d) => (gasto(d, NORTE).monto = 14001), /monto/);
  await rechaza((d) => (gasto(d, NORTE).fecha = "2026-12-02"), /fecha/);
  await rechaza((d) => (gasto(d, NORTE).categoriaId = "fija-otros-gastos"), /categoriaId/);
  await rechaza((d) => (gasto(d, NORTE).tipo = "ingreso"));
  await rechaza((d) => (gasto(d, NORTE).animalId = "a1"));
  // Un gasto «alquiler» sin su pago no es restaurable.
  await rechaza((d) => d.pagosAlquiler.splice(d.pagosAlquiler.indexOf(pago(d, NORTE)), 1));
  // Un gasto anotado a mano en «Alquiler de potrero» sí va (no es un pago).
  const d = await datosV6();
  d.movimientos.push({ ...GASTOS_ALQUILER[0], id: "m-alq", origen: "manual", refId: "" });
  expect(() => validarDatosV6(JSON.parse(JSON.stringify(d)))).not.toThrow();
});

test("pago: montos enteros en los topes, modo de su lista, potrero alquilado del archivo, lo calculado cuadra", async () => {
  await rechaza((d) => (pago(d, NORTE).monto = 0));
  await rechaza((d) => (pago(d, NORTE).monto = 14000.5));
  await rechaza((d) => (pago(d, NORTE).modo = "otro"), /modo/);
  await rechaza((d) => (pago(d, NORTE).tarifa = 100_000_001), /tarifa/);
  await rechaza((d) => (pago(d, NORTE).calculado = 14501));
  await rechaza((d) => (pago(d, NORTE).detalle[0].monto = 14501));
  await rechaza((d) => (pago(d, NORTE).detalle[0].dias = 32));
  await rechaza((d) => (pago(d, NORTE).cabezas = 2));
  await rechaza((d) => (pago(d, NORTE).animalDias = 30));
  await rechaza((d) => (pago(d, NORTE).estimado = "no"));
  await rechaza((d) => (pago(d, NORTE).potreroId = "no-esta"));
  // De un potrero propio: no.
  await rechaza((d) => {
    const sur = d.potreros.find((p: { nombre: string }) => p.nombre === "Potrero sur");
    moverVence(d, NORTE, "2026-11-30");
    pago(d, NORTE).potreroId = sur.id;
  });
  // Pagado distinto de lo calculado: sí (lo pagado manda).
  expect(pago(await datosV6(), NORTE)).toMatchObject({ calculado: 14500, monto: 14000 });
});

test("un archivo con un pago que no cuadra, por el camino del archivo, da DANADO", async () => {
  const d = await datosV6();
  pago(d, NORTE).calculado = 1;
  const e = await leerArchivoRespaldo(new Blob([await zipDe(d)])).catch((x: unknown) => x);
  expect(motivoArchivo(e)).toBe("DANADO");
});

test("un v5 llega con cada potrero sin archivar y sin pagos", async () => {
  const r = await leerArchivoRespaldo(new Blob([bytes(ZIP5)]));
  expect(r.version).toBe(5);
  expect(r.pagosAlquiler).toEqual([]);
  for (const p of r.potreros) expect(p).toMatchObject({ tipo: "propio", archivado: false });
});

test("Reemplazar con el v6 deja los potreros alquilados, los pagos y sus gastos", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP6)])), "rep", miniatura);
  expect(await filas("pagosAlquiler")).toEqual(PAGOS_EJEMPLO);
  const ms = await filas("movimientos");
  for (const g of GASTOS_ALQUILER) expect(ms).toContainEqual(g);
  expect((await filas("potreros")).find((p) => p.id === LOMA)!.archivado).toBe(true);
});

test("Combinar el mismo respaldo dos veces no repite pagos ni gastos", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP6)])), "rep", miniatura);
  const r = await aplicarRespaldo(
    await leerArchivoRespaldo(new Blob([bytes(ZIP6)])),
    "mez",
    miniatura,
  );
  expect(r.saltados).toBe(0);
  expect(await filas("pagosAlquiler")).toEqual(PAGOS_EJEMPLO);
  expect((await filas("movimientos")).filter((m) => m.origen === "alquiler")).toHaveLength(2);
});

test("Combinar: un potrero que se junta por nombre con un período ya pagado aquí deja el pago del celular", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP6)])), "rep", miniatura);
  // En el celular, La Loma cobra otra tarifa.
  const lomaCel = (await filas("potreros")).find((p) => p.id === LOMA) as PotreroAlquilado;
  await put("potreros", { ...lomaCel, tarifa: 9999 });
  // El archivo trae «La Loma» con otro id (mismo nombre) y su pago del 28 feb, por otro monto.
  const d = await datosV6();
  const loma = potrero(d, LOMA);
  loma.id = "loma2";
  d.events.find((e: { id: string }) => e.id === "e6").potreroId = "loma2";
  const pg = pago(d, LOMA),
    m = gasto(d, LOMA);
  Object.assign(pg, {
    potreroId: "loma2",
    id: "alq_loma2_20260228",
    movimientoId: "alq_loma2_20260228",
    monto: 5,
  });
  Object.assign(m, { id: "alq_loma2_20260228", refId: "alq_loma2_20260228", monto: 5 });
  const r = await aplicarRespaldo(
    await leerArchivoRespaldo(new Blob([await zipDe(d)])),
    "mez",
    miniatura,
  );
  expect(r.saltados).toBe(1);
  expect(await filas("pagosAlquiler")).toEqual(PAGOS_EJEMPLO);
  const ms = await filas("movimientos");
  expect(ms.filter((x) => x.origen === "alquiler")).toEqual(GASTOS_ALQUILER);
  const ps = await filas("potreros");
  expect(ps.map((p) => p.id)).not.toContain("loma2");
  // Queda el alquiler del celular.
  expect(ps.find((p) => p.id === LOMA)).toMatchObject({ tarifa: 9999 });
  // El registro del archivo pasa al potrero del celular.
  expect((await filas("events")).find((e) => e.id === "e6")!.potreroId).toBe(LOMA);
});

test("Combinar: un período no pagado aquí entra con id nuevo al potrero del celular", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP6)])), "rep", miniatura);
  await del("pagosAlquiler", PAGOS_EJEMPLO.find((x) => x.potreroId === LOMA)!.id);
  await del("movimientos", PAGOS_EJEMPLO.find((x) => x.potreroId === LOMA)!.id);
  const d = await datosV6();
  potrero(d, LOMA).id = "loma2";
  d.events.find((e: { id: string }) => e.id === "e6").potreroId = "loma2";
  const pg = pago(d, LOMA),
    m = gasto(d, LOMA);
  Object.assign(pg, {
    potreroId: "loma2",
    id: "alq_loma2_20260228",
    movimientoId: "alq_loma2_20260228",
  });
  Object.assign(m, { id: "alq_loma2_20260228", refId: "alq_loma2_20260228" });
  const r = await aplicarRespaldo(
    await leerArchivoRespaldo(new Blob([await zipDe(d)])),
    "mez",
    miniatura,
  );
  expect(r.saltados).toBe(0);
  expect(await filas("pagosAlquiler")).toEqual(PAGOS_EJEMPLO);
  expect((await filas("movimientos")).filter((x) => x.origen === "alquiler")).toEqual(
    GASTOS_ALQUILER,
  );
});

test("Reemplazar con un respaldo de antes de los alquileres avisa que se borran alquileres y pagos", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP6)])), "rep", miniatura);
  await loadAll();
  expect(avisoAlReemplazar({ version: 5 }, { ...S, ventas: [], movimientos: [] })).toBe(
    AVISO_ANTES_DE_ALQUILERES,
  );
  expect(AVISO_ANTES_DE_ALQUILERES).toBe(
    "Este respaldo es de antes de los alquileres: si reemplazas, se borran tus alquileres y pagos.",
  );
  // Con potreros alquilados pero sin pagos, también.
  expect(
    avisoAlReemplazar({ version: 5 }, { ...S, ventas: [], movimientos: [], pagosAlquiler: [] }),
  ).toBe(AVISO_ANTES_DE_ALQUILERES);
  expect(avisoAlReemplazar({ version: 6 }, S)).toBeNull();
});

test("exploit: datos sueltos de alquiler no dejan un respaldo sin poder restaurar", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP6)])), "rep", miniatura);
  const norte = PAGOS_EJEMPLO.find((x) => x.potreroId === NORTE)!,
    loma = PAGOS_EJEMPLO.find((x) => x.potreroId === LOMA)!;
  await del("movimientos", norte.id); // pago sin gasto
  await del("potreros", LOMA); // pago de un potrero que ya no está
  // Gasto de alquiler sin su pago.
  await put(
    "movimientos",
    gastoDeAlquiler({ ...norte, id: "alq_x_20261130", movimientoId: "alq_x_20261130" }),
  );
  await loadAll();
  const archivo = await buildBackup(new Date("2026-12-15T12:00:00.000Z"));
  const r = await leerArchivoRespaldo(archivo); // no lanza: se puede restaurar
  expect(r.movimientos.find((m) => m.id === norte.id)).toEqual(gastoDeAlquiler(norte));
  expect(r.movimientos.find((m) => m.id === "rec-alq_x_20261130")).toMatchObject({
    origen: "manual",
    categoriaId: "fija-alquiler",
    refId: "",
  });
  expect(r.pagosAlquiler).toContainEqual(loma);
  expect(r.potreros.find((p) => p.id === LOMA)).toMatchObject({
    nombre: "Potrero recuperado",
    archivado: true,
    tipo: "alquilado",
  });
});
