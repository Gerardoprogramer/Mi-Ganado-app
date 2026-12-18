// Formato del respaldo.
// - respaldo-v1.json: respaldo real generado con la app antes de la migración (tag legacy-v1). Se tiene
//   que poder restaurar siempre.
// - respaldo-v2.zip: el mismo contenido respaldado con el formato actual (ZIP "store"), con fecha fija.
//   Se compara byte a byte: si esta prueba falla, cambió el formato del archivo.
//   Revisado también con el zipfile de Python (testzip sin errores, CRC correctos).
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import ZIP from "./fixtures/respaldo-v2.zip?inline";
import { beforeEach, expect, test } from "vitest";
import { put, getOne } from "../src/db/idb";
import { S, loadAll } from "../src/state";
import { buildBackup, nombreRespaldo } from "../src/backup/export";
import {
  leerRespaldo,
  aplicarRespaldo,
  leerArchivoRespaldo,
  fotoDeRespaldo,
} from "../src/backup/restore";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";

// En Node no hay canvas: la foto se deja igual (sin volver a codificar) y la miniatura es un Blob fijo.
const miniatura = async (full: Blob) => ({
  full,
  thumb: new Blob(["mini"], { type: "image/jpeg" }),
});
const FECHA = new Date("2026-12-15T12:00:00.000Z");
const bytesFixtureV2 = () => {
  const b = atob(ZIP.slice(ZIP.indexOf(",") + 1)),
    a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
};
const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

beforeEach(baseNueva);

test("respaldar da exactamente el ZIP v2 congelado (mismo formato byte a byte)", async () => {
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  await loadAll();
  const archivo = await buildBackup(FECHA);
  expect(await bytes(archivo)).toEqual(bytesFixtureV2());
  expect(archivo.name).toBe(nombreRespaldo());
  expect(archivo.name).toMatch(/^mi-ganado-respaldo-\d{4}-\d{2}-\d{2}\.ganado$/);
  expect(archivo.type).toBe("application/octet-stream");
});

test("el ZIP v2 trae lo mismo que el JSON v1: mismos datos y mismas fotos byte a byte", async () => {
  const v1 = leerRespaldo(TEXTO);
  const v2 = await leerArchivoRespaldo(new Blob([bytesFixtureV2()]));
  expect(v2.version).toBe(2);
  expect(JSON.stringify([v2.animals, v2.events, v2.reminders])).toBe(
    JSON.stringify([v1.animals, v1.events, v1.reminders]),
  );
  expect(v2.photos).toEqual(v1.photos.map(({ data: _, ...m }) => m));
  for (const p of v1.photos)
    expect(await bytes(await v2.leerFoto(p.id))).toEqual(await bytes(fotoDeRespaldo(p.data)));
});

test("restaurar el ZIP y volver a respaldar da el mismo archivo", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytesFixtureV2()])), "rep", miniatura);
  await loadAll();
  expect(await bytes(await buildBackup(FECHA))).toEqual(bytesFixtureV2());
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
