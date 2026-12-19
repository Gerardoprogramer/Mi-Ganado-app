// Formato del respaldo.
// - respaldo-v1.json: respaldo real generado con la app antes de la migración (tag legacy-v1). Se tiene
//   que poder restaurar siempre.
// - respaldo-v2.zip: el mismo contenido en el formato v2 (ZIP "store", potrero como texto), con fecha
//   fija. Ya no se crea, pero se tiene que poder restaurar siempre.
// - respaldo-v3.zip: el mismo contenido en el formato v3 (con la tabla de potreros), de antes de las
//   cuentas. Se tiene que poder restaurar siempre.
// - respaldo-v4.zip: el mismo contenido más las cuentas de tests/cuentas-ejemplo.ts, en el formato v4
//   (de antes de las ventas). Se tiene que poder restaurar siempre.
// - respaldo-v5.zip: lo del v4 más las compras y ventas de tests/ventas-ejemplo.ts, respaldado con el
//   formato v5 (de antes de los alquileres). Se tiene que poder restaurar siempre.
// - respaldo-v6.zip: lo del v5 más los alquileres de tests/alquiler-ejemplo.ts, respaldado con el
//   formato actual (v6). Se compara byte a byte: si esta prueba falla, cambió el formato del archivo.
//   Todos revisados también con el zipfile de Python (testzip sin errores, CRC correctos, sin compresión).
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import ZIP from "./fixtures/respaldo-v2.zip?inline";
import ZIP3 from "./fixtures/respaldo-v3.zip?inline";
import ZIP4 from "./fixtures/respaldo-v4.zip?inline";
import ZIP5 from "./fixtures/respaldo-v5.zip?inline";
import ZIP6 from "./fixtures/respaldo-v6.zip?inline";
import { beforeEach, expect, test } from "vitest";
import { put, getOne } from "../src/db/idb";
import { S, loadAll } from "../src/state";
import { buildBackup, nombreRespaldo } from "../src/backup/export";
import { leerRespaldo, aplicarRespaldo, leerArchivoRespaldo, desdeV1 } from "../src/backup/restore";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";
import { abrirZip } from "../src/backup/zip";
import { CATEGORIAS_EJEMPLO, MOVIMIENTOS_EJEMPLO } from "./cuentas-ejemplo";
import {
  animalesConVentas,
  COMPRAS_EJEMPLO,
  INGRESOS_VENTA,
  VENTAS_EJEMPLO,
} from "./ventas-ejemplo";
import {
  EVENTOS_ALQUILER,
  GASTOS_ALQUILER,
  PAGOS_EJEMPLO,
  potrerosConAlquiler,
} from "./alquiler-ejemplo";

// En Node no hay canvas: la foto se deja igual (sin volver a codificar) y la miniatura es un Blob fijo.
const miniatura = async (full: Blob) => ({
  full,
  thumb: new Blob(["mini"], { type: "image/jpeg" }),
});
const FECHA = new Date("2026-12-15T12:00:00.000Z");
const deDataURL = (u: string) => {
  const b = atob(u.slice(u.indexOf(",") + 1)),
    a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
};
const bytesFixtureV2 = () => deDataURL(ZIP);
const bytesFixtureV3 = () => deDataURL(ZIP3);
const bytesFixtureV4 = () => deDataURL(ZIP4);
const bytesFixtureV5 = () => deDataURL(ZIP5);
const bytesFixtureV6 = () => deDataURL(ZIP6);
/** datos.json de un ZIP, ya leído. */
const datosDe = async (zip: Blob) => {
  const e = (
    await abrirZip(zip, { nombreValido: () => true, maxEntradas: 100, maxTam: () => 1e8 })
  ).find((x) => x.nombre === "datos.json")!;
  return JSON.parse(new TextDecoder().decode(await e.leer())) as Record<string, unknown>;
};
/** El contenido del v1 con las cuentas de ejemplo, en la base. */
async function conCuentas() {
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  for (const c of CATEGORIAS_EJEMPLO) await put("categorias", c);
  for (const m of MOVIMIENTOS_EJEMPLO) await put("movimientos", m);
  await loadAll();
}
/** Lo de conCuentas más las compras y ventas de ejemplo (el contenido del fixture v5). */
async function conVentas() {
  await conCuentas();
  for (const a of animalesConVentas(S.animals)) await put("animals", a);
  for (const m of [...COMPRAS_EJEMPLO, ...INGRESOS_VENTA]) await put("movimientos", m);
  for (const v of VENTAS_EJEMPLO) await put("ventas", v);
  await loadAll();
}
/** Lo de conVentas más los alquileres de ejemplo (el contenido del fixture v6). */
async function conAlquiler() {
  await conVentas();
  for (const p of potrerosConAlquiler(S.potreros)) await put("potreros", p);
  for (const e of EVENTOS_ALQUILER) await put("events", e);
  for (const pg of PAGOS_EJEMPLO) await put("pagosAlquiler", pg);
  for (const m of GASTOS_ALQUILER) await put("movimientos", m);
  await loadAll();
}
/** Los movimientos del fixture v5, en el orden de sus claves (como los lee la base). */
const MOVIMIENTOS_V5 = [...COMPRAS_EJEMPLO, ...MOVIMIENTOS_EJEMPLO, ...INGRESOS_VENTA].sort(
  (a, b) => (a.id < b.id ? -1 : 1),
);
const MOVIMIENTOS_V6 = [...GASTOS_ALQUILER, ...MOVIMIENTOS_V5].sort((a, b) =>
  a.id < b.id ? -1 : 1,
);
const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

