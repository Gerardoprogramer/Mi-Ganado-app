// Migración v3 → v4: los potreros pasan de texto en cada animal y registro a una tabla propia.
// La base v3 se arma con el esquema congelado (migracion-ayudas.ts) y sin el código de la app; después
// la abre la app y se revisa la regla de «no perder nada» tabla por tabla.
// También: si la migración falla a mitad (por un error lanzado o por un error de IndexedDB de verdad,
// síncrono o asíncrono), la base queda en v3 tal como estaba; y el aviso cuando la migración tarda.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { db, openDB, setDB, setFalloBase, NoSeAbrio } from "../src/db/idb";
import { DB_VERSION } from "../src/db/schema";
import { contarHuerfanos } from "../src/db/huerfanos";
import { leerRespaldo, fotoDeRespaldo } from "../src/backup/restore";
import { idDeNombre } from "../src/model/potreros";
import { avisoBaseHTML } from "../src/views/aviso";
import {
  abrirCruda,
  crearV3,
  escribir,
  leerTodo,
  revisarMigracionV4,
  sinArchivadoV7,
  sinOrigenV6,
  TABLAS_V3,
} from "./migracion-ayudas";

const data = leerRespaldo(TEXTO);
const jpeg = (n: number) =>
  new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, n])], { type: "image/jpeg" });
const LARGO = "P".repeat(199) + "🐄".slice(0, 1); // 200 unidades, el tope del campo
const animal = (id: string, potrero: unknown, extra: Record<string, unknown> = {}) => ({
  id,
  creado: 100,
  portadaId: null,
  arete: id,
  nombre: "",
  areteOficial: "",
  sexo: "H",
  raza: "",
  nacimiento: "",
  madre: "",
  padre: "",
  potrero,
  estado: "finca",
  estadoFecha: "",
  estadoNota: "",
  notas: "",
  ...extra,
});
const evento = (id: string, animalId: string, potrero: string, tipo = "Cambio de potrero") => ({
  id,
  animalId,
  tipo,
  fecha: "2026-01-01",
  detalle: "",
  peso: "",
  potrero,
  creado: 50,
});

/** Datos raros: vacíos, solo espacios, repetidos con espacios, mayúsculas, HTML, emojis, el tope, huérfanos. */
function filasRaras() {
  const { potrero: _, ...sinCampo } = animal("sin-campo", "");
  return {
    animals: [
      ...data.animals,
      animal("vacio", ""),
      animal("espacios", "   "),
      animal("loma-1", " La Loma "),
      animal("loma-2", "La Loma", { creado: 7 }),
      animal("loma-min", "la loma"),
      animal("doble", "Potrero  doble  espacio"),
      animal("html", '<img src=x onerror="alert(1)">'),
      animal("emoji", "🐄 Norte 🇨🇷"),
      animal("largo", LARGO),
      animal("numero", 7),
      sinCampo,
    ],
    events: [
      ...data.events,
      evento("ev-loma", "loma-1", "La Loma"),
      evento("ev-solo", "vacio", " Solo en un registro "),
      evento("ev-huerfano", "borrado", "Potrero del huérfano"),
      evento("ev-nota", "vacio", "", "Nota"),
    ],
    reminders: [
      ...data.reminders,
      {
        id: "rem-huerfano",
        animalId: "borrado",
        fecha: "2026-01-01",
        texto: "x",
        hecho: false,
        creado: 1,
      },
    ],
    photos: [
      ...data.photos.map((p) => ({
        id: p.id,
        animalId: p.animalId,
        fecha: p.fecha,
        nota: p.nota,
        creado: p.creado,
        thumb: jpeg(1),
      })),
      {
        id: "foto-sin-animal",
        animalId: "borrado",
        fecha: "2026-01-01",
        nota: "",
        creado: 1,
        thumb: jpeg(2),
      },
    ],
    full: [
      ...data.photos.map((p) => ({ id: p.id, blob: fotoDeRespaldo(p.data) })),
      { id: "foto-sin-animal", blob: jpeg(3) },
      { id: "full-sin-foto", blob: jpeg(4) },
    ],
    meta: [
      { k: "lastBackup", v: "2026-12-01T10:00:00.000Z" },
      { k: "fotosSoloMiniatura", v: ["p9"] },
    ],
    // Una restauración que quedó a mitad: la migración no la toca (se vacía al abrir la app).
    etapa: [{ id: "etapa-1", foto: { id: "etapa-1" }, full: jpeg(5) }],
  };
}
/** Arma la base v3 con los datos raros y devuelve lo que tiene, leído sin la app. */
async function baseV3() {
  const d = await abrirCruda(3, crearV3);
  await escribir(d, filasRaras());
  const antes = await leerTodo(d, TABLAS_V3);
  d.close();
  return antes;
}
const abrirApp = async () => {
  setDB(await openDB());
  return sinArchivadoV7(sinOrigenV6(await leerTodo(db!, [...TABLAS_V3, "potreros"])));
};
/** La base sigue en v3, sin tabla de potreros y con todo lo de antes. */
async function sigueEnV3(antes: Record<string, unknown[]>) {
  const d = await abrirCruda(3);
  expect(d.version).toBe(3);
  expect([...d.objectStoreNames]).not.toContain("potreros");
  const ahora = await leerTodo(d, TABLAS_V3);
  d.close();
  for (const t of TABLAS_V3) expect(ahora[t], t).toEqual(antes[t]);
  // toEqual no mira dentro de los Blob: la revisión completa compara tipo, tamaño y CRC.
  await revisarMigracionV4(
    { ...antes, events: [], animals: [] },
    { ...ahora, events: [], animals: [], potreros: [] },
  );
}

