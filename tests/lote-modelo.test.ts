// «Registrar a varios», solo cuentas (src/model/lote.ts): una prueba por regla. Elegir solo animales
// en finca, buscar y filtrar (potrero, sin potrero, sexo y raza sin importar mayúsculas ni tildes),
// marcar los que se ven sin repetir, revisar el paso 2, el recordatorio en N días o en una fecha, un
// registro por animal con los mismos ids si se arma dos veces, los repetidos, y qué borra «Deshacer».
import { describe, expect, test } from "vitest";
import {
  armarLote,
  borradorLote,
  borradorLoteConDatos,
  claveDe,
  elegibles,
  elegidosEnFinca,
  elegir,
  enFincaDe,
  esFechaValida,
  esTipoLote,
  esUltimoLote,
  fechaRecordatorio,
  marcarTodos,
  mismaFila,
  pasaFiltro,
  planDeshacer,
  quitarTodos,
  razasEnFinca,
  revisarDatos,
  revisarLote,
  SIN_POTRERO,
  sinErrores,
  textoRecordatorio,
  TIPOS_LOTE,
  visibles,
  yaRegistrados,
  type BorradorLote,
  ERROR_SIN_PESOS,
  errorSinPesos,
  pesoGuardado,
  revisarPesos,
  ultimosPesos,
} from "../src/model/lote";
import { MAX_REPETIR_DIAS } from "../src/model/constants";
import { LIMITES } from "../src/backup/validar";
import type { Animal, Evento, Recordatorio } from "../src/model/types";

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
const HATO = [
  animal("a12", { arete: "12", potreroId: "p1", raza: "Brahman" }),
  animal("a112", { arete: "112", potreroId: "p1", raza: "brahmán ", sexo: "M" }),
  animal("a3", { arete: "3", nombre: "Lucera", potreroId: "p2", raza: "Jersey" }),
  animal("a4", { arete: "", nombre: "Pinta", areteOficial: "CR-12" }),
  animal("v1", { arete: "1", potreroId: "p1", estado: "vendido", estadoFecha: "2026-01-01" }),
  animal("m1", { arete: "2", potreroId: "p1", estado: "muerto", estadoFecha: "2026-01-01" }),
];
let n = 0;
const ids = () => "id" + ++n;
const listo = (o: Partial<BorradorLote> = {}): BorradorLote => ({
  ...borradorLote("2026-03-10", ["a12", "a3"]),
  ...o,
});

