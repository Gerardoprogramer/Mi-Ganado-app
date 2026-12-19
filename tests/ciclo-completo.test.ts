// Ciclo completo del respaldo con datos de todo tipo (el contenido del fixture v6: animales con fotos,
// registros, recordatorios, potreros propios, alquilados y archivados, pagos de alquiler, gastos e
// ingresos manuales, compras, ventas y categorías propias):
// exportar → borrar todo → restaurar → comparar cada tabla fila por fila (campos en el mismo orden y
// fotos byte a byte). Después, combinar el mismo archivo no duplica nada, y el mismo archivo llamado
// .zip (como los de antes de diciembre de 2026) restaura lo mismo.
import ZIP6 from "./fixtures/respaldo-v6.zip?inline";
import { beforeEach, expect, test } from "vitest";
import { loadAll } from "../src/state";
import { buildBackup } from "../src/backup/export";
import { aplicarRespaldo, leerArchivoRespaldo } from "../src/backup/restore";
import { borrarTodo } from "../src/db/repo";
import { baseNueva, filas } from "./helpers";
import type { Tabla } from "../src/model/types";

const TABLAS = [
  "animals",
  "photos",
  "full",
  "events",
  "reminders",
  "potreros",
  "categorias",
  "movimientos",
  "ventas",
  "pagosAlquiler",
] as const satisfies readonly Tabla[];

// En Node no hay canvas: la foto se deja igual y la miniatura es un Blob fijo (como en backup.test.ts).
const miniatura = async (full: Blob) => ({
  full,
  thumb: new Blob(["mini"], { type: "image/jpeg" }),
});
const deDataURL = (u: string) => {
  const b = atob(u.slice(u.indexOf(",") + 1)),
    a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
};

/** Cada tabla como texto: las filas en orden de clave, los campos en su orden y cada Blob como sus bytes. */
async function foto() {
  const r: Record<string, string> = {};
  for (const t of TABLAS) {
    const fs = [];
    for (const f of await filas(t)) {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(f))
        o[k] = v instanceof Blob ? [v.type, ...new Uint8Array(await v.arrayBuffer())] : v;
      fs.push(o);
    }
    r[t] = JSON.stringify(fs);
  }
  return r;
}
const cuantas = async () =>
  Object.fromEntries(await Promise.all(TABLAS.map(async (t) => [t, (await filas(t)).length])));

beforeEach(baseNueva);

test("exportar → borrar todo → restaurar: cada tabla igual fila por fila; combinar no duplica; .zip igual", async () => {
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([deDataURL(ZIP6)])), "rep", miniatura);
  await loadAll();
  const antes = await foto();
  const n = await cuantas();
  // Hay de todo: si un fixture futuro dejara una tabla vacía, esta prueba no probaría esa tabla.
  for (const t of TABLAS) expect(n[t], t).toBeGreaterThan(0);

  const archivo = await buildBackup(new Date("2026-12-19T12:00:00Z"));
  expect(archivo.name).toMatch(/\.ganado$/);

  await borrarTodo();
  await loadAll();
  for (const t of TABLAS) expect((await filas(t)).length, t).toBe(0);

  await aplicarRespaldo(await leerArchivoRespaldo(archivo), "rep", miniatura);
  await loadAll();
  const despues = await foto();
  for (const t of TABLAS) expect(despues[t], t).toBe(antes[t]);

  // Combinar el mismo archivo encima: nada se repite ni cambia.
  await aplicarRespaldo(await leerArchivoRespaldo(archivo), "mez", miniatura);
  await loadAll();
  expect(await cuantas()).toEqual(n);
  const combinado = await foto();
  for (const t of TABLAS) expect(combinado[t], t).toBe(antes[t]);

  // El mismo contenido con nombre .zip y otro tipo (como llega por WhatsApp o Drive).
  await borrarTodo();
  const zip = new File([archivo], "mi-ganado-respaldo-2026-12-19.zip", { type: "application/zip" });
  await aplicarRespaldo(await leerArchivoRespaldo(zip), "rep", miniatura);
  await loadAll();
  const desdeZip = await foto();
  for (const t of TABLAS) expect(desdeZip[t], t).toBe(antes[t]);
});
