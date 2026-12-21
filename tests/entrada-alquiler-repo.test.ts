// Entrada anotada al salir, en la base (src/db/repo.ts): el ejemplo del informe guardado desde la hoja
// de registro (por días ₡9000 / ₡7714 / ₡0; en cabezas presentes ₡9000 / ₡0), un pago ya hecho que no
// cambia (y Cuentas no avisa «daría»), el grupo (la misma entrada que uno por uno, guardar dos veces no
// repite, deshacer borra entradas y salidas juntas, «Algo cambió» entre Revisar y Guardar) y el respaldo
// (las entradas van y vuelven como cualquier registro).
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { enTransaccion, put } from "../src/db/idb";
import {
  AlgoCambio,
  borrarTodo,
  deshacerLote,
  entradaDe,
  guardarLote,
  guardarRegistro,
  pagarAlquiler,
} from "../src/db/repo";
import {
  armarPago,
  calcular,
  contexto,
  dariaHoy,
  datosDe,
  DETALLE_ENTRADA,
  esAlquilado,
  eventoEntrada,
  periodos,
} from "../src/model/alquiler";
import { armarLote, borradorLote, type BorradorLote } from "../src/model/lote";
import { byId } from "../src/model/queries";
import { idDeNombre } from "../src/model/potreros";
import PRUEBA from "./fixtures/prueba-entrada-v1.json";
import { buildBackup } from "../src/backup/export";
import { aplicarRespaldo, leerArchivoRespaldo } from "../src/backup/restore";
import { loadAll, S } from "../src/state";
import { baseNueva, filas, fijarDia } from "./helpers";
import type { Animal, Evento, Potrero, PotreroAlquilado } from "../src/model/types";

const HOY = "2026-06-15";
const animal = (id: string, o: Partial<Animal> = {}): Animal => ({
  id,
  creado: new Date(2026, 0, 1, 12).getTime(),
  portadaId: null,
  arete: id.toUpperCase(),
  nombre: "",
  areteOficial: "",
  sexo: "H",
  raza: "",
  nacimiento: "",
  madre: "",
  padre: "",
  potreroId: "A",
  estado: "finca",
  estadoFecha: "",
  estadoNota: "",
  notas: "",
  origen: "",
  ...o,
});
const alquilado = (id: string, nombre: string, modo: "presentes" | "prorrateo"): Potrero => ({
  id,
  creado: 1,
  nombre,
  tipo: "alquilado",
  archivado: false,
  tarifa: 9000,
  diaPago: 5,
  modo,
  desde: "2026-01-05",
  hasta: "",
  alDiaHasta: "",
});
const cambio = (id: string, animalId: string, fecha: string, potreroId: string): Evento => ({
  id,
  animalId,
  tipo: "Cambio de potrero",
  fecha,
  detalle: "",
  peso: "",
  potreroId,
  creado: 10,
});

/** A alquilado (en el modo dado) con x sin fecha de entrada, y C alquilado por días. */
async function hato(modo: "presentes" | "prorrateo" = "prorrateo", animales = ["x"]) {
  await enTransaccion(["potreros", "animals"], (w) => {
    w.put("potreros", alquilado("A", "La Loma", modo));
    w.put("potreros", alquilado("C", "La Cañada", "prorrateo"));
    for (const id of animales) w.put("animals", animal(id));
  });
  await loadAll();
}
beforeEach(async () => {
  fijarDia(2026, 6, 15);
  await baseNueva();
});
afterEach(() => vi.useRealTimers());

const A = (id = "A") => S.potreros.find((p) => p.id === id) as PotreroAlquilado;
/** Montos de los 3 primeros períodos de A (vencen el 5 feb, el 5 mar y el 5 abr) con el historial de ahora. */
function montosA(id = "A") {
  const it = periodos(A(id), []),
    c = contexto(S.animals, S.events, S.movimientos);
  const r: number[] = [];
  for (let i = 0; i < 3; i++) r.push(calcular(datosDe(A(id), it.next().value), c, HOY).monto);
  return r;
}
/** Como la hoja de registro de la ficha: un cambio nuevo, con la entrada que la hoja muestra. */
async function enLaHoja(animalId: string, fecha: string, destino: string, conEntrada = true) {
  const rec = { ...cambio("sal-" + animalId, animalId, fecha, destino), creado: 20 };
  const x = conEntrada ? entradaDe(byId(animalId), destino, fecha) : null;
  const ent = x
    ? eventoEntrada(animalId, { potreroId: x.potrero.id, fecha: x.fecha }, "ent-" + animalId, 20)
    : null;
  await guardarRegistro(rec, null, undefined, null, ent);
  await loadAll();
}