describe("elegir animales", () => {
  test("solo se eligen animales en finca, por arete como los lee una persona", () => {
    expect(elegibles(HATO).map((a) => a.id)).toEqual(["a3", "a12", "a112", "a4"]);
    // Sin arete ni nombre: por el arete oficial.
    const h = [animal("z", { arete: "", areteOficial: "Z-1" }), ...HATO];
    expect(elegibles(h).map((a) => a.id)).toEqual(["a3", "a12", "a112", "a4", "z"]);
  });
  test("desde un potrero: sus animales en finca, sin los vendidos ni muertos", () => {
    expect(enFincaDe("p1", HATO)).toEqual(["a12", "a112"]);
    expect(enFincaDe("nada", HATO)).toEqual([]);
  });
  test("entrar desde un potrero marca sus animales y pone el filtro, pero salir no pregunta", () => {
    const b = borradorLote("2026-03-10", enFincaDe("p1", HATO), "p1");
    expect(b.ids).toEqual(["a12", "a112"]);
    expect(b.filtro.potrero).toBe("p1");
    expect(borradorLoteConDatos(b)).toBe(false);
    expect(borradorLoteConDatos(null)).toBe(false);
    elegir(b, "a3", true);
    expect(borradorLoteConDatos(b)).toBe(true);
  });
  test("buscar por arete, nombre o arete oficial; el arete exacto va primero", () => {
    const f = { potrero: "", sexo: "" as const, raza: "" };
    expect(visibles(HATO, "12", f).map((a) => a.id)).toEqual(["a12", "a112", "a4"]);
    expect(visibles(HATO, "lucé", f).map((a) => a.id)).toEqual(["a3"]); // sin importar tildes
    expect(visibles(HATO, "LUCERA", f).map((a) => a.id)).toEqual(["a3"]);
    expect(visibles(HATO, "cr-12", f).map((a) => a.id)).toEqual(["a4"]);
    expect(visibles(HATO, "  ", f)).toHaveLength(4);
  });
  test("filtro por potrero, por «Sin potrero», por sexo y por raza (sin mayúsculas ni tildes)", () => {
    const f = (o: object) => ({ potrero: "", sexo: "" as const, raza: "", ...o });
    expect(HATO.filter((a) => pasaFiltro(a, f({ potrero: "p2" }))).map((a) => a.id)).toEqual([
      "a3",
    ]);
    expect(visibles(HATO, "", f({ potrero: SIN_POTRERO })).map((a) => a.id)).toEqual(["a4"]);
    expect(visibles(HATO, "", f({ sexo: "M" })).map((a) => a.id)).toEqual(["a112"]);
    expect(visibles(HATO, "", f({ raza: "brahman" })).map((a) => a.id)).toEqual(["a12", "a112"]);
    expect(visibles(HATO, "", f({ potrero: "p1", sexo: "H" })).map((a) => a.id)).toEqual(["a12"]);
  });
  test("razas del filtro: una por clave, con la forma más usada, sin vacías ni de animales fuera de la finca", () => {
    const h = [
      ...HATO,
      animal("b1", { raza: "Brahman" }),
      animal("b2", { raza: "  " }),
      animal("b3", { raza: "Angus", estado: "vendido" }),
    ];
    expect(razasEnFinca(h)).toEqual([
      { clave: "brahman", nombre: "Brahman" },
      { clave: "jersey", nombre: "Jersey" },
    ]);
    // Empate: la primera por orden alfabético.
    expect(razasEnFinca([animal("x", { raza: "Gyr" }), animal("y", { raza: "gyr" })])).toEqual([
      { clave: "gyr", nombre: "gyr" },
    ]);
  });
  test("marcar los que se ven no repite a los ya elegidos y dice cuántos se agregaron", () => {
    const b = borradorLote("2026-03-10", ["a12"]);
    expect(marcarTodos(b, ["a12", "a112", "a3"])).toBe(2);
    expect(b.ids).toEqual(["a12", "a112", "a3"]);
    expect(marcarTodos(b, ["a3"])).toBe(0);
    expect(b.tocado).toBe(true);
  });
  test("quitar uno, marcar uno dos veces y quitar todos", () => {
    const b = borradorLote("2026-03-10", ["a12", "a3"]);
    elegir(b, "a12", true);
    expect(b.ids).toEqual(["a12", "a3"]);
    elegir(b, "a12", false);
    expect(b.ids).toEqual(["a3"]);
    quitarTodos(b);
    expect(b.ids).toEqual([]);
  });
  test("al guardar solo cuentan los elegidos que siguen en finca", () => {
    const b = borradorLote("2026-03-10", ["a12", "v1", "borrado", "a3"]);
    expect(elegidosEnFinca(b, HATO)).toEqual(["a12", "a3"]);
  });
});

