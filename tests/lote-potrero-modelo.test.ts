// «Registrar a varios» con Cambio de potrero, solo cuentas (src/model/lote.ts): una prueba por regla.
// Dónde está cada animal en la fecha según su historial, a qué potrero van (de la lista, «Sin potrero» o
// escrito, que usa el que ya existe aunque cambien mayúsculas o tildes, y uno nuevo el mismo cada vez),
// quiénes se saltan, de dónde salen, los avisos (pagado, fuera del alquiler, archivado, cambio posterior)
// y lo que se guarda y se revisa antes de guardar.
import { describe, expect, test } from "vitest";
import {
  armarLote,
  borradorLote,
  cambiosPorAnimal,
  destinoDe,
  fechaRecordatorio,
  potreroEnFecha,
  POTRERO_ESCRITO,
  revisarCambio,
  revisarDatos,
  revisarLote,
  SIN_POTRERO,
  type BorradorLote,
  type DatosCambio,
} from "../src/model/lote";
import { LIMITES } from "../src/backup/validar";
import type { Animal, Evento, PagoAlquiler, Potrero } from "../src/model/types";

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
const propio = (id: string, nombre: string, o: Partial<Potrero> = {}): Potrero =>
  ({ id, creado: 1, nombre, tipo: "propio", archivado: false, ...o }) as Potrero;
const alquilado = (id: string, nombre: string, o: Partial<Potrero> = {}): Potrero => ({
  id,
  creado: 1,
  nombre,
  tipo: "alquilado",
  archivado: false,
  tarifa: 10000,
  diaPago: 5,
  modo: "prorrateo",
  desde: "2026-01-05",
  hasta: "",
  alDiaHasta: "",
  ...o,
});
const cambio = (
  id: string,
  animalId: string,
  fecha: string,
  potreroId: string,
  creado = 1,
): Evento => ({
  id,
  animalId,
  tipo: "Cambio de potrero",
  fecha,
  detalle: "",
  peso: "",
  potreroId,
  creado,
});
const pago = (potreroId: string, periodoDesde: string, periodoHasta: string) =>
  ({ id: "alq_" + potreroId, potreroId, periodoDesde, periodoHasta }) as PagoAlquiler;

const POTREROS = [
  alquilado("A", "La Loma", { modo: "presentes" }),
  propio("B", "El Bajo"),
  alquilado("C", "La Cañada", { desde: "2026-02-05", hasta: "2026-12-31" }),
  propio("viejo", "Potrero Viejo", { archivado: true, creado: 0 }),
];
const HATO = [
  animal("a1", { potreroId: "A" }),
  animal("a2", { potreroId: "A" }),
  animal("b1", { potreroId: "B" }),
  animal("c1", { potreroId: "C" }),
  animal("s1"),
  animal("v1", { potreroId: "A", estado: "vendido", estadoFecha: "2026-03-01" }),
];
const datos = (o: Partial<DatosCambio> = {}): DatosCambio => ({
  events: [],
  potreros: POTREROS,
  pagos: [],
  ...o,
});
let n = 0;
const ids = () => "id" + ++n;
const listo = (o: Partial<BorradorLote> = {}): BorradorLote => ({
  ...borradorLote("2026-03-10", ["a1", "a2", "b1", "c1", "s1", "v1"]),
  tipo: "Cambio de potrero",
  destino: "C",
  ...o,
});
const revisar = (b: BorradorLote, d = datos()) => revisarCambio(b, HATO, d, 100, ids)!;

describe("dónde está cada animal en la fecha", () => {
  test("sin ningún cambio de potrero: el de su ficha", () => {
    expect(potreroEnFecha(animal("x", { potreroId: "A" }), undefined, "2026-03-10")).toBe("A");
  });
  test("el del último cambio hasta esa fecha, aunque la ficha diga otro", () => {
    const cs = cambiosPorAnimal([
      cambio("e2", "x", "2026-03-20", "C"),
      cambio("e1", "x", "2026-02-01", "B"),
    ]).get("x");
    expect(potreroEnFecha(animal("x", { potreroId: "C" }), cs, "2026-03-10")).toBe("B");
    expect(potreroEnFecha(animal("x", { potreroId: "C" }), cs, "2026-03-20")).toBe("C");
  });
  test("dos cambios el mismo día: cuenta el último que se anotó", () => {
    const cs = cambiosPorAnimal([
      cambio("e2", "x", "2026-03-10", "A", 2),
      cambio("e1", "x", "2026-03-10", "B", 1),
    ]).get("x");
    expect(potreroEnFecha(animal("x"), cs, "2026-03-10")).toBe("A");
  });
  test("si todos sus cambios son de después, no se sabe (null)", () => {
    const cs = cambiosPorAnimal([cambio("e1", "x", "2026-04-01", "B")]).get("x");
    expect(potreroEnFecha(animal("x", { potreroId: "B" }), cs, "2026-03-10")).toBeNull();
  });
});