test("hoja: por días, sale a C el 1 mar → A cobra 9000, 7714 y 0 (sin la entrada, 0, 0 y 0)", async () => {
  await hato();
  expect(montosA()).toEqual([9000, 9000, 9000]);
  await enLaHoja("x", "2026-03-01", "C");
  expect(byId("x")!.potreroId).toBe("C");
  expect(S.events.filter((e) => e.detalle === DETALLE_ENTRADA)).toEqual([
    {
      id: "ent-x",
      animalId: "x",
      tipo: "Cambio de potrero",
      fecha: "2026-01-05",
      detalle: DETALLE_ENTRADA,
      peso: "",
      potreroId: "A",
      creado: 20,
    },
  ]);
  // 5 ene a 5 feb: 31 de 31 días. 5 feb a 1 mar: 24 de 28, 9000 × 24 / 28 = 7714,29 → 7714.
  expect(montosA()).toEqual([9000, 7714, 0]);

  // Lo mismo sin la entrada (como antes del arreglo): A deja de cobrarlo del todo.
  await baseNueva();
  await hato();
  await enLaHoja("x", "2026-03-01", "C", false);
  expect(montosA()).toEqual([0, 0, 0]);
});

test("hoja: cabezas presentes → 9000 (estaba el 5 feb) y 0 (no estaba el 5 mar)", async () => {
  await hato("presentes");
  await enLaHoja("x", "2026-03-01", "C");
  expect(montosA()).toEqual([9000, 0, 0]);
});

test("un pago ya hecho no cambia, y Cuentas no dice «daría»; sin la entrada diría ₡0", async () => {
  await hato();
  const it = periodos(A(), []);
  const per = it.next().value;
  const cobro = calcular(datosDe(A(), per), contexto(S.animals, S.events, []), HOY);
  await pagarAlquiler(armarPago({ potrero: A(), periodo: per, cobro }, 9000, "2026-02-05", 5));
  await loadAll();
  const pagado = await filas("pagosAlquiler");
  const gasto = await filas("movimientos");
  expect(pagado[0]).toMatchObject({ monto: 9000, calculado: 9000 });

  await enLaHoja("x", "2026-03-01", "C");
  expect(await filas("pagosAlquiler")).toEqual(pagado);
  expect(await filas("movimientos")).toEqual(gasto);
  const c = contexto(S.animals, S.events, S.movimientos);
  expect(dariaHoy(pagado[0], A().desde, c, HOY)).toBeNull();
  // El primer período pendiente es el del 5 mar: 7714.
  const pend = periodos(A(), S.pagosAlquiler).find((x) => x.estado === "pendiente")!;
  expect(pend).toMatchObject({ vence: "2026-03-05", estado: "pendiente" });
  expect(calcular(datosDe(A(), pend), c, HOY).monto).toBe(7714);

  // Sin la entrada, el aviso de Cuentas diría «Con el historial de hoy daría ₡0».
  await baseNueva();
  await hato();
  await pagarAlquiler(armarPago({ potrero: A(), periodo: per, cobro }, 9000, "2026-02-05", 5));
  await loadAll();
  await enLaHoja("x", "2026-03-01", "C", false);
  expect(dariaHoy(pagado[0], A().desde, contexto(S.animals, S.events, []), HOY)).toBe(0);
});

// En grupo.