describe("qué registrar (paso 2)", () => {
  test("los tipos: salud, peso, cambio de potrero y notas, sin monta ni parto", () => {
    expect([...TIPOS_LOTE]).toEqual([
      "Vacuna",
      "Inyección / medicina",
      "Desparasitación",
      "Tratamiento",
      "Peso",
      "Cambio de potrero",
      "Nota",
    ]);
    for (const t of ["Servicio / monta", "Parto", ""]) expect(esTipoLote(t)).toBe(false);
  });
  test("todo bien: sin errores", () => {
    expect(revisarDatos(listo())).toEqual({});
    expect(sinErrores(revisarDatos(listo()))).toBe(true);
  });
  test("tipo desconocido y fecha mala o fuera del rango del respaldo", () => {
    const e = revisarDatos(listo({ tipo: "Parto" as never, fecha: "2026-02-30" }));
    expect(e.tipo).toBe("Elige qué registrar.");
    expect(e.fecha).toBe("Elige la fecha del registro.");
    expect(esFechaValida("1899-12-31")).toBe(false);
    expect(esFechaValida("")).toBe(false);
    expect(esFechaValida("2026-3-1")).toBe(false);
    expect(esFechaValida("2026-03-01")).toBe(true);
  });
  test("una Nota necesita texto; el detalle de los demás es opcional pero con tope", () => {
    expect(revisarDatos(listo({ tipo: "Nota", detalle: "   " })).detalle).toBe("Escribe la nota.");
    expect(revisarDatos(listo({ tipo: "Nota", detalle: "Revisar cerca" }))).toEqual({});
    expect(revisarDatos(listo({ detalle: "x".repeat(LIMITES.evento.detalle + 1) })).detalle).toBe(
      "El detalle es muy largo.",
    );
  });
  test("recordatorio en N días: entero de 1 al tope", () => {
    const d = (dias: string) => revisarDatos(listo({ recordatorio: "dias", dias })).dias;
    expect(d("")).toBe("Escribe en cuántos días.");
    for (const malo of ["0", "-3", "2.5", "abc", String(MAX_REPETIR_DIAS + 1)])
      expect(d(malo)).toBe("Escribe un número de días entre 1 y " + MAX_REPETIR_DIAS + ".");
    expect(d(" 30 ")).toBeUndefined();
    expect(fechaRecordatorio(listo({ recordatorio: "dias", dias: "30" }))).toBe("2026-04-09");
  });
  test("recordatorio en una fecha: válida y después del registro", () => {
    const f = (fechaRec: string, fecha = "2026-03-10") =>
      revisarDatos(listo({ recordatorio: "fecha", fechaRec, fecha })).fechaRec;
    expect(f("")).toBe("Elige la fecha del recordatorio.");
    expect(f("2026-03-10")).toBe("La fecha del recordatorio tiene que ser después del registro.");
    expect(f("2026-03-11")).toBeUndefined();
    // Si la fecha del registro está mal, ese es el error (no se compara).
    expect(f("2026-03-11", "")).toBeUndefined();
    expect(fechaRecordatorio(listo({ recordatorio: "fecha", fechaRec: "2026-09-01" }))).toBe(
      "2026-09-01",
    );
  });
  test("sin recordatorio, o con errores, no hay fecha de recordatorio", () => {
    expect(fechaRecordatorio(listo())).toBeNull();
    expect(fechaRecordatorio(listo({ recordatorio: "dias", dias: "" }))).toBeNull();
  });
  test("el texto del recordatorio es el de la hoja de registro, con el detalle cortado a 40", () => {
    expect(textoRecordatorio("Vacuna", "")).toBe("Vacuna (repetir)");
    expect(textoRecordatorio("Vacuna", "x".repeat(39) + "🐄 aftosa")).toBe(
      "Vacuna: " + "x".repeat(39) + " (repetir)",
    );
  });
});