describe("qué registrar (paso 2)", () => {
  test("hay que elegir a qué potrero van", () => {
    expect(revisarDatos(listo({ destino: "" }))).toEqual({ destino: "Elige a qué potrero van." });
  });
  test("escribir otro: el nombre no puede quedar vacío ni pasar el tope", () => {
    expect(revisarDatos(listo({ destino: POTRERO_ESCRITO, potreroTexto: "  " }))).toEqual({
      potreroTexto: "Escribe el nombre del potrero.",
    });
    const largo = "x".repeat(LIMITES.potrero.nombre + 1);
    expect(revisarDatos(listo({ destino: POTRERO_ESCRITO, potreroTexto: largo }))).toEqual({
      potreroTexto: "El nombre es muy largo.",
    });
  });
  test("no lleva recordatorio: lo que diga esa parte escondida no cuenta", () => {
    const b = listo({ recordatorio: "dias", dias: "abc" });
    expect(revisarDatos(b)).toEqual({});
    expect(fechaRecordatorio(listo({ recordatorio: "dias", dias: "30" }))).toBeNull();
  });
});

describe("a qué potrero van", () => {
  test("uno de la lista", () => {
    expect(destinoDe(listo({ destino: "B" }), POTREROS, 100, ids)).toMatchObject({
      id: "B",
      guardar: null,
      nuevo: false,
      archivado: false,
    });
  });
  test("«Sin potrero»: id vacío, nada que guardar", () => {
    expect(destinoDe(listo({ destino: SIN_POTRERO }), POTREROS, 100, ids)).toEqual({
      id: "",
      potrero: null,
      guardar: null,
      nuevo: false,
      archivado: false,
    });
  });
  test("escrito con otras mayúsculas y tildes: usa el que ya existe", () => {
    const d = destinoDe(
      listo({ destino: POTRERO_ESCRITO, potreroTexto: " la cañada " }),
      POTREROS,
      100,
      ids,
    );
    expect(d).toMatchObject({ id: "C", guardar: null, nuevo: false });
  });
  test("escrito el de uno archivado: vuelve a usarse (se guarda sin archivar)", () => {
    const d = destinoDe(
      listo({ destino: POTRERO_ESCRITO, potreroTexto: "potrero viejo" }),
      POTREROS,
      100,
      ids,
    )!;
    expect(d).toMatchObject({ id: "viejo", archivado: true });
    expect(d.guardar).toEqual({ ...POTREROS[3], archivado: false });
  });
  test("elegido uno que se archivó mientras tanto: también vuelve a usarse", () => {
    const d = destinoDe(listo({ destino: "viejo" }), POTREROS, 100, ids)!;
    expect(d.archivado).toBe(true);
    expect(d.guardar).toMatchObject({ id: "viejo", archivado: false });
  });
  test("uno nuevo: el mismo cada vez para el mismo nombre, otro si cambia el nombre", () => {
    const b = listo({ destino: POTRERO_ESCRITO, potreroTexto: "Potrero Norte" });
    const d1 = destinoDe(b, POTREROS, 100, ids)!,
      d2 = destinoDe(b, POTREROS, 200, ids)!;
    expect(d1.nuevo).toBe(true);
    expect(d1.guardar).toEqual({
      id: d1.id,
      creado: 100,
      nombre: "Potrero Norte",
      tipo: "propio",
      archivado: false,
    });
    expect(d2.id).toBe(d1.id);
    b.potreroTexto = "Potrero Sur";
    expect(destinoDe(b, POTREROS, 300, ids)!.id).not.toBe(d1.id);
  });
  test("uno que ya no existe (se borró mientras tanto): null", () => {
    expect(destinoDe(listo({ destino: "borrado" }), POTREROS, 100, ids)).toBeNull();
  });
});

