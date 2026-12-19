// Respaldo v3 (potreros como tabla): validación estricta de lo nuevo, y restaurar con potreros.
// - Cada potreroId es "" o un potrero del mismo archivo; los potreros tienen nombre limpio y tipo conocido.
// - Reemplazar deja exactamente los potreros del archivo; Combinar junta por nombre y no repite.
// - Un respaldo v1 o v2 (potrero como texto) da los mismos potreros que la migración de la base.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import ZIP2 from "./fixtures/respaldo-v2.zip?inline";
import ZIP3 from "./fixtures/respaldo-v3.zip?inline";
import { beforeEach, expect, test } from "vitest";
import { put } from "../src/db/idb";
import { loadAll } from "../src/state";
import { aplicarRespaldo, leerArchivoRespaldo, leerRespaldo } from "../src/backup/restore";
import { motivoArchivo } from "../src/backup/restore";
import { crearZip } from "../src/backup/zip";
import { RespaldoInvalido, validarDatosV3 } from "../src/backup/validar";
import { idDeNombre } from "../src/model/potreros";
import { baseNueva, filas } from "./helpers";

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
/** datos.json del fixture v3. */
async function datosV3() {
  const r = await leerArchivoRespaldo(new Blob([bytes(ZIP3)]));
  return {
    app: "mi-ganado",
    version: 3,
    fecha: r.fecha,
    // Sin archivado: así venían (al leerlo se agrega archivado false, como la migración v7).
    potreros: r.potreros.map(({ archivado: _, ...p }) => p),
    // Así venían en el archivo: sin origen (al leerlo se agrega origen "", como la migración v6).
    animals: r.animals.map(({ origen: _, ...a }) => a),
    events: r.events,
    reminders: r.reminders,
    photos: [],
  } as Record<string, any>; // se rompe a propósito, campo por campo
}
const rechaza = async (cambio: (d: Awaited<ReturnType<typeof datosV3>>) => void, que: RegExp) => {
  const d = await datosV3();
  cambio(d);
  expect(() => validarDatosV3(JSON.parse(JSON.stringify(d)))).toThrow(que);
};

beforeEach(baseNueva);

test("el fixture v3 pasa la validación tal cual", async () => {
  const d = await datosV3();
  expect(validarDatosV3(JSON.parse(JSON.stringify(d)))).toEqual(d);
});

test("un potreroId que no está en el archivo lo rechaza (DANADO), en animales y en registros", async () => {
  await rechaza((d) => (d.animals[0].potreroId = "pt-otro"), /animals\[0\]\.potreroId/);
  await rechaza(
    (d) => ((d.events as Record<string, unknown>[])[2].potreroId = "pt-otro"),
    /events\[2\]\.potreroId/,
  );
  await rechaza((d) => (d.animals[0].potreroId = "<img>"), /id inválido/);
  await rechaza((d) => (d.animals[0].potreroId = 5), /id inválido/);
  // Y por el camino completo del archivo, el código que ve el usuario.
  const d = await datosV3();
  d.animals[0].potreroId = "pt-otro";
  const zip = await crearZip(
    [{ nombre: "datos.json", datos: new TextEncoder().encode(JSON.stringify(d)) }],
    new Date(0),
  );
  const e = await leerArchivoRespaldo(new Blob([zip])).catch((x: unknown) => x);
  expect(e).toBeInstanceOf(RespaldoInvalido);
  expect(motivoArchivo(e)).toBe("DANADO");
});

test("el potrero tiene nombre (sin espacios en los bordes), tipo conocido, id válido y creado", async () => {
  await rechaza((d) => (d.potreros[0].nombre = ""), /potreros\[0\]\.nombre/);
  await rechaza((d) => (d.potreros[0].nombre = " Norte"), /potreros\[0\]\.nombre/);
  await rechaza((d) => (d.potreros[0].nombre = "x".repeat(201)), /potreros\[0\]\.nombre/);
  await rechaza((d) => (d.potreros[0].tipo = "alquilado"), /potreros\[0\]\.tipo/);
  await rechaza((d) => (d.potreros[0].id = "a b"), /potreros\[0\]\.id/);
  await rechaza((d) => (d.potreros[0].creado = "1"), /potreros\[0\]\.creado/);
  await rechaza((d) => (d.potreros[1].id = d.potreros[0].id), /id repetido/);
  await rechaza((d) => delete d.potreros, /potreros: no es una lista/);
});

test("campos que no conoce se descartan (también «__proto__»); dos potreros con el mismo nombre se aceptan", async () => {
  const d = await datosV3();
  const texto = JSON.stringify({
    ...d,
    potreros: [...d.potreros, { ...d.potreros[0], id: "pt-copia" }].map((p, i) =>
      i === 0 ? { ...p, raro: 1 } : p,
    ),
  }).replace('"raro":1', '"raro":1,"__proto__":{"malo":1}');
  const v = validarDatosV3(JSON.parse(texto));
  expect(Object.keys(v.potreros[0])).toEqual(["id", "creado", "nombre", "tipo"]);
  expect(v.potreros.filter((p) => p.nombre === "Potrero norte")).toHaveLength(2);
  expect(({} as Record<string, unknown>).malo).toBeUndefined();
});

test("los respaldos v1 y v2 dan los mismos potreros (ids del nombre) que la migración de la base", async () => {
  const v1 = await leerArchivoRespaldo(new Blob([TEXTO]));
  const v2 = await leerArchivoRespaldo(new Blob([bytes(ZIP2)]));
  for (const r of [v1, v2])
    expect(r.potreros.map((p) => [p.id, p.nombre])).toEqual([
      [idDeNombre("Potrero norte"), "Potrero norte"],
      [idDeNombre("Potrero sur"), "Potrero sur"],
    ]);
});

test("Reemplazar deja exactamente los potreros del archivo", async () => {
  await put("potreros", {
    id: "viejo",
    creado: 1,
    nombre: "Viejo",
    tipo: "propio",
    archivado: false,
  });
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  expect((await filas("potreros")).map((p) => p.nombre).sort()).toEqual([
    "Potrero norte",
    "Potrero sur",
  ]);
});

test("Combinar un respaldo viejo (v2) en un celular ya migrado no repite potreros", async () => {
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP2)])), "mez", miniatura);
  expect((await filas("potreros")).map((p) => p.nombre).sort()).toEqual([
    "Potrero norte",
    "Potrero sur",
  ]);
});

test("Combinar: un potrero del archivo con otro id pero el mismo nombre usa el del celular", async () => {
  await put("potreros", {
    id: "mio",
    creado: 1,
    nombre: "Potrero norte",
    tipo: "propio",
    archivado: false,
  });
  await put("potreros", {
    id: "otro",
    creado: 1,
    nombre: "Quebrada",
    tipo: "propio",
    archivado: false,
  });
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP3)])), "mez", miniatura);
  const ps = await filas("potreros");
  expect(ps.map((p) => p.nombre).sort()).toEqual(["Potrero norte", "Potrero sur", "Quebrada"]);
  const animales = await filas("animals");
  expect(animales.find((a) => a.id === "a1")!.potreroId).toBe("mio");
  expect((await filas("events")).find((e) => e.tipo === "Cambio de potrero")!.potreroId).toBe(
    "mio",
  );
  // Ningún animal ni registro queda apuntando a un potrero que no existe.
  await loadAll();
  const ids = new Set(ps.map((p) => p.id));
  for (const x of [...animales, ...(await filas("events"))])
    expect(x.potreroId === "" || ids.has(x.potreroId)).toBe(true);
});
