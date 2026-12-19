// H1: restaurar por etapas. Las fotos se revisan, se recodifican y se guardan en `etapa` en tandas;
// las tablas reales no se tocan hasta el paso final, que es una sola transacción.
// Si la app se cierra a mitad, al abrir se vacía `etapa` y los datos quedan intactos.
import { beforeEach, expect, test, vi } from "vitest";
import { db, openDB, put, setDB } from "../src/db/idb";
import {
  aplicarRespaldo,
  etapaATablas,
  fotosAEtapa,
  TANDA,
  vaciarEtapa,
  type Respaldo,
} from "../src/backup/restore";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";

const N = 20;
const animal = (id: string): Animal => ({
  id,
  creado: 1,
  portadaId: null,
  arete: id,
  nombre: "",
  areteOficial: "",
  sexo: "H",
  raza: "",
  nacimiento: "",
  madre: "",
  padre: "",
  potreroId: "",
  estado: "finca",
  estadoFecha: "",
  estadoNota: "",
  notas: "",
  origen: "",
});
/** Un respaldo de N fotos que no necesita archivo. */
const respaldo = (): Respaldo => ({
  version: 3,
  fecha: "",
  potreros: [],
  categorias: [],
  movimientos: [],
  ventas: [],
  pagosAlquiler: [],
  animals: [animal("a1")],
  events: [],
  reminders: [],
  photos: Array.from({ length: N }, (_, i) => ({
    id: "f" + String(i).padStart(2, "0"),
    animalId: "a1",
    fecha: "2026-01-01",
    nota: "",
    creado: i,
  })),
  bytesFotos: N * 5,
  leerFoto: async (id) =>
    new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), id], { type: "image/jpeg" }),
});
const miniatura = async (full: Blob) => ({
  full,
  thumb: new Blob(["mini"], { type: "image/jpeg" }),
});
const MIO = animal("mio");
const reales = async () => ({
  animals: (await filas("animals")).map((a) => a.id),
  photos: (await filas("photos")).length,
  full: (await filas("full")).length,
});
const ANTES = { animals: ["mio"], photos: 0, full: 0 };

beforeEach(async () => {
  await baseNueva();
  await put("animals", MIO);
});

test("las fotos pasan a la etapa en tandas, y al final todo junto a las tablas reales", async () => {
  const avance = vi.fn();
  await aplicarRespaldo(respaldo(), "rep", miniatura, avance);
  expect(avance.mock.calls.map((c) => c[0])).toEqual([8, 16, 20]);
  expect(TANDA).toBe(8);
  expect(await reales()).toEqual({ animals: ["a1"], photos: N, full: N });
  expect(await filas("etapa")).toEqual([]);
});

test("mientras se preparan las fotos, las tablas reales no se tocan", async () => {
  const vistos: unknown[] = [];
  let n = 0;
  const procesar = async (b: Blob) => {
    if (++n === 13) vistos.push({ reales: await reales(), etapa: (await filas("etapa")).length });
    return miniatura(b);
  };
  await aplicarRespaldo(respaldo(), "rep", procesar);
  expect(vistos).toEqual([{ reales: ANTES, etapa: 8 }]); // en la foto 13 ya hay una tanda en la etapa
});

test("las fotos se procesan de a una (no se juntan en memoria)", async () => {
  let activas = 0,
    max = 0;
  const procesar = async (b: Blob) => {
    activas++;
    max = Math.max(max, activas);
    await new Promise((r) => setTimeout(r, 1));
    activas--;
    return miniatura(b);
  };
  await aplicarRespaldo(respaldo(), "rep", procesar);
  expect(max).toBe(1);
});

test("exploit: la app se cierra a mitad: al abrir se vacía la etapa y los datos quedan intactos", async () => {
  // Se corta en la foto 13: quedó una tanda en la etapa, y nadie la limpió (la app se cerró).
  let n = 0;
  const seCierra = async (b: Blob) => {
    if (++n === 13) throw new Error("app cerrada");
    return miniatura(b);
  };
  await expect(fotosAEtapa(respaldo(), seCierra)).rejects.toThrow("app cerrada");
  expect((await filas("etapa")).length).toBe(8);
  expect(await reales()).toEqual(ANTES);
  // Se vuelve a abrir la app: nueva conexión y lo que hace main.ts al arrancar.
  db!.close();
  setDB(await openDB());
  await vaciarEtapa();
  expect(await filas("etapa")).toEqual([]);
  expect(await reales()).toEqual(ANTES);
});

test("exploit: si falla una foto a mitad, no cambia nada y la etapa queda vacía", async () => {
  let n = 0;
  const falla = async (b: Blob) => {
    if (++n === 17) throw new Error("foto dañada");
    return miniatura(b);
  };
  await expect(aplicarRespaldo(respaldo(), "rep", falla)).rejects.toThrow("foto dañada");
  expect(await reales()).toEqual(ANTES);
  expect(await filas("etapa")).toEqual([]);
});

test("exploit: si otra ventana vació la etapa, el paso final no deja un respaldo a medias", async () => {
  const r = respaldo();
  await fotosAEtapa(r, miniatura);
  await vaciarEtapa(); // otra pestaña abrió la app y la vació
  await expect(etapaATablas(r, "rep")).rejects.toThrow(/faltan fotos en la etapa: 0 de 20/);
  expect(await reales()).toEqual(ANTES);
});

test("restos de una restauración anterior en la etapa no se cuelan en la nueva", async () => {
  await put("etapa", { id: "viejo", foto: { id: "viejo" } as never, full: new Blob(["x"]) });
  await aplicarRespaldo(respaldo(), "mez", miniatura);
  expect((await filas("photos")).map((p) => p.id)).not.toContain("viejo");
  expect(await filas("etapa")).toEqual([]);
});