describe("revisar el cambio", () => {
  test("los que ya están en el destino esa fecha se saltan; vendidos y muertos no entran", () => {
    const r = revisar(listo());
    expect(r.mueven).toEqual(["a1", "a2", "b1", "s1"]);
    expect(r.saltan).toEqual(["c1"]);
  });
  test("a «Sin potrero»: se saltan los que ya no tienen potrero", () => {
    const r = revisar(listo({ destino: SIN_POTRERO }));
    expect(r.saltan).toEqual(["s1"]);
    expect(r.mueven).toEqual(["a1", "a2", "b1", "c1"]);
  });
  test("se mira el historial en esa fecha, no la ficha: con fecha anterior a otro cambio", () => {
    // c1 está hoy en C, pero llegó el 20 mar; el 10 mar estaba en B: sí cambia.
    const d = datos({
      events: [cambio("e1", "c1", "2026-02-01", "B"), cambio("e2", "c1", "2026-03-20", "C")],
    });
    const r = revisar(listo({ ids: ["c1"] }), d);
    expect(r.mueven).toEqual(["c1"]);
    expect(r.salen).toEqual([{ potreroId: "B", n: 1 }]);
    expect(r.posteriores).toBe(1);
  });
  test("de A a B y de B a A el mismo día: la vuelta sí se registra", () => {
    const d = datos({ events: [cambio("e1", "a1", "2026-03-10", "B")] });
    const r = revisar(listo({ ids: ["a1"], destino: "A" }), d);
    expect(r.mueven).toEqual(["a1"]);
    expect(r.salen).toEqual([{ potreroId: "B", n: 1 }]);
    expect(r.posteriores).toBe(0);
  });
  test("de dónde salen, de más a menos (sin potrero y sin historial en esa fecha aparte)", () => {
    const d = datos({ events: [cambio("e1", "b1", "2026-04-01", "B")] });
    const r = revisar(listo(), d);
    expect(r.salen).toEqual([
      { potreroId: "A", n: 2 },
      { potreroId: null, n: 1 },
      { potreroId: "", n: 1 },
    ]);
  });
  test("cambio posterior: se cuenta (siguen en el potrero de ese cambio)", () => {
    const d = datos({ events: [cambio("e1", "a1", "2026-03-11", "B")] });
    expect(revisar(listo(), d).posteriores).toBe(1);
    // Uno del mismo día no es posterior: el nuevo se anota después y manda.
    const mismo = datos({ events: [cambio("e1", "a1", "2026-03-10", "B")] });
    expect(revisar(listo(), mismo).posteriores).toBe(0);
  });
  test("período ya pagado: avisa del potrero de donde salen y del destino, si el pago llega a esa fecha", () => {
    const d = datos({
      pagos: [
        pago("A", "2026-02-05", "2026-03-05"), // termina antes del 10 mar: no
        pago("A", "2026-03-05", "2026-04-05"), // cubre el 10 mar
        pago("C", "2026-03-05", "2026-04-05"),
        pago("Z", "2026-03-05", "2026-04-05"), // otro potrero: no
      ],
    });
    expect(revisar(listo(), d).pagados.sort()).toEqual(["A", "C"]);
    expect(revisar(listo({ fecha: "2026-04-05" }), d).pagados).toEqual([]);
  });
  test("fecha antes del «desde» o después del «hasta» del destino alquilado", () => {
    expect(revisar(listo({ fecha: "2026-02-04" })).fueraDeRango).toBe("antes");
    expect(revisar(listo({ fecha: "2026-02-05" })).fueraDeRango).toBe("");
    expect(revisar(listo({ fecha: "2026-12-31" })).fueraDeRango).toBe("");
    expect(revisar(listo({ fecha: "2027-01-01" })).fueraDeRango).toBe("despues");
    expect(revisar(listo({ destino: "B", fecha: "2020-01-01" })).fueraDeRango).toBe("");
  });
  test("sin destino o con fecha mala: null", () => {
    expect(revisarCambio(listo({ destino: "" }), HATO, datos(), 100, ids)).toBeNull();
    expect(revisarCambio(listo({ fecha: "2026-02-30" }), HATO, datos(), 100, ids)).toBeNull();
  });
});