beforeEach(baseNueva);

test("respaldar da exactamente el ZIP v6 congelado (mismo formato byte a byte)", async () => {
  await conAlquiler();
  const archivo = await buildBackup(FECHA);
  expect(await bytes(archivo)).toEqual(bytesFixtureV6());
  expect(archivo.name).toBe(nombreRespaldo());
  expect(archivo.name).toMatch(/^mi-ganado-respaldo-\d{4}-\d{2}-\d{2}\.ganado$/);
  expect(archivo.type).toBe("application/octet-stream");
});

test("los ZIP v2 a v6 traen lo mismo que el JSON v1: mismos datos (con los mismos potreros) y mismas fotos byte a byte", async () => {
  const v1 = desdeV1(leerRespaldo(TEXTO));
  for (const [zip, version] of [
    [bytesFixtureV2(), 2],
    [bytesFixtureV3(), 3],
    [bytesFixtureV4(), 4],
    [bytesFixtureV5(), 5],
    [bytesFixtureV6(), 6],
  ] as const) {
    const r = await leerArchivoRespaldo(new Blob([zip]));
    expect(r.version).toBe(version);
    // Los de antes de las cuentas llegan sin categorías ni movimientos; el v4 trae las de ejemplo y
    // el v5, además, las compras y ventas, y el v6 los alquileres. Los de antes del v5, con origen ""
    // en cada animal; los de antes del v6, con cada potrero sin archivar.
    expect(r.categorias).toEqual(version >= 4 ? CATEGORIAS_EJEMPLO : []);
    expect(r.movimientos).toEqual(
      version === 6
        ? MOVIMIENTOS_V6
        : version === 5
          ? MOVIMIENTOS_V5
          : version === 4
            ? MOVIMIENTOS_EJEMPLO
            : [],
    );
    expect(r.ventas).toEqual(version >= 5 ? VENTAS_EJEMPLO : []);
    expect(r.pagosAlquiler).toEqual(version === 6 ? PAGOS_EJEMPLO : []);
    const animals = version >= 5 ? animalesConVentas(v1.animals) : v1.animals;
    const potreros = version === 6 ? potrerosConAlquiler(v1.potreros) : v1.potreros;
    const events = version === 6 ? [...v1.events, ...EVENTOS_ALQUILER] : v1.events;
    expect(JSON.stringify([r.potreros, r.animals, r.events, r.reminders])).toBe(
      JSON.stringify([potreros, animals, events, v1.reminders]),
    );
    expect(r.photos).toEqual(v1.photos);
    for (const p of v1.photos)
      expect(await bytes(await r.leerFoto(p.id))).toEqual(await bytes(await v1.leerFoto(p.id)));
  }
  expect(v1.potreros.map((p) => p.nombre)).toEqual(["Potrero norte", "Potrero sur"]);
});

