// Formato del respaldo.
// - respaldo-v1.json: respaldo real generado con la app antes de la migración (tag legacy-v1). Se tiene
//   que poder restaurar siempre.
// - respaldo-v2.zip: el mismo contenido en el formato v2 (ZIP "store", potrero como texto), con fecha
//   fija. Ya no se crea, pero se tiene que poder restaurar siempre.
// - respaldo-v3.zip: el mismo contenido en el formato v3 (con la tabla de potreros), de antes de las
//   cuentas. Se tiene que poder restaurar siempre.
// - respaldo-v4.zip: el mismo contenido más las cuentas de tests/cuentas-ejemplo.ts, respaldado con
//   el formato actual (v4). Se compara byte a byte: si esta prueba falla, cambió el formato del archivo.
//   Todos revisados también con el zipfile de Python (testzip sin errores, CRC correctos, sin compresión).
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import ZIP from "./fixtures/respaldo-v2.zip?inline";
import ZIP3 from "./fixtures/respaldo-v3.zip?inline";
import ZIP4 from "./fixtures/respaldo-v4.zip?inline";
import { beforeEach, expect, test } from "vitest";
import { put, getOne } from "../src/db/idb";
import { S, loadAll } from "../src/state";
import { buildBackup, nombreRespaldo } from "../src/backup/export";
import { leerRespaldo, aplicarRespaldo, leerArchivoRespaldo, desdeV1 } from "../src/backup/restore";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";
import { abrirZip } from "../src/backup/zip";
import { CATEGORIAS_EJEMPLO, MOVIMIENTOS_EJEMPLO } from "./cuentas-ejemplo";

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
const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

beforeEach(baseNueva);

test("respaldar da exactamente el ZIP v4 congelado (mismo formato byte a byte)", async () => {
  await conCuentas();
  const archivo = await buildBackup(FECHA);
  expect(await bytes(archivo)).toEqual(bytesFixtureV4());
  expect(archivo.name).toBe(nombreRespaldo());
  expect(archivo.name).toMatch(/^mi-ganado-respaldo-\d{4}-\d{2}-\d{2}\.ganado$/);
  expect(archivo.type).toBe("application/octet-stream");
});

test("los ZIP v2, v3 y v4 traen lo mismo que el JSON v1: mismos datos (con los mismos potreros) y mismas fotos byte a byte", async () => {
  const v1 = desdeV1(leerRespaldo(TEXTO));
  for (const [zip, version] of [
    [bytesFixtureV2(), 2],
    [bytesFixtureV3(), 3],
    [bytesFixtureV4(), 4],
  ] as const) {
    const r = await leerArchivoRespaldo(new Blob([zip]));
    expect(r.version).toBe(version);
    // Los de antes de las cuentas llegan sin categorías ni movimientos; el v4 trae las de ejemplo.
    expect(r.categorias).toEqual(version === 4 ? CATEGORIAS_EJEMPLO : []);
    expect(r.movimientos).toEqual(version === 4 ? MOVIMIENTOS_EJEMPLO : []);
    expect(JSON.stringify([r.potreros, r.animals, r.events, r.reminders])).toBe(
      JSON.stringify([v1.potreros, v1.animals, v1.events, v1.reminders]),
    );
    expect(r.photos).toEqual(v1.photos);
    for (const p of v1.photos)
      expect(await bytes(await r.leerFoto(p.id))).toEqual(await bytes(await v1.leerFoto(p.id)));
  }
  expect(v1.potreros.map((p) => p.nombre)).toEqual(["Potrero norte", "Potrero sur"]);
});

test("restaurar el ZIP v4 y volver a respaldar da el mismo archivo v4", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytesFixtureV4()])), "rep", miniatura);
  await loadAll();
  expect(await bytes(await buildBackup(FECHA))).toEqual(bytesFixtureV4());
});

test("restaurar el ZIP v2 o el v3 y volver a respaldar da un v4 con lo mismo y las cuentas vacías", async () => {
  const v3 = await datosDe(new Blob([bytesFixtureV3()]));
  for (const zip of [bytesFixtureV2(), bytesFixtureV3()]) {
    await baseNueva();
    await aplicarRespaldo(await leerArchivoRespaldo(new Blob([zip])), "rep", miniatura);
    await loadAll();
    const d = await datosDe(await buildBackup(FECHA));
    expect(d).toEqual({ ...v3, version: 4, categorias: [], movimientos: [] });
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