describe("armar y revisar el grupo", () => {
  test("un «Cambio de potrero» por animal que cambia, con el potrero que tenía cada uno", () => {
    const l = armarLote(listo({ detalle: " Rotación " }), HATO, 100, ids, datos());
    expect(
      l.eventos.map((e) => [e.animalId, e.tipo, e.fecha, e.potreroId, e.detalle, e.peso]),
    ).toEqual([
      ["a1", "Cambio de potrero", "2026-03-10", "C", "Rotación", ""],
      ["a2", "Cambio de potrero", "2026-03-10", "C", "Rotación", ""],
      ["b1", "Cambio de potrero", "2026-03-10", "C", "Rotación", ""],
      ["s1", "Cambio de potrero", "2026-03-10", "C", "Rotación", ""],
    ]);
    expect(l.potrerosAntes).toEqual({ a1: "A", a2: "A", b1: "B", s1: "" });
    expect(l.potrero).toBeNull();
    expect(l.recordatorios).toEqual([]);
    expect(() => revisarLote(l)).not.toThrow();
  });
  test("sin recordatorio aunque se haya elegido uno antes de cambiar de tipo", () => {
    const l = armarLote(listo({ recordatorio: "dias", dias: "30" }), HATO, 100, ids, datos());
    expect(l.recordatorios).toEqual([]);
  });
  test("con un potrero nuevo, lo lleva para guardarlo; armado dos veces, los mismos ids", () => {
    const b = listo({ destino: POTRERO_ESCRITO, potreroTexto: "Potrero Norte" });
    const l1 = armarLote(b, HATO, 100, ids, datos()),
      l2 = armarLote(b, HATO, 200, ids, datos());
    expect(l1.potrero).toMatchObject({ nombre: "Potrero Norte", archivado: false });
    expect(l1.eventos.every((e) => e.potreroId === l1.potrero!.id)).toBe(true);
    expect(l2.eventos.map((e) => e.id)).toEqual(l1.eventos.map((e) => e.id));
    expect(l2.potrero!.id).toBe(l1.potrero!.id);
  });
  test("si todos se saltan, o sin los datos de la base, no se arma", () => {
    expect(() => armarLote(listo({ ids: ["c1"] }), HATO, 100, ids, datos())).toThrow(
      /sin animales/,
    );
    expect(() => armarLote(listo(), HATO, 100, ids)).toThrow(/sin datos/);
    expect(() => armarLote(listo({ destino: "borrado" }), HATO, 100, ids, datos())).toThrow(
      /errores/,
    );
  });
  test("revisar el grupo antes de guardar: lo que no cuadra no llega a la base", () => {
    const base = () => armarLote(listo(), HATO, 100, ids, datos());
    const conRec = base();
    conRec.recordatorios = [
      { id: "r", animalId: "a1", fecha: "2026-04-10", texto: "x", hecho: false, creado: 1 },
    ];
    expect(() => revisarLote(conRec)).toThrow(/recordatorio/);
    const otroDestino = base();
    otroDestino.eventos[1] = { ...otroDestino.eventos[1], potreroId: "B" };
    expect(() => revisarLote(otroDestino)).toThrow(/registro/);
    const sinAntes = base();
    delete sinAntes.potrerosAntes;
    expect(() => revisarLote(sinAntes)).toThrow(/antes/);
    const faltaUno = base();
    delete faltaUno.potrerosAntes!.a2;
    expect(() => revisarLote(faltaUno)).toThrow(/antes/);
    const potreroMalo = base();
    potreroMalo.potrero = propio("otro", "Otro");
    expect(() => revisarLote(potreroMalo)).toThrow(/potrero/);
    const archivado = armarLote(
      listo({ destino: POTRERO_ESCRITO, potreroTexto: "Nuevo" }),
      HATO,
      100,
      ids,
      datos(),
    );
    archivado.potrero = { ...archivado.potrero!, archivado: true };
    expect(() => revisarLote(archivado)).toThrow(/potrero/);
  });
  test("un grupo que no es cambio de potrero no lleva potreros", () => {
    const l = armarLote(listo({ tipo: "Vacuna" }), HATO, 100, ids);
    expect(l.eventos.every((e) => e.potreroId === "")).toBe(true);
    expect(() => revisarLote({ ...l, potrerosAntes: {} })).toThrow(/potreros/);
  });
});
