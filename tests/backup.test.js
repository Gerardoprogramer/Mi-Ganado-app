import { readFileSync } from "node:fs";
import { beforeEach, expect, test } from "vitest";
import { put, getOne } from "../src/db/idb.js";
import { S, loadAll } from "../src/state.js";
import { buildBackup } from "../src/backup/export.js";
import { leerRespaldo, aplicarRespaldo } from "../src/backup/restore.js";
import { baseNueva, filas } from "./helpers.js";

// Respaldo real generado con la app antes de la migración (tag legacy-v1).
const TEXTO = readFileSync(new URL("./fixtures/respaldo-v1.json", import.meta.url), "utf8");
// En Node no hay canvas: la miniatura se reemplaza por un Blob fijo.
const miniatura = async () => new Blob(["mini"], { type: "image/jpeg" });
const sinFecha = ({ fecha, ...resto }) => resto;

beforeEach(baseNueva);

test("restaurar y volver a respaldar da exactamente el mismo contenido", async () => {
  const original = leerRespaldo(TEXTO);
  await aplicarRespaldo(original, "rep", miniatura);
  await loadAll();
  const archivo = await buildBackup();
  const nuevo = JSON.parse(await archivo.text());

  expect(nuevo.fecha).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  // Mismo texto JSON: mismos campos, mismo orden y mismas fotos byte a byte.
  expect(JSON.stringify(sinFecha(nuevo))).toBe(JSON.stringify(sinFecha(original)));
  expect(archivo.name).toMatch(/^mi-ganado-respaldo-\d{4}-\d{2}-\d{2}\.json$/);
  expect(archivo.type).toBe("application/json");
});

test("restaurar guarda miniatura en photos y foto completa en full con el mismo id", async () => {
  const data = leerRespaldo(TEXTO);
  await aplicarRespaldo(data, "rep", miniatura);
  const fotos = await filas("photos");
  expect(fotos.map(p => p.id)).toEqual(["p1", "p2", "p3"]);
  for (const p of fotos) {
    expect(Object.keys(p)).toEqual(["id", "animalId", "fecha", "nota", "thumb", "creado"]);
    expect(p.thumb.type).toBe("image/jpeg");
    const full = await getOne("full", p.id);
    expect(full.blob.type).toBe("image/jpeg");
    expect(full.blob.size).toBeGreaterThan(0);
  }
});

test("un recordatorio sin hechoFecha se conserva así", async () => {
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  const r3 = (await filas("reminders")).find(r => r.id === "r3");
  expect("hechoFecha" in r3).toBe(false);
});

test("reemplazar borra lo anterior pero no toca meta", async () => {
  await put("animals", { id: "viejo", arete: "1" });
  await put("meta", { k: "lastBackup", v: "2026-01-01T00:00:00.000Z" });
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  expect((await filas("animals")).map(a => a.id)).toEqual(["a1", "a2", "a3"]);
  await loadAll();
  expect(S.lastBackup).toBe("2026-01-01T00:00:00.000Z");
});

test("combinar conserva lo propio y sobrescribe los ids repetidos", async () => {
  await put("animals", { id: "a1", arete: "cambiado" });
  await put("animals", { id: "z9", arete: "propio" });
  await aplicarRespaldo(leerRespaldo(TEXTO), "mez", miniatura);
  const animales = await filas("animals");
  expect(animales.map(a => a.id)).toEqual(["a1", "a2", "a3", "z9"]);
  expect(animales[0].arete).toBe("1234");
});

test("rechaza archivos que no son respaldos de Mi Ganado", () => {
  expect(() => leerRespaldo("no es json")).toThrow();
  expect(() => leerRespaldo("{}")).toThrow();
  expect(() => leerRespaldo('{"app":"otra"}')).toThrow();
});