let n = 0;
const nuevoId = () => "g" + ++n;
const datos = () => ({
  events: S.events,
  potreros: S.potreros,
  pagos: S.pagosAlquiler,
  movimientos: S.movimientos,
});
const borrador = (ids: string[], fecha = "2026-03-01"): BorradorLote => ({
  ...borradorLote(fecha, ids),
  tipo: "Cambio de potrero",
  destino: "C",
});
const armar = (b: BorradorLote) => armarLote(b, S.animals, 1000, nuevoId, datos());
const sinIds = (evs: Evento[]) =>
  evs
    .map(({ id: _id, creado: _c, ...e }) => e)
    .sort((x, y) => (x.animalId + x.fecha).localeCompare(y.animalId + y.fecha));

test("grupo: la misma entrada y el mismo cobro que en la hoja, uno por uno", async () => {
  await hato("prorrateo", ["x", "y"]);
  await guardarLote(armar(borrador(["x", "y"])));
  await loadAll();
  const enGrupo = { evs: sinIds(S.events), montos: montosA() };
  // Dos animales: cada uno se redondea por su lado (7714 + 7714).
  expect(enGrupo.montos).toEqual([18000, 15428, 0]);

  await baseNueva();
  await hato("prorrateo", ["x", "y"]);
  await enLaHoja("x", "2026-03-01", "C");
  await enLaHoja("y", "2026-03-01", "C");
  expect({ evs: sinIds(S.events), montos: montosA() }).toEqual(enGrupo);
});

test("grupo: guardar dos veces no repite ninguna entrada", async () => {
  await hato("prorrateo", ["x", "y"]);
  const b = borrador(["x", "y"]);
  const l = armar(b);
  await guardarLote(l);
  await guardarLote(l);
  await guardarLote(armar(b));
  const evs = await filas("events");
  expect(evs).toHaveLength(4);
  expect(evs.filter((e) => e.detalle === DETALLE_ENTRADA).map((e) => e.animalId)).toEqual([
    "x",
    "y",
  ]);
});

test("grupo: deshacer borra entradas y salidas juntas, y vuelve el potrero y el cobro de antes", async () => {
  await hato("prorrateo", ["x", "y"]);
  const antes = { montos: montosA(), potreros: S.animals.map((a) => a.potreroId) };
  await guardarLote(armar(borrador(["x", "y"])));
  await loadAll();
  expect(await deshacerLote()).toEqual({ eventos: 2, recordatorios: 0, entradas: 2 });
  await loadAll();
  expect(await filas("events")).toEqual([]);
  expect({ montos: montosA(), potreros: S.animals.map((a) => a.potreroId) }).toEqual(antes);
});

test("grupo: si la salida se editó, ella y su entrada se quedan; si se editó la entrada, solo ella", async () => {
  await hato("prorrateo", ["x", "y"]);
  const l = armar(borrador(["x", "y"]));
  await guardarLote(l);
  await loadAll();
  // x: su salida se edita (otra nota). y: su entrada se corrige al 20 ene.
  await put("events", { ...l.eventos[0], detalle: "Con el toro" });
  await put("events", { ...l.entradas![1], fecha: "2026-01-20" });
  await loadAll();
  expect(await deshacerLote()).toEqual({ eventos: 1, recordatorios: 0, entradas: 0 });
  await loadAll();
  const evs = await filas("events");
  const orden = (x: string[], y: string[]) => x.join().localeCompare(y.join());
  expect(evs.map((e) => [e.animalId, e.potreroId, e.fecha]).sort(orden)).toEqual([
    ["x", "A", "2026-01-05"],
    ["x", "C", "2026-03-01"],
    ["y", "A", "2026-01-20"],
  ]);
  // x sigue en C (su salida se quedó); y vuelve a A por su historial (la entrada que se quedó).
  expect(byId("x")!.potreroId).toBe("C");
  expect(byId("y")!.potreroId).toBe("A");
});

test("grupo: algo cambió entre Revisar y Guardar → AlgoCambio y no se guarda nada", async () => {
  await hato("prorrateo", ["x", "y"]);
  const l = armar(borrador(["x", "y"]));
  // Mientras tanto, a x se le anota su entrada a A desde su ficha.
  await guardarRegistro(cambio("ya", "x", "2026-01-15", "A"), null);
  const antes = {
    events: await filas("events"),
    animals: await filas("animals"),
    meta: await filas("meta"),
  };
  await expect(guardarLote(l)).rejects.toBeInstanceOf(AlgoCambio);
  expect({
    events: await filas("events"),
    animals: await filas("animals"),
    meta: await filas("meta"),
  }).toEqual(antes);
});