describe("armar el grupo", () => {
  test("un registro normal por animal en finca, con su recordatorio", () => {
    const b = listo({
      ids: ["a12", "v1", "a3"],
      detalle: "  Aftosa  ",
      recordatorio: "dias",
      dias: "365",
    });
    const l = armarLote(b, HATO, 77, ids);
    expect(l.tipo).toBe("Vacuna");
    expect(l.fecha).toBe("2026-03-10");
    expect(l.creado).toBe(77);
    expect(l.eventos.map((e) => e.animalId)).toEqual(["a12", "a3"]);
    expect(Object.keys(l.eventos[0])).toEqual([
      "id",
      "animalId",
      "tipo",
      "fecha",
      "detalle",
      "peso",
      "potreroId",
      "creado",
    ]);
    expect(l.eventos[0]).toMatchObject({ detalle: "Aftosa", peso: "", potreroId: "", creado: 77 });
    expect(l.recordatorios.map((r) => [r.animalId, r.fecha, r.texto, r.hecho])).toEqual([
      ["a12", "2027-03-10", "Vacuna: Aftosa (repetir)", false],
      ["a3", "2027-03-10", "Vacuna: Aftosa (repetir)", false],
    ]);
    expect(() => revisarLote(l)).not.toThrow();
  });
  test("armar dos veces da los mismos ids (guardar dos veces no repite nada)", () => {
    const b = listo({ recordatorio: "dias", dias: "30" });
    const x = armarLote(b, HATO, 1, ids),
      y = armarLote(b, HATO, 2, ids);
    expect(y.eventos.map((e) => e.id)).toEqual(x.eventos.map((e) => e.id));
    expect(y.recordatorios.map((r) => r.id)).toEqual(x.recordatorios.map((r) => r.id));
    expect(new Set([...x.eventos, ...x.recordatorios].map((f) => f.id)).size).toBe(4);
    expect(claveDe(b, "a12", ids)).toBe(b.claves.a12);
  });
  test("sin recordatorio no se arma ninguno", () => {
    expect(armarLote(listo(), HATO, 1, ids).recordatorios).toEqual([]);
  });
  test("con errores o sin animales en finca, no se arma (lanza)", () => {
    expect(() => armarLote(listo({ fecha: "" }), HATO, 1, ids)).toThrow("con errores");
    expect(() => armarLote(listo({ ids: ["v1"] }), HATO, 1, ids)).toThrow("sin animales");
  });
  test("revisarLote rechaza lo que no cuadra", () => {
    const l = armarLote(listo({ recordatorio: "dias", dias: "30" }), HATO, 1, ids);
    const mal = (cambio: (c: typeof l) => void) => {
      const c = structuredClone(l);
      cambio(c);
      expect(() => revisarLote(c)).toThrow("registro en grupo inválido");
    };
    mal((c) => (c.eventos = []));
    mal((c) => (c.tipo = "Parto"));
    mal((c) => (c.fecha = "ayer"));
    mal((c) => (c.eventos[1].fecha = "2026-03-11"));
    mal((c) => (c.eventos[1].peso = "300"));
    mal((c) => (c.eventos[1].potreroId = "p1"));
    mal((c) => (c.eventos[1].detalle = "x".repeat(LIMITES.evento.detalle + 1)));
    mal((c) => (c.eventos[1].animalId = c.eventos[0].animalId));
    mal((c) => (c.recordatorios[0].animalId = "otro"));
    mal((c) => (c.recordatorios[1].animalId = c.recordatorios[0].animalId));
    mal((c) => (c.recordatorios[0].fecha = ""));
    mal((c) => (c.recordatorios[0].hecho = true));
    mal((c) => (c.recordatorios[0].texto = "x".repeat(LIMITES.recordatorio.texto + 1)));
  });
  test("repetidos: cuántos elegidos ya tienen ese tipo en esa fecha", () => {
    const ev = (animalId: string, tipo: string, fecha: string) =>
      ({ animalId, tipo, fecha }) as Evento;
    const events = [
      ev("a12", "Vacuna", "2026-03-10"),
      ev("a12", "Vacuna", "2026-03-10"),
      ev("a3", "Vacuna", "2026-03-09"),
      ev("a3", "Nota", "2026-03-10"),
      ev("otro", "Vacuna", "2026-03-10"),
    ];
    expect(yaRegistrados(["a12", "a3"], "Vacuna", "2026-03-10", events)).toBe(1);
  });
});

