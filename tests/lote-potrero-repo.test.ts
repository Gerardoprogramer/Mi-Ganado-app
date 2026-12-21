// Cambio de potrero en grupo, en la base (src/db/repo.ts): una sola transacción (registros, potrero de
// destino y potrero de cada animal según su historial), el MISMO cobro de alquiler que hacerlo animal
// por animal (por cabezas presentes y por días), animales sin fecha de entrada, fecha anterior a otro
// cambio, ida y vuelta el mismo día, destino archivado, y deshacer que devuelve el potrero y el cobro.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { enTransaccion, put } from "../src/db/idb";
import {
  AnimalNoDisponible,
  deshacerLote,
  entradaDe,
  guardarLote,
  guardarRegistro,
} from "../src/db/repo";
import { byId } from "../src/model/queries";
import {
  armarLote,
  borradorLote,
  POTRERO_ESCRITO,
  revisarCambio,
  type BorradorLote,
} from "../src/model/lote";
import {
  calcular,
  contexto,
  datosDe,
  DETALLE_ENTRADA,
  esAlquilado,
  eventoEntrada,
  periodos,
} from "../src/model/alquiler";
import { loadAll, S } from "../src/state";
import { baseNueva, filas, fijarDia } from "./helpers";
import type { Animal, Evento, Potrero, UltimoLote } from "../src/model/types";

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
  potreroId: "",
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
let n = 0;
const nuevoId = () => "x" + ++n;
const datos = () => ({
  events: S.events,
  potreros: S.potreros,
  pagos: S.pagosAlquiler,
  movimientos: S.movimientos,
});
const borrador = (ids: string[], o: Partial<BorradorLote> = {}): BorradorLote => ({
  ...borradorLote("2026-02-20", ids),
  tipo: "Cambio de potrero",
  destino: "C",
  ...o,
});
const armar = (b: BorradorLote) => armarLote(b, S.animals, 1000, nuevoId, datos());

/** El cobro de cada período de los potreros alquilados hasta HOY, con el historial de ahora. */
function cobros() {
  const c = contexto(S.animals, S.events, S.movimientos);
  return S.potreros.filter(esAlquilado).flatMap((p) => {
    const r = [];
    for (const per of periodos(p, S.pagosAlquiler)) {
      if (per.vence > HOY) break;
      const x = calcular(datosDe(p, per), c, HOY);
      r.push({
        potrero: p.id,
        vence: per.vence,
        monto: x.monto,
        cabezas: x.cabezas,
        detalle: x.detalle,
      });
    }
    return r;
  });
}
const potrerosDeAnimales = () =>
  Object.fromEntries(S.animals.map((a) => [a.id, a.potreroId] as const));

/**
 * A y C alquilados (A por cabezas presentes, C por días), B propio:
 * - a1 entró a A el 10 ene; a2 está en A sin fecha de entrada (sin ningún cambio);
 * - b1 entró a B el 15 ene; s1 no tiene potrero;
 * - a4 entró a A el 10 ene y tiene un cambio a B el 1 mar (después de la fecha del grupo).
 */
async function hato() {
  await enTransaccion(["potreros", "animals", "events"], (w) => {
    w.put("potreros", alquilado("A", "La Loma", "presentes"));
    w.put("potreros", { id: "B", creado: 1, nombre: "El Bajo", tipo: "propio", archivado: false });
    w.put("potreros", alquilado("C", "La Cañada", "prorrateo"));
    w.put("animals", animal("a1", { potreroId: "A" }));
    w.put("animals", animal("a2", { potreroId: "A" }));
    w.put("animals", animal("b1", { potreroId: "B" }));
    w.put("animals", animal("s1"));
    w.put("animals", animal("a4", { potreroId: "B" }));
    w.put("events", cambio("e-a1", "a1", "2026-01-10", "A"));
    w.put("events", cambio("e-b1", "b1", "2026-01-15", "B"));
    w.put("events", cambio("e-a4", "a4", "2026-01-10", "A"));
    w.put("events", cambio("e-a4b", "a4", "2026-03-01", "B"));
  });
  await loadAll();
}

beforeEach(async () => {
  fijarDia(2026, 6, 15);
  await baseNueva();
  await hato();
});
afterEach(() => vi.useRealTimers());

/**
 * Guarda los mismos registros uno por uno, como en la hoja de registro de cada ficha: con la entrada
 * anotada al salir que la hoja calcula para ese animal (`entradaDe`), si hace falta.
 */
async function animalPorAnimal(l: UltimoLote) {
  if (l.potrero) await put("potreros", l.potrero);
  await loadAll();
  for (const e of l.eventos) {
    const x = entradaDe(byId(e.animalId), e.potreroId, e.fecha);
    const ent = x
      ? eventoEntrada(
          e.animalId,
          { potreroId: x.potrero.id, fecha: x.fecha },
          "uno-" + e.id,
          e.creado,
        )
      : null;
    await guardarRegistro(e, null, undefined, null, ent);
    await loadAll();
  }
}

