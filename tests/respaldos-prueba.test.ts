// Migración v3 → v4 (y hasta la actual) con los respaldos de prueba grandes de respaldos-prueba/ (fuera de git: pesan
// 1,3 GB). Solo corre en una computadora que los tenga y con RESPALDOS_PRUEBA=1; en el CI se salta.
//   RESPALDOS_PRUEBA=1 NODE_OPTIONS=--max-old-space-size=8192 npx vitest run tests/respaldos-prueba.test.ts
// Para cada archivo: se arma una base v3 (esquema congelado) con sus datos tal como los guardaba la
// app (potrero como texto), la abre la app y se revisa la regla de «no perder nada» fila por fila
// (fotos por tipo, tamaño y CRC). Después se le suman las cuentas de ejemplo, se arma un respaldo
// (v4, el actual), se restaura en una base nueva y tiene que dar las mismas filas. Se anota cuánto
// tardó la migración.
import { describe, expect, test } from "vitest";
import { existsSync, openAsBlob, readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";
import { db, openDB, put, setDB } from "../src/db/idb";
import { loadAll } from "../src/state";
import { CATEGORIAS_EJEMPLO, MOVIMIENTOS_EJEMPLO } from "./cuentas-ejemplo";
import { buildBackup } from "../src/backup/export";
import {
  aplicarRespaldo,
  fotoDeRespaldo,
  leerArchivoRespaldo,
  leerRespaldo,
} from "../src/backup/restore";
import { abrirZip } from "../src/backup/zip";
import { validarDatosV2 } from "../src/backup/validar";
import type { AnimalConTexto, EventoConTexto, Recordatorio } from "../src/model/types";
import {
  abrirCruda,
  crearV3,
  escribir,
  huella,
  leerTodo,
  revisarMigracionV4,
  TABLAS_V3,
} from "./migracion-ayudas";

const CARPETA = "respaldos-prueba/";
const ARCHIVOS = [
  "mi-ganado-respaldo-prueba-chico.json",
  "mi-ganado-respaldo-prueba-mediano.json",
  "mi-ganado-respaldo-prueba-grande.json",
  "mi-ganado-respaldo-prueba-3000.zip",
];
const correr = process.env.RESPALDOS_PRUEBA === "1";
if (!correr)
  console.info(
    "respaldos-prueba: se salta (corre solo con RESPALDOS_PRUEBA=1 y los archivos en respaldos-prueba/)",
  );

interface Datos {
  animals: AnimalConTexto[];
  events: EventoConTexto[];
  reminders: Recordatorio[];
  fotos: {
    meta: { id: string; animalId: string; fecha: string; nota: string; creado: number };
    blob: Blob;
  }[];
}
/** Los datos del archivo tal como estaban en la base v3: potrero como texto, y cada foto como Blob. */
async function leer(nombre: string): Promise<Datos> {
  const ruta = CARPETA + nombre;
  if (nombre.endsWith(".json")) {
    const r = leerRespaldo(readFileSync(ruta, "utf8"));
    return {
      animals: r.animals,
      events: r.events,
      reminders: r.reminders,
      fotos: r.photos.map(({ data, ...meta }) => ({ meta, blob: fotoDeRespaldo(data) })),
    };
  }
  const archivo = await openAsBlob(ruta);
  const entradas = await abrirZip(archivo, {
    nombreValido: () => true,
    maxEntradas: 30000,
    maxTam: () => 64 * 1024 * 1024,
  });
  const datos = validarDatosV2(
    JSON.parse(
      new TextDecoder().decode(await entradas.find((e) => e.nombre === "datos.json")!.leer()),
    ),
  );
  const r = await leerArchivoRespaldo(archivo); // para leer cada foto ya revisada como JPEG
  const fotos = [];
  for (const meta of datos.photos) fotos.push({ meta, blob: await r.leerFoto(meta.id) });
  return { animals: datos.animals, events: datos.events, reminders: datos.reminders, fotos };
}

describe.skipIf(!correr)("respaldos de prueba grandes: migración v3 → v4", () => {
  test.each(ARCHIVOS)(
    "%s migra sin perder nada, y su respaldo actual restaura las mismas filas (con cuentas)",
    async (nombre) => {
      expect(existsSync(CARPETA + nombre), "falta " + CARPETA + nombre).toBe(true);
      db?.close();
      setDB(null);
      globalThis.indexedDB = new IDBFactory();
      const d = await leer(nombre);

      // Base v3 como la de un celular de hoy (la miniatura es la misma foto: la migración no la toca).
      const v3 = await abrirCruda(3, crearV3);
      await escribir(v3, {
        animals: d.animals,
        events: d.events,
        reminders: d.reminders,
        meta: [{ k: "lastBackup", v: "2026-12-01T10:00:00.000Z" }],
      });
      for (let i = 0; i < d.fotos.length; i += 200) {
        const tanda = d.fotos.slice(i, i + 200);
        await escribir(v3, {
          photos: tanda.map((f) => ({ ...f.meta, thumb: f.blob })),
          full: tanda.map((f) => ({ id: f.meta.id, blob: f.blob })),
        });
      }
      const antes = await leerTodo(v3, TABLAS_V3);
      v3.close();

      const t0 = performance.now();
      setDB(await openDB());
      const ms = Math.round(performance.now() - t0);
      const despues = await leerTodo(db!, [...TABLAS_V3, "potreros", "categorias", "movimientos"]);
      expect(despues.categorias.length + despues.movimientos.length, "cuentas vacías").toBe(0);
      console.info(
        nombre +
          ": " +
          d.animals.length +
          " animales, " +
          d.events.length +
          " registros, " +
          d.fotos.length +
          " fotos, " +
          despues.potreros.length +
          " potreros. Migración: " +
          ms +
          " ms (fake-indexeddb en Node).",
      );
      await revisarMigracionV4(antes, despues);

      // Ida y vuelta: respaldo de la base migrada, con cuentas, restaurado en una base nueva.
      for (const c of CATEGORIAS_EJEMPLO) await put("categorias", c);
      for (const m of MOVIMIENTOS_EJEMPLO) await put("movimientos", m);
      await loadAll();
      const archivo = await buildBackup(new Date("2026-12-18T12:00:00.000Z"));
      const r = await leerArchivoRespaldo(archivo);
      expect(r.version).toBe(4);
      db!.close();
      setDB(null);
      globalThis.indexedDB = new IDBFactory();
      setDB(await openDB());
      await aplicarRespaldo(r, "rep", async (full) => ({ full, thumb: full }));
      const vuelta = await leerTodo(db!, [...TABLAS_V3, "potreros", "categorias", "movimientos"]);
      for (const t of ["potreros", "animals", "events", "reminders"])
        expect(vuelta[t], t).toEqual(despues[t]);
      expect(vuelta.categorias).toEqual(CATEGORIAS_EJEMPLO);
      expect(vuelta.movimientos).toEqual(MOVIMIENTOS_EJEMPLO);
      const porId = <T extends Record<string, unknown>>(xs: T[]) =>
        new Map(xs.map((x) => [x.id as string, x]));
      const fotos = porId(despues.photos),
        completas = porId(despues.full);
      expect(vuelta.photos.length).toBe(despues.photos.length);
      for (const p of vuelta.photos) {
        const { thumb: _, ...meta } = p;
        const { thumb: __, ...metaAntes } = fotos.get(p.id as string)!;
        expect(meta).toEqual(metaAntes);
      }
      for (const f of vuelta.full)
        expect(await huella(f.blob)).toBe(await huella(completas.get(f.id as string)!.blob));
    },
    60 * 60 * 1000,
  );
});