test("grupo: el animal ya no está en ese potrero (se cambió en su ficha) → AlgoCambio", async () => {
  await hato("prorrateo", ["x"]);
  const l = armar(borrador(["x"]));
  await put("potreros", { id: "B", creado: 1, nombre: "B", tipo: "propio", archivado: false });
  await put("animals", animal("x", { potreroId: "B" }));
  await expect(guardarLote(l)).rejects.toBeInstanceOf(AlgoCambio);
  expect(await filas("events")).toEqual([]);
});

test("respaldo: las entradas van y vuelven como cualquier registro, con el mismo cobro", async () => {
  await hato("prorrateo", ["x", "y"]);
  await guardarLote(armar(borrador(["x", "y"])));
  await loadAll();
  const antes = { events: await filas("events"), montos: montosA() };
  const archivo = await buildBackup(new Date("2026-06-15T12:00:00Z"));
  await borrarTodo();
  const mini = async (full: Blob) => ({ full, thumb: new Blob(["m"], { type: "image/jpeg" }) });
  await aplicarRespaldo(await leerArchivoRespaldo(archivo), "rep", mini);
  await loadAll();
  expect({ events: await filas("events"), montos: montosA() }).toEqual(antes);
  // Después de restaurar no se ofrece deshacer (meta no va en el respaldo).
  expect(S.ultimoLote).toBeNull();
  expect(S.potreros.filter(esAlquilado)).toHaveLength(2);
});

test("el respaldo de la prueba manual (tests/fixtures/prueba-entrada-v1.json) da el ejemplo del informe", async () => {
  const mini = async (full: Blob) => ({ full, thumb: new Blob(["m"], { type: "image/jpeg" }) });
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([JSON.stringify(PRUEBA)])), "rep", mini);
  await loadAll();
  // Como en el checklist: La Loma pasa a alquilada por días, ₡9000, día 5, desde el 5 ene.
  const loma = idDeNombre("La Loma");
  await put("potreros", { ...alquilado(loma, "La Loma", "prorrateo") });
  await loadAll();
  expect(S.events).toEqual([]);
  expect(montosA(loma)).toEqual([9000, 9000, 9000]);
  await enLaHoja("e801", "2026-03-01", "");
  expect(montosA(loma)).toEqual([9000, 7714, 0]);
  // Y si La Loma es por cabezas presentes: 9000 (estaba el 5 feb) y 0 (ya no estaba el 5 mar).
  await put("potreros", { ...alquilado(loma, "La Loma", "presentes") });
  await loadAll();
  expect(montosA(loma)).toEqual([9000, 0, 0]);
});

test("2000 animales sin entrada que salen de A: revisar, guardar y deshacer con tiempo máximo", async () => {
  await hato("prorrateo", []);
  await enTransaccion(["animals"], (w) => {
    for (let i = 0; i < 2000; i++) w.put("animals", animal("m" + i));
  });
  await loadAll();
  const b = borrador(S.animals.map((a) => a.id));
  let t = performance.now();
  const l = armar(b);
  expect(performance.now() - t, "armar 2000 cambios con su entrada").toBeLessThan(300);
  expect(l.entradas).toHaveLength(2000);
  t = performance.now();
  await guardarLote(l);
  expect(performance.now() - t, "guardar 2000 cambios y 2000 entradas").toBeLessThan(3000);
  t = performance.now();
  expect(await deshacerLote()).toEqual({ eventos: 2000, recordatorios: 0, entradas: 2000 });
  expect(performance.now() - t, "deshacer 2000 cambios y 2000 entradas").toBeLessThan(3000);
  await loadAll();
  expect(S.events).toHaveLength(0);
  expect(S.animals.every((a) => a.potreroId === "A")).toBe(true);
});
