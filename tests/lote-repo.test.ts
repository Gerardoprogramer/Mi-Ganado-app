// «Registrar a varios» en la base (src/db/repo.ts): guardar el grupo es UNA transacción (registros,
// recordatorios y meta "ultimoLote"); si un animal ya no está en finca no queda nada; guardar dos veces
// no repite; deshacer borra lo que sigue igual y deja lo cambiado; el grupo no va en el respaldo y
// restaurar (reemplazar o combinar) o «Borrar todo» quitan la opción de deshacerlo.
import ZIP6 from "./fixtures/respaldo-v6.zip?inline";
import { beforeEach, expect, test } from "vitest";
import { getOne, put } from "../src/db/idb";
import { AnimalNoDisponible, borrarTodo, deshacerLote, guardarLote } from "../src/db/repo";
import { armarLote, borradorLote, type BorradorLote } from "../src/model/lote";
import { aplicarRespaldo, leerArchivoRespaldo } from "../src/backup/restore";
import { buildBackup } from "../src/backup/export";
import { loadAll, S } from "../src/state";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";

const animal = (id: string, o: Partial<Animal> = {}): Animal => ({
  id,
  creado: 1,
  portadaId: null,
  arete: id.toUpperCase(),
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
  ...o,
});
const miniatura = async (full: Blob) => ({ full, thumb: new Blob(["m"], { type: "image/jpeg" }) });
let n = 0;
const nuevoId = () => "x" + ++n;
const borrador = (ids: string[], o: Partial<BorradorLote> = {}): BorradorLote => ({
  ...borradorLote("2026-03-10", ids),
  detalle: "Aftosa",
  recordatorio: "dias",
  dias: "30",
  ...o,
});

beforeEach(async () => {
  await baseNueva();
  for (const id of ["a1", "a2", "a3"]) await put("animals", animal(id));
  await loadAll();
});

test("guardar: un registro y un recordatorio por animal, y el grupo en meta, en una transacción", async () => {
  const l = armarLote(borrador(["a1", "a2", "a3"]), S.animals, 100, nuevoId);
  await guardarLote(l);
  const evs = await filas("events"),
    rems = await filas("reminders");
  expect(evs.map((e) => [e.animalId, e.tipo, e.fecha, e.detalle])).toEqual([
    ["a1", "Vacuna", "2026-03-10", "Aftosa"],
    ["a2", "Vacuna", "2026-03-10", "Aftosa"],
    ["a3", "Vacuna", "2026-03-10", "Aftosa"],
  ]);
  expect(rems.map((r) => [r.animalId, r.fecha, r.texto])).toEqual([
    ["a1", "2026-04-09", "Vacuna: Aftosa (repetir)"],
    ["a2", "2026-04-09", "Vacuna: Aftosa (repetir)"],
    ["a3", "2026-04-09", "Vacuna: Aftosa (repetir)"],
  ]);
  const m = await getOne("meta", "ultimoLote");
  expect(m).toEqual({ k: "ultimoLote", v: l });
  await loadAll();
  expect(S.ultimoLote).toEqual(l);
});

test("si un animal ya no está en finca (o ya no existe), no se guarda nada", async () => {
  const l = armarLote(borrador(["a1", "a2", "a3"]), S.animals, 100, nuevoId);
  await put("animals", animal("a2", { estado: "vendido", estadoFecha: "2026-03-09" }));
  await expect(guardarLote(l)).rejects.toBeInstanceOf(AnimalNoDisponible);
  await expect(guardarLote(l)).rejects.toMatchObject({ animalId: "a2" });
  const sinA3 = armarLote(borrador(["a1", "a3"]), S.animals, 100, nuevoId);
  const db = await import("../src/db/idb");
  await db.del("animals", "a3");
  await expect(guardarLote(sinA3)).rejects.toMatchObject({ animalId: "a3" });
  expect(await filas("events")).toEqual([]);
  expect(await filas("reminders")).toEqual([]);
  expect(await getOne("meta", "ultimoLote")).toBeUndefined();
});

test("un grupo que no cuadra no llega a la base", async () => {
  const l = armarLote(borrador(["a1"]), S.animals, 100, nuevoId);
  await expect(guardarLote({ ...l, tipo: "Peso" })).rejects.toThrow("inválido");
  expect(await filas("events")).toEqual([]);
});

test("guardar dos veces el mismo grupo (doble toque) no repite registros ni recordatorios", async () => {
  const b = borrador(["a1", "a2"]);
  await guardarLote(armarLote(b, S.animals, 100, nuevoId));
  await guardarLote(armarLote(b, S.animals, 100, nuevoId));
  expect(await filas("events")).toHaveLength(2);
  expect(await filas("reminders")).toHaveLength(2);
});

test("deshacer borra lo que sigue igual; lo editado y los recordatorios hechos se quedan", async () => {
  const l = armarLote(borrador(["a1", "a2", "a3"]), S.animals, 100, nuevoId);
  await guardarLote(l);
  // Después de guardar: un registro editado, uno borrado a mano, un recordatorio hecho y otro a mano.
  await put("events", { ...l.eventos[1], detalle: "Aftosa y rabia" });
  const db = await import("../src/db/idb");
  await db.del("events", l.eventos[2].id);
  await put("reminders", { ...l.recordatorios[0], hecho: true, hechoFecha: "2026-03-11" });
  await put("reminders", { ...l.recordatorios[0], id: "mio", texto: "Mío" });
  expect(await deshacerLote()).toEqual({ eventos: 1, recordatorios: 2, entradas: 0 });
  expect((await filas("events")).map((e) => e.detalle)).toEqual(["Aftosa y rabia"]);
  expect((await filas("reminders")).map((r) => r.id).sort()).toEqual(
    [l.recordatorios[0].id, "mio"].sort(),
  );
  expect(await getOne("meta", "ultimoLote")).toBeUndefined();
  await loadAll();
  expect(S.ultimoLote).toBeNull();
});