test("guardar: un cambio por animal y el potrero de cada uno según su historial, en una transacción", async () => {
  const l = armar(borrador(["a1", "a2", "b1", "s1", "a4"]));
  await guardarLote(l);
  await loadAll();
  const salidas = S.events.filter((e) => e.creado === 1000 && e.detalle !== DETALLE_ENTRADA);
  expect(salidas.map((e) => [e.animalId, e.potreroId])).toEqual([
    ["a1", "C"],
    ["a2", "C"],
    ["b1", "C"],
    ["s1", "C"],
    ["a4", "C"],
  ]);
  // a2 estaba en A (alquilado) sin fecha de entrada: se le anota la entrada desde el «desde» de A.
  expect(S.events.filter((e) => e.detalle === DETALLE_ENTRADA)).toEqual([
    {
      id: l.entradas![0].id,
      animalId: "a2",
      tipo: "Cambio de potrero",
      fecha: "2026-01-05",
      detalle: DETALLE_ENTRADA,
      peso: "",
      potreroId: "A",
      creado: 1000,
    },
  ]);
  // a4 tiene un cambio a B el 1 mar (después del 20 feb): sigue en B.
  expect(potrerosDeAnimales()).toEqual({ a1: "C", a2: "C", b1: "C", s1: "C", a4: "B" });
  expect(S.ultimoLote).toEqual(l);
});

test("el mismo cobro de alquiler que hacerlo animal por animal (cabezas presentes y por días)", async () => {
  const l = armar(borrador(["a1", "a2", "b1", "s1", "a4"]));
  await guardarLote(l);
  await loadAll();
  const enGrupo = { cobros: cobros(), potreros: potrerosDeAnimales() };
  expect(enGrupo.cobros.some((c) => c.potrero === "A" && c.cabezas > 0)).toBe(true);
  expect(enGrupo.cobros.some((c) => c.potrero === "C" && c.cabezas > 0)).toBe(true);

  await baseNueva();
  await hato();
  await animalPorAnimal(l);
  expect({ cobros: cobros(), potreros: potrerosDeAnimales() }).toEqual(enGrupo);
});

test("sin fecha de entrada: a2 cuenta en A hasta el cambio y en C desde ese día, igual que uno por uno", async () => {
  const l = armar(borrador(["a2"]));
  await guardarLote(l);
  await loadAll();
  const enGrupo = cobros();
  const deA2 = (pot: string) =>
    enGrupo
      .filter((c) => c.potrero === pot)
      .flatMap((c) => c.detalle.filter((d) => d.animalId === "a2"));
  // En C, por días: del 20 feb al 5 mar son 13 días de un período de 28.
  expect(deA2("C")[0]).toEqual({ animalId: "a2", dias: 13, monto: Math.round((9000 * 13) / 28) });
  await baseNueva();
  await hato();
  await animalPorAnimal(l);
  expect(cobros()).toEqual(enGrupo);
});

test("fecha anterior a otro cambio: el animal sigue en el potrero del cambio posterior", async () => {
  const l = armar(borrador(["a4"]));
  await guardarLote(l);
  await loadAll();
  expect(potrerosDeAnimales().a4).toBe("B");
  const enGrupo = cobros();
  await baseNueva();
  await hato();
  await animalPorAnimal(l);
  expect(cobros()).toEqual(enGrupo);
  expect(potrerosDeAnimales().a4).toBe("B");
});

test("de A a B y de B a A el mismo día: B suma 0 y el cobro es el de uno por uno", async () => {
  await put("events", cambio("e-ida", "a1", "2026-02-20", "B"));
  await put("animals", animal("a1", { potreroId: "B" }));
  await loadAll();
  const b = borrador(["a1"], { destino: "A" });
  expect(revisarCambio(b, S.animals, datos(), 1000, nuevoId)!.mueven).toEqual(["a1"]);
  const l = armar(b);
  await guardarLote(l);
  await loadAll();
  expect(potrerosDeAnimales().a1).toBe("A");
  const enGrupo = cobros();
  await baseNueva();
  await hato();
  await put("events", cambio("e-ida", "a1", "2026-02-20", "B"));
  await put("animals", animal("a1", { potreroId: "B" }));
  await animalPorAnimal(l);
  expect(cobros()).toEqual(enGrupo);
});