describe("deshacer el último grupo", () => {
  const l = armarLote(
    listo({ ids: ["a12", "a112", "a3"], recordatorio: "dias", dias: "30" }),
    HATO,
    5,
    ids,
  );
  test("sin grupo guardado no hay nada que deshacer", () => {
    expect(planDeshacer(null, [], [])).toBeNull();
  });
  test("borra lo que sigue igual; lo editado, hecho o ya borrado se queda", () => {
    const events: Evento[] = [
      l.eventos[0],
      { ...l.eventos[1], detalle: "cambiado" },
      { ...l.eventos[0], id: "otro" },
    ];
    const reminders: Recordatorio[] = [
      l.recordatorios[0],
      { ...l.recordatorios[1], hecho: true, hechoFecha: "2026-03-11" },
      { ...l.recordatorios[2], fecha: "2026-05-01" },
    ];
    expect(planDeshacer(l, events, reminders)).toEqual({
      eventos: [l.eventos[0].id],
      entradas: [],
      recordatorios: [l.recordatorios[0].id],
      editados: 1,
      recordatoriosQuedan: 2,
    });
  });
  test("si no queda ningún registro igual (todos borrados o editados), la tarjeta no sale", () => {
    expect(planDeshacer(l, [], l.recordatorios)).toBeNull();
    expect(
      planDeshacer(
        l,
        l.eventos.map((e) => ({ ...e, detalle: "x" })),
        [],
      ),
    ).toBeNull();
  });
  test("misma fila: mismos campos y mismos valores", () => {
    expect(mismaFila({ a: 1, b: "x" }, { a: 1, b: "x" })).toBe(true);
    expect(mismaFila({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(mismaFila({ a: 1 }, { a: 2 })).toBe(false);
  });
  test("lo que se lee de meta tiene que tener la forma de un grupo", () => {
    expect(esUltimoLote(l)).toBe(true);
    for (const malo of [null, 3, "x", {}, { ...l, eventos: null }, { ...l, creado: "1" }])
      expect(esUltimoLote(malo)).toBe(false);
  });
});

describe("peso por animal", () => {
  const conPesos = (pesos: Record<string, string>, o: Partial<BorradorLote> = {}) =>
    listo({ tipo: "Peso", ids: ["a12", "a112", "a3"], pesos, ...o });
  test("se lee con leerPeso: coma o punto, un decimal, con o sin «kg» y espacios", () => {
    const p = revisarPesos(conPesos({ a12: "452,5", a112: " 452.5 kg ", a3: "380" }), HATO);
    expect([...p.con]).toEqual([
      ["a12", 4525],
      ["a112", 4525],
      ["a3", 3800],
    ]);
    expect(p.sin).toEqual([]);
    expect(p.errores).toEqual([]);
  });
  test("se guarda como texto «452.5» o «452», igual que la hoja de registro (nunca «452.0»)", () => {
    expect(pesoGuardado(4525)).toBe("452.5");
    expect(pesoGuardado(4520)).toBe("452");
    expect(pesoGuardado(1)).toBe("0.1");
    expect(pesoGuardado(30000)).toBe("3000");
    expect(pesoGuardado(4523)).toBe("452.3");
  });
  test("vacío se salta; mal escrito da su error en su campo; los rangos de leerPeso (0,1 a 3000)", () => {
    const p = revisarPesos(conPesos({ a12: "  ", a112: "4,55", a3: "3000,1" }), HATO);
    expect(p.sin).toEqual(["a12"]);
    expect(p.con.size).toBe(0);
    expect(p.errores).toEqual([
      ["a112", "Escribe el peso con un solo decimal: por ejemplo, 452,5."],
      ["a3", "El peso es demasiado grande (el máximo es 3000 kg)."],
    ]);
    const q = revisarPesos(conPesos({ a12: "0", a112: "1.200", a3: "abc" }), HATO);
    expect(q.errores.map((e) => e[1])).toEqual([
      "El peso tiene que ser mayor que cero.",
      "Escribe el peso sin punto de miles: por ejemplo, 1200 o 452,5.",
      "Escribe solo números.",
    ]);
    expect([...revisarPesos(conPesos({ a12: "0,1", a3: "3000" }), HATO).con]).toEqual([
      ["a12", 1],
      ["a3", 30000],
    ]);
  });
  test("si todos quedan vacíos: «Escribe al menos un peso.»; con un error, manda el error", () => {
    expect(errorSinPesos(revisarPesos(conPesos({}), HATO))).toBe(ERROR_SIN_PESOS);
    expect(ERROR_SIN_PESOS).toBe("Escribe al menos un peso.");
    expect(errorSinPesos(revisarPesos(conPesos({ a12: "x" }), HATO))).toBe("");
    expect(errorSinPesos(revisarPesos(conPesos({ a12: "300" }), HATO))).toBe("");
  });
  test("los elegidos que ya no están en finca no cuentan, ni con peso", () => {
    const p = revisarPesos(conPesos({ v1: "300", a12: "300" }, { ids: ["v1", "a12"] }), HATO);
    expect([...p.con.keys()]).toEqual(["a12"]);
  });
  test("cada animal con su peso; solo los que tienen peso reciben registro; sin recordatorio", () => {
    const b = conPesos(
      { a12: "452,5", a3: "380" },
      { detalle: "Báscula", recordatorio: "dias", dias: "30" },
    );
    expect(revisarDatos(b)).toEqual({});
    expect(fechaRecordatorio(b)).toBeNull();
    const l = armarLote(b, HATO, 9, ids);
    expect(l.eventos.map((e) => [e.animalId, e.tipo, e.peso, e.detalle])).toEqual([
      ["a12", "Peso", "452.5", "Báscula"],
      ["a3", "Peso", "380", "Báscula"],
    ]);
    expect(l.recordatorios).toEqual([]);
    expect(() => revisarLote(l)).not.toThrow();
  });
  test("con Peso no cuenta el recordatorio escondido, aunque tenga un error", () => {
    expect(revisarDatos(conPesos({ a12: "300" }, { recordatorio: "dias", dias: "" }))).toEqual({});
  });
  test("con un peso mal escrito o sin ninguno, no se arma (lanza)", () => {
    expect(() => armarLote(conPesos({ a12: "4,55" }), HATO, 1, ids)).toThrow("con errores");
    expect(() => armarLote(conPesos({}), HATO, 1, ids)).toThrow("con errores");
  });
  test("revisarLote: el peso solo en Peso, leído y escrito como se guarda, y sin recordatorios", () => {
    const l = armarLote(conPesos({ a12: "452,5", a3: "380" }), HATO, 1, ids);
    const mal = (cambio: (c: typeof l) => void) => {
      const c = structuredClone(l);
      cambio(c);
      expect(() => revisarLote(c)).toThrow("registro en grupo inválido");
    };
    mal((c) => (c.eventos[0].peso = ""));
    mal((c) => (c.eventos[0].peso = "452,5"));
    mal((c) => (c.eventos[0].peso = "452.50"));
    mal((c) => (c.eventos[0].peso = "4000"));
    mal((c) =>
      c.recordatorios.push({
        id: "r",
        animalId: "a12",
        fecha: "2026-04-01",
        texto: "x",
        hecho: false,
        creado: 1,
      }),
    );
  });
  test("«Usar el último peso»: el más reciente que se puede leer, de una pasada; nunca se pone solo", () => {
    const ev = (animalId: string, fecha: string, peso: string, creado = 1, tipo = "Peso") =>
      ({ id: animalId + fecha + creado, animalId, tipo, fecha, peso, creado }) as Evento;
    const u = ultimosPesos([
      ev("a12", "2026-01-01", "400"),
      ev("a12", "2026-02-01", "410.5"),
      ev("a12", "2026-02-01", "412", 2), // mismo día, creado después: gana
      ev("a12", "2026-03-01", "9000"), // la hoja deja hasta 9999: no se lee, se salta
      ev("a3", "2026-01-01", ""),
      ev("a3", "2026-01-05", "300", 1, "Nota"),
      ev("a112", "2026-01-05", "abc"),
    ]);
    expect(u.get("a12")).toEqual({ decimas: 4120, fecha: "2026-02-01", creado: 2 });
    expect(u.has("a3")).toBe(false);
    expect(u.has("a112")).toBe(false);
    // Un borrador nuevo no trae ningún peso puesto.
    expect(conPesos({}).pesos).toEqual({});
    expect(borradorLote("2026-03-10", ["a12"]).pesos).toEqual({});
  });
});
