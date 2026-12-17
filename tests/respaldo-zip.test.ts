// H1: respaldo v2 en ZIP. Qué archivos se aceptan y qué mensaje ve el usuario si no.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { beforeEach, expect, test } from "vitest";
import { put } from "../src/db/idb";
import { crearZip } from "../src/backup/zip";
import {
  aplicarRespaldo,
  leerArchivoRespaldo,
  leerRespaldo,
  mensajeArchivo,
  NoEsRespaldo,
} from "../src/backup/restore";
import { ArchivoDemasiadoGrande, RespaldoInvalido } from "../src/backup/validar";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";

const v1 = leerRespaldo(TEXTO);
const JPEG = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, n]);
const datos = (cambio: (d: Record<string, unknown>) => void = () => {}) => {
  const d: Record<string, unknown> = {
    app: "mi-ganado",
    version: 2,
    fecha: "2026-12-15T12:00:00.000Z",
    animals: v1.animals,
    events: v1.events,
    reminders: v1.reminders,
    photos: v1.photos.map(({ data: _, ...m }) => m),
  };
  cambio(d);
  return new TextEncoder().encode(JSON.stringify(d));
};
const fotos = (ids = ["p1", "p2", "p3"]) =>
  ids.map((id, i) => ({ nombre: "fotos/" + id + ".jpg", datos: JPEG(i) }));
const zip = (e: { nombre: string; datos: Uint8Array }[]) =>
  crearZip(e, new Date("2026-12-15T12:00:00.000Z"));
const miniatura = async (full: Blob) => ({
  full,
  thumb: new Blob(["mini"], { type: "image/jpeg" }),
});
const MIO = { id: "mio", arete: "propio" } as Animal;

beforeEach(async () => {
  await baseNueva();
  await put("animals", MIO);
});

test("un ZIP de Mi Ganado bien armado se lee y se restaura", async () => {
  const r = await leerArchivoRespaldo(
    await zip([{ nombre: "datos.json", datos: datos() }, ...fotos()]),
  );
  expect(r.bytesFotos).toBe(15);
  await aplicarRespaldo(r, "rep", miniatura);
  expect((await filas("photos")).map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
  expect((await filas("animals")).map((a) => a.id)).toEqual(["a1", "a2", "a3"]);
});

test("el JSON v1 de antes se sigue leyendo", async () => {
  const r = await leerArchivoRespaldo(new Blob([TEXTO]));
  expect(r.version).toBe(1);
  expect(r.photos.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
});

test("exploit: archivo que no es ni ZIP ni JSON: mensaje claro", async () => {
  for (const contenido of [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    new TextEncoder().encode("hola"),
  ]) {
    const e = await leerArchivoRespaldo(new Blob([contenido])).catch((x) => x);
    expect(e).toBeInstanceOf(NoEsRespaldo);
    expect(mensajeArchivo(e, 4)).toMatch(
      /no es un respaldo de Mi Ganado.*\.zip.*No se cambió nada\. Código: NO-ES\.$/,
    );
  }
});

test("exploit: JSON de otra app o ZIP sin datos.json: no es un respaldo de Mi Ganado", async () => {
  await expect(
    leerArchivoRespaldo(new Blob(['{"app":"otra","version":1}'])),
  ).rejects.toBeInstanceOf(NoEsRespaldo);
  await expect(leerArchivoRespaldo(await zip(fotos()))).rejects.toBeInstanceOf(NoEsRespaldo);
});

test("exploit: ZIP de otra cosa (nombres que no son de Mi Ganado): no válido, nada cambia", async () => {
  const e = await leerArchivoRespaldo(
    await zip([
      { nombre: "datos.json", datos: datos() },
      { nombre: "virus.exe", datos: JPEG(1) },
    ]),
  ).catch((x) => x);
  expect(e).toBeInstanceOf(RespaldoInvalido);
  expect(mensajeArchivo(e, 1)).toMatch(
    /no es un respaldo válido de Mi Ganado o está dañado\..*No se cambió nada\. Código: DANADO\.$/,
  );
});

test("exploit: datos.json dice una foto que no está en el ZIP, o sobra una foto", async () => {
  await expect(
    leerArchivoRespaldo(
      await zip([{ nombre: "datos.json", datos: datos() }, ...fotos(["p1", "p2"])]),
    ),
  ).rejects.toThrow(/falta el archivo de la foto p3/);
  await expect(
    leerArchivoRespaldo(
      await zip([{ nombre: "datos.json", datos: datos() }, ...fotos(["p1", "p2", "p3", "p4"])]),
    ),
  ).rejects.toThrow(/no están en datos.json/);
});

test("exploit: datos.json inválido (versión, campos, no JSON, no UTF-8)", async () => {
  const con = async (d: Uint8Array) =>
    leerArchivoRespaldo(await zip([{ nombre: "datos.json", datos: d }, ...fotos()]));
  await expect(
    con(
      datos((d) => {
        d.version = 1;
      }),
    ),
  ).rejects.toThrow(/versión no soportada/);
  await expect(
    con(
      datos((d) => {
        d.animals = { length: "<img>" };
      }),
    ),
  ).rejects.toThrow(/animals/);
  await expect(con(new TextEncoder().encode("{no es json"))).rejects.toThrow(/no es JSON/);
  await expect(con(new Uint8Array([0x7b, 0xff, 0x7d]))).rejects.toThrow(/UTF-8/);
});

test("exploit: una foto del ZIP que no es JPEG no cambia nada", async () => {
  const r = await leerArchivoRespaldo(
    await zip([
      { nombre: "datos.json", datos: datos() },
      ...fotos(["p1", "p2"]),
      { nombre: "fotos/p3.jpg", datos: new TextEncoder().encode("<script>") },
    ]),
  );
  await expect(aplicarRespaldo(r, "rep", miniatura)).rejects.toThrow(/no es un JPEG/);
  expect((await filas("animals")).map((a) => a.id)).toEqual(["mio"]);
  expect(await filas("etapa")).toEqual([]);
});

test("exploit: una foto dañada (CRC) a mitad de restaurar no cambia nada", async () => {
  const b = new Uint8Array(
    await (await zip([{ nombre: "datos.json", datos: datos() }, ...fotos()])).arrayBuffer(),
  );
  const indice = new DataView(b.buffer).getUint32(b.length - 22 + 16, true);
  b[indice - 1] ^= 0xff; // último byte de la última foto (justo antes del índice)
  const r = await leerArchivoRespaldo(new Blob([b]));
  const e = await aplicarRespaldo(r, "rep", miniatura).catch((x) => x);
  expect(e).toBeInstanceOf(RespaldoInvalido);
  expect(String(e.message)).toMatch(/CRC/);
  expect((await filas("animals")).map((a) => a.id)).toEqual(["mio"]);
  expect(await filas("photos")).toEqual([]);
  expect(await filas("etapa")).toEqual([]);
});

test("un ZIP más grande que 4 GiB se rechaza sin leerlo", async () => {
  const falso = {
    size: 2 ** 32 + 1,
    slice: (a?: number) =>
      new Blob([a === 0 ? new Uint8Array([0x50, 0x4b, 0x03, 0x04]) : new Uint8Array(22)]),
    text: async () => "",
  };
  await expect(leerArchivoRespaldo(falso)).rejects.toThrow(/demasiado grande/);
  expect(mensajeArchivo(new ArchivoDemasiadoGrande("x"), 600 * 1048576)).toMatch(/600 MB/);
});