test("deshacer sin grupo guardado (o con uno que no se entiende) falla sin cambiar nada", async () => {
  await expect(deshacerLote()).rejects.toThrow("no hay grupo");
  await put("meta", { k: "ultimoLote", v: { raro: true } } as never);
  await put("events", {
    id: "e1",
    animalId: "a1",
    tipo: "Nota",
    fecha: "2026-03-10",
    detalle: "x",
    peso: "",
    potreroId: "",
    creado: 1,
  });
  await expect(deshacerLote()).rejects.toThrow("no hay grupo");
  await loadAll();
  expect(S.ultimoLote).toBeNull(); // la forma rara no se carga
  expect(await filas("events")).toHaveLength(1);
});

test("el grupo no va en el respaldo; restaurar (reemplazar o combinar) quita la opción de deshacer", async () => {
  const l = armarLote(borrador(["a1", "a2"]), S.animals, 100, nuevoId);
  await guardarLote(l);
  await loadAll();
  const archivo = await buildBackup(new Date("2026-03-10T12:00:00Z"));
  const datos = (await leerArchivoRespaldo(archivo)) as unknown as Record<string, unknown>;
  expect(Object.keys(datos)).not.toContain("meta");
  expect(JSON.stringify(datos)).not.toContain("ultimoLote");
  for (const modo of ["rep", "mez"]) {
    await put("meta", { k: "ultimoLote", v: l });
    await aplicarRespaldo(await leerArchivoRespaldo(archivo), modo, miniatura);
    expect(await getOne("meta", "ultimoLote")).toBeUndefined();
    // Los registros del grupo siguen (venían en el respaldo), pero ya no se ofrece deshacerlos.
    expect(await filas("events")).toHaveLength(2);
    await loadAll();
    expect(S.ultimoLote).toBeNull();
  }
});

test("restaurar otro respaldo también lo quita", async () => {
  await guardarLote(armarLote(borrador(["a1"]), S.animals, 100, nuevoId));
  const b = atob(ZIP6.slice(ZIP6.indexOf(",") + 1)),
    a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([a])), "mez", miniatura);
  expect(await getOne("meta", "ultimoLote")).toBeUndefined();
});

test("«Borrar todo» también lo quita", async () => {
  await guardarLote(armarLote(borrador(["a1"]), S.animals, 100, nuevoId));
  await borrarTodo();
  expect(await getOne("meta", "ultimoLote")).toBeUndefined();
});

test("pesos distintos: solo los que tienen peso reciben su registro, sin recordatorios; deshacer los borra", async () => {
  const b = borrador(["a1", "a2", "a3"], {
    tipo: "Peso",
    detalle: "",
    pesos: { a1: "452,5", a2: "", a3: "380.0" },
  });
  const l = armarLote(b, S.animals, 100, nuevoId);
  await guardarLote(l);
  expect((await filas("events")).map((e) => [e.animalId, e.tipo, e.peso])).toEqual(
    expect.arrayContaining([
      ["a1", "Peso", "452.5"],
      ["a3", "Peso", "380"],
    ]),
  );
  expect(await filas("events")).toHaveLength(2);
  expect(await filas("reminders")).toEqual([]);
  // Un peso corregido después se queda al deshacer.
  await put("events", { ...l.eventos[1], peso: "381" });
  expect(await deshacerLote()).toEqual({ eventos: 1, recordatorios: 0, entradas: 0 });
  expect((await filas("events")).map((e) => e.peso)).toEqual(["381"]);
});

test("2000 animales: armar el paso de pesos, guardar y deshacer, con tiempo máximo", async () => {
  await baseNueva();
  const muchos = Array.from({ length: 2000 }, (_, i) =>
    animal("m" + i, { arete: String(1000 + i), potreroId: "p1" }),
  );
  const { enTransaccion } = await import("../src/db/idb");
  await enTransaccion(["animals"], (w) => {
    for (const a of muchos) w.put("animals", a);
  });
  await loadAll();
  const { pesosHTML } = await import("../src/views/registrar");
  const b = borrador(
    muchos.map((a) => a.id),
    { tipo: "Peso", detalle: "", pesos: {} },
  );
  muchos.forEach((a, i) => {
    if (i % 10) b.pesos[a.id] = String(300 + (i % 200)) + "," + (i % 10);
  });
  let t = performance.now();
  const html = pesosHTML(b);
  const msHtml = performance.now() - t;
  expect(html.match(/class="r-peso"/g)).toHaveLength(2000);
  expect(msHtml, "armar el texto del paso de pesos").toBeLessThan(300);
  t = performance.now();
  const l = armarLote(b, S.animals, 100, nuevoId);
  await guardarLote(l);
  const msGuardar = performance.now() - t;
  expect(l.eventos).toHaveLength(1800); // 1 de cada 10 quedó vacío
  expect(await filas("events")).toHaveLength(1800);
  expect(msGuardar, "armar y guardar 1800 registros").toBeLessThan(3000);
  t = performance.now();
  expect(await deshacerLote()).toEqual({ eventos: 1800, recordatorios: 0, entradas: 0 });
  expect(performance.now() - t, "deshacer 1800 registros").toBeLessThan(3000);
  expect(await filas("events")).toEqual([]);
});