test("destino archivado escrito a mano: vuelve a usarse, en la misma transacción", async () => {
  await put("potreros", {
    id: "V",
    creado: 0,
    nombre: "Potrero Viejo",
    tipo: "propio",
    archivado: true,
  });
  await loadAll();
  const l = armar(
    borrador(["a1", "a2"], { destino: POTRERO_ESCRITO, potreroTexto: "potrero viejo" }),
  );
  expect(l.potrero).toMatchObject({ id: "V", archivado: false });
  await guardarLote(l);
  const p = (await filas("potreros")).find((x) => x.id === "V")!;
  expect(p.archivado).toBe(false);
  await loadAll();
  expect(potrerosDeAnimales()).toMatchObject({ a1: "V", a2: "V" });
});

test("un potrero nuevo se crea una vez aunque se guarde dos veces (doble toque)", async () => {
  const b = borrador(["a1", "a2"], { destino: POTRERO_ESCRITO, potreroTexto: "Potrero Norte" });
  const l = armar(b);
  await guardarLote(l);
  await guardarLote(armar(b));
  const ps = (await filas("potreros")).filter((p) => p.nombre === "Potrero Norte");
  expect(ps).toHaveLength(1);
  expect((await filas("events")).filter((e) => e.potreroId === ps[0].id)).toHaveLength(2);
});

test("si un animal ya no está en finca, no se guarda nada (ni el potrero nuevo ni los potreros)", async () => {
  const l = armar(
    borrador(["a1", "a2"], { destino: POTRERO_ESCRITO, potreroTexto: "Potrero Norte" }),
  );
  await put(
    "animals",
    animal("a2", { potreroId: "A", estado: "vendido", estadoFecha: "2026-02-21" }),
  );
  const antes = {
    events: await filas("events"),
    potreros: await filas("potreros"),
    animals: await filas("animals"),
  };
  await expect(guardarLote(l)).rejects.toBeInstanceOf(AnimalNoDisponible);
  expect({
    events: await filas("events"),
    potreros: await filas("potreros"),
    animals: await filas("animals"),
  }).toEqual(antes);
});

test("deshacer devuelve el potrero de cada animal y el cobro de antes; lo editado se queda", async () => {
  const antes = { cobros: cobros(), potreros: potrerosDeAnimales() };
  const l = armar(borrador(["a1", "a2", "b1", "s1", "a4"]));
  await guardarLote(l);
  await loadAll();
  // b1: su cambio se edita después (otra nota): se queda, y b1 sigue en C.
  const eb1 = S.events.find((e) => e.id === l.eventos[2].id)!;
  await put("events", { ...eb1, detalle: "Con el toro" });
  await loadAll();
  const r = await deshacerLote();
  expect(r).toEqual({ eventos: 4, recordatorios: 0, entradas: 1 });
  await loadAll();
  // a2 y s1 no tienen otro cambio: vuelven al potrero que tenían (A y ninguno).
  expect(potrerosDeAnimales()).toEqual({ ...antes.potreros, b1: "C" });
  expect(S.ultimoLote).toBeNull();
  // Sin b1, el cobro es el de antes.
  const sinB1 = (cs: ReturnType<typeof cobros>) =>
    cs
      .map((c) => ({ ...c, detalle: c.detalle.filter((d) => d.animalId !== "b1") }))
      .map(({ potrero, vence, detalle }) => ({ potrero, vence, detalle }));
  expect(sinB1(cobros())).toEqual(sinB1(antes.cobros));
});

test("deshacer sin cambios después: el cobro y los potreros quedan exactamente como antes", async () => {
  const antes = { cobros: cobros(), potreros: potrerosDeAnimales() };
  await guardarLote(armar(borrador(["a1", "a2", "b1", "s1", "a4"])));
  await loadAll();
  await deshacerLote();
  await loadAll();
  expect({ cobros: cobros(), potreros: potrerosDeAnimales() }).toEqual(antes);
});

test("2000 animales: revisar, guardar y deshacer un cambio de potrero, con tiempo máximo", async () => {
  await enTransaccion(["animals"], (w) => {
    for (let i = 0; i < 2000; i++) w.put("animals", animal("m" + i, { potreroId: "A" }));
  });
  await loadAll();
  const b = borrador(S.animals.filter((a) => a.id.startsWith("m")).map((a) => a.id));
  let t = performance.now();
  const r = revisarCambio(b, S.animals, datos(), 1000, nuevoId)!;
  expect(performance.now() - t, "revisar el cambio de 2000 animales").toBeLessThan(300);
  expect(r.mueven).toHaveLength(2000);
  t = performance.now();
  await guardarLote(armar(b));
  expect(performance.now() - t, "armar y guardar 2000 cambios").toBeLessThan(3000);
  await loadAll();
  expect(S.animals.filter((a) => a.potreroId === "C")).toHaveLength(2000);
  t = performance.now();
  await deshacerLote();
  expect(performance.now() - t, "deshacer 2000 cambios").toBeLessThan(3000);
  await loadAll();
  expect(S.animals.filter((a) => a.potreroId === "A")).toHaveLength(2002);
});