beforeEach(() => {
  db?.close();
  setDB(null);
  setFalloBase(null);
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  vi.restoreAllMocks();
});

test("la v4 sigue en su lugar (las migraciones solo se agregan al final)", () => {
  expect(DB_VERSION).toBeGreaterThanOrEqual(4);
});

test("v3 con datos raros y huérfanos pasa a v4 (y a la actual) sin perder nada (fila por fila, ida y vuelta)", async () => {
  const antes = await baseV3();
  const despues = await abrirApp();
  expect(db!.version).toBe(DB_VERSION);
  await revisarMigracionV4(antes, despues);
});

test("cada nombre distinto es un potrero; los espacios de los bordes no cuentan y las mayúsculas sí", async () => {
  await baseV3();
  const d = await abrirApp();
  const idDe = (aid: string) => d.animals.find((a) => a.id === aid)!.potreroId;
  expect(idDe("loma-1")).toBe(idDe("loma-2")); // « La Loma » y «La Loma»: uno solo
  expect(idDe("loma-min")).not.toBe(idDe("loma-1")); // «la loma» es otro: lo une el usuario
  expect(idDe("vacio")).toBe("");
  expect(idDe("espacios")).toBe("");
  expect(idDe("sin-campo")).toBe("");
  expect(d.events.find((e) => e.id === "ev-loma")!.potreroId).toBe(idDe("loma-1"));
  expect(d.events.find((e) => e.id === "ev-nota")!.potreroId).toBe("");
  const ordenar = (xs: string[]) => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  expect(ordenar(d.potreros.map((p) => p.nombre as string))).toEqual(
    ordenar([
      "Potrero norte",
      "Potrero sur",
      "La Loma",
      "la loma",
      "Potrero  doble  espacio",
      '<img src=x onerror="alert(1)">',
      "🐄 Norte 🇨🇷",
      LARGO,
      "7",
      "Solo en un registro",
      "Potrero del huérfano",
    ]),
  );
  // Id estable a partir del nombre; `creado`, el de la fila más vieja que lo usa.
  const loma = d.potreros.find((p) => p.nombre === "La Loma")!;
  expect(loma.id).toBe(idDeNombre("La Loma"));
  expect(loma.creado).toBe(7);
});

test("los datos sueltos siguen ahí y se siguen contando igual", async () => {
  await baseV3();
  await abrirApp();
  expect(await contarHuerfanos()).toEqual({
    full: ["full-sin-foto"],
    photos: ["foto-sin-animal"],
    events: ["ev-huerfano"],
    reminders: ["rem-huerfano"],
    movimientos: [],
    ventasSinIngreso: [],
    pagosSinGasto: [],
    gastosSinPago: [],
    pagos: [],
  });
});

test("una instalación nueva llega al mismo esquema que una base migrada desde v3", async () => {
  await baseV3();
  await abrirApp();
  const esquema = (d: IDBDatabase) => {
    const tx = d.transaction([...d.objectStoreNames]);
    return [...d.objectStoreNames].map((n) => {
      const s = tx.objectStore(n);
      return [n, s.keyPath, s.autoIncrement, [...s.indexNames].map((i) => [i, s.index(i).keyPath])];
    });
  };
  const migrada = esquema(db!);
  db!.close();
  globalThis.indexedDB = new IDBFactory();
  setDB(await openDB());
  expect(esquema(db!)).toEqual(migrada);
});

test("si la migración falla a mitad por un error del código, la base queda en v3 sin cambios", async () => {
  const antes = await baseV3();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const update = IDBCursor.prototype.update;
  let n = 0;
  vi.spyOn(IDBCursor.prototype, "update").mockImplementation(function (this: IDBCursor, v) {
    if (++n === 5) throw new Error("falla a propósito");
    return update.call(this, v);
  });
  const e = await openDB().catch((x: unknown) => x);
  expect(e).toBeInstanceOf(NoSeAbrio);
  expect(n).toBe(5); // ya había cambiado 4 filas cuando falló
  vi.restoreAllMocks();
  await sigueEnV3(antes);
});