test("restaurar el ZIP v6 y volver a respaldar da el mismo archivo v6", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytesFixtureV6()])), "rep", miniatura);
  await loadAll();
  expect(await bytes(await buildBackup(FECHA))).toEqual(bytesFixtureV6());
});

test("restaurar el ZIP v2 a v5 y volver a respaldar da un v6 con lo mismo, potreros sin archivar y sin pagos", async () => {
  const v3 = await datosDe(new Blob([bytesFixtureV3()]));
  const v5 = await datosDe(new Blob([bytesFixtureV5()]));
  const animals = (v3.animals as Record<string, unknown>[]).map((a) => ({ ...a, origen: "" }));
  const sinArchivar = (d: Record<string, unknown>) =>
    (d.potreros as Record<string, unknown>[]).map((p) => ({ ...p, archivado: false }));
  for (const [zip, version] of [
    [bytesFixtureV2(), 2],
    [bytesFixtureV3(), 3],
    [bytesFixtureV4(), 4],
    [bytesFixtureV5(), 5],
  ] as const) {
    await baseNueva();
    await aplicarRespaldo(await leerArchivoRespaldo(new Blob([zip])), "rep", miniatura);
    await loadAll();
    const d = await datosDe(await buildBackup(FECHA));
    expect(d).toEqual(
      version === 5
        ? { ...v5, version: 6, potreros: sinArchivar(v5), pagosAlquiler: [] }
        : {
            ...v3,
            version: 6,
            potreros: sinArchivar(v3),
            animals,
            categorias: version === 4 ? CATEGORIAS_EJEMPLO : [],
            movimientos: version === 4 ? MOVIMIENTOS_EJEMPLO : [],
            ventas: [],
            pagosAlquiler: [],
          },
    );
    // El origen va al final de cada animal (migración v6) y archivado al final de cada potrero (v7).
    for (const a of d.animals as Record<string, unknown>[])
      expect(Object.keys(a).at(-1)).toBe("origen");
    for (const p of d.potreros as Record<string, unknown>[])
      expect(Object.keys(p).at(-1)).toBe("archivado");
  }
});

test("restaurar guarda miniatura en photos y foto completa en full con el mismo id", async () => {
  const data = leerRespaldo(TEXTO);
  await aplicarRespaldo(data, "rep", miniatura);
  const fotos = await filas("photos");
  expect(fotos.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
  for (const p of fotos) {
    expect(Object.keys(p)).toEqual(["id", "animalId", "fecha", "nota", "thumb", "creado"]);
    expect(p.thumb.type).toBe("image/jpeg");
    const full = (await getOne("full", p.id))!;
    expect(full.blob.type).toBe("image/jpeg");
    expect(full.blob.size).toBeGreaterThan(0);
  }
});

test("un recordatorio sin hechoFecha se conserva así", async () => {
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  const r3 = (await filas("reminders")).find((r) => r.id === "r3")!;
  expect("hechoFecha" in r3).toBe(false);
});

test("reemplazar borra lo anterior pero no toca meta", async () => {
  await put("animals", { id: "viejo", arete: "1" } as Animal);
  await put("meta", { k: "lastBackup", v: "2026-01-01T00:00:00.000Z" });
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  expect((await filas("animals")).map((a) => a.id)).toEqual(["a1", "a2", "a3"]);
  await loadAll();
  expect(S.lastBackup).toBe("2026-01-01T00:00:00.000Z");
});

test("combinar conserva lo propio y sobrescribe los ids repetidos", async () => {
  await put("animals", { id: "a1", arete: "cambiado" } as Animal);
  await put("animals", { id: "z9", arete: "propio" } as Animal);
  await aplicarRespaldo(leerRespaldo(TEXTO), "mez", miniatura);
  const animales = await filas("animals");
  expect(animales.map((a) => a.id)).toEqual(["a1", "a2", "a3", "z9"]);
  expect(animales[0].arete).toBe("1234");
});

test("rechaza archivos que no son respaldos de Mi Ganado", () => {
  expect(() => leerRespaldo("no es json")).toThrow();
  expect(() => leerRespaldo("{}")).toThrow();
  expect(() => leerRespaldo('{"app":"otra"}')).toThrow();
});