test("error real de IndexedDB (síncrono): DataError del motor a mitad de la migración, y la base queda en v3", async () => {
  const antes = await baseV3();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const update = IDBCursor.prototype.update;
  let n = 0,
    error: unknown = null;
  // Se le pasa al motor una fila con otra clave, como si la migración la hubiera armado mal:
  // el error lo lanza IndexedDB (DataError), no la prueba.
  vi.spyOn(IDBCursor.prototype, "update").mockImplementation(function (this: IDBCursor, v) {
    try {
      return update.call(this, ++n === 6 ? { ...(v as object), id: "otra-clave" } : v);
    } catch (x) {
      error = x;
      throw x;
    }
  });
  const e = await openDB().catch((x: unknown) => x);
  expect((error as DOMException).name).toBe("DataError");
  expect(e).toBeInstanceOf(NoSeAbrio);
  vi.restoreAllMocks();
  await sigueEnV3(antes);
});

test("error real de IndexedDB (asíncrono): ConstraintError al guardar los potreros, y la base queda en v3", async () => {
  const antes = await baseV3();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const put = IDBObjectStore.prototype.put;
  const errores: string[] = [];
  // Al final, la migración guarda los potreros. Aquí el primero se agrega dos veces con add(): el
  // segundo add choca con la clave ya puesta y IndexedDB responde con un error en la petición
  // (ConstraintError, llega después, como un fallo de disco). Nadie lo atrapa: cancela la actualización.
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    v,
    k,
  ) {
    if (this.name !== "potreros") return put.call(this, v, k);
    this.add(v);
    const r = this.add(v);
    r.addEventListener("error", () => errores.push(r.error!.name));
    return r;
  });
  const e = await openDB().catch((x: unknown) => x);
  expect(errores).toContain("ConstraintError");
  expect(e).toBeInstanceOf(NoSeAbrio);
  vi.restoreAllMocks();
  await sigueEnV3(antes);
});

test("después de un fallo, volver a abrir la app migra bien (no quedó nada a medias)", async () => {
  const antes = await baseV3();
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const update = IDBCursor.prototype.update;
  let n = 0;
  vi.spyOn(IDBCursor.prototype, "update").mockImplementation(function (this: IDBCursor, v) {
    if (++n === 3) throw new Error("falla a propósito");
    return update.call(this, v);
  });
  await openDB().catch(() => {});
  vi.restoreAllMocks();
  await revisarMigracionV4(antes, await abrirApp());
  expect(db!.version).toBe(DB_VERSION);
});

/** Una base v3 con muchos registros: la migración tarda varias vueltas del motor. */
async function baseV3Grande() {
  const d = await abrirCruda(3, crearV3);
  await escribir(d, {
    animals: Array.from({ length: 500 }, (_, i) => animal("a" + i, "Potrero " + (i % 20))),
    events: Array.from({ length: 3000 }, (_, i) => evento("e" + i, "a" + (i % 500), "P" + (i % 7))),
  });
  d.close();
}

test("si la actualización tarda, se avisa «Actualizando Mi Ganado» (una vez)", async () => {
  await baseV3Grande();
  const alTardar = vi.fn();
  setDB(await openDB(undefined, alTardar, 0));
  expect(alTardar).toHaveBeenCalledTimes(1);
  expect(avisoBaseHTML("actualizando")).toContain("Actualizando Mi Ganado");
  expect(avisoBaseHTML("actualizando")).toContain("No cierres la app");
});

test("sin actualización (instalación nueva o base ya al día) no se avisa nada", async () => {
  const alTardar = vi.fn();
  setDB(await openDB(undefined, alTardar, 0)); // instalación nueva: crear tablas vacías es inmediato
  db!.close();
  setDB(await openDB(undefined, alTardar, 0)); // ya está en v4
  await new Promise((r) => setTimeout(r, 20));
  expect(alTardar).not.toHaveBeenCalled();
});

test("si otra ventana con la versión vieja bloquea la actualización, se pide cerrarla (no se espera en silencio)", async () => {
  await baseV3();
  const vieja = await abrirCruda(3); // como la app de antes: no suelta la base
  const alBloquear = vi.fn();
  const abriendo = openDB(alBloquear);
  await vi.waitFor(() => expect(alBloquear).toHaveBeenCalled());
  const aviso = avisoBaseHTML("bloqueada");
  expect(aviso).toContain("Cierra las otras ventanas de Mi Ganado");
  expect(aviso).toContain('role="alert"');
  vieja.close();
  setDB(await abriendo);
  expect(db!.version).toBe(DB_VERSION);
});
