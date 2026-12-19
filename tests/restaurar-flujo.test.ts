// @vitest-environment jsdom
// Restaurar desde la pantalla, de punta a punta: elegir el archivo, la hoja de Reemplazar / Combinar,
// «¿Guardar primero un respaldo?», la falta de espacio y los errores. Lo que pasa en la base se revisa
// tabla por tabla; las fotos no se recodifican (jsdom no tiene canvas).
import ZIP from "./fixtures/respaldo-v2.zip?inline";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";

// navigator.storage se lee al cargar db/errores.ts: hay que ponerlo antes de cualquier import de la app.
const espacio = vi.hoisted(() => {
  const e = { quota: 0, usage: 0 };
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    value: { estimate: async () => ({ quota: e.quota, usage: e.usage }) },
  });
  return e;
});
const fotos = vi.hoisted(() => ({ fallo: null as Error | null }));
vi.mock("../src/photos/process", async (orig) => ({
  ...(await orig<typeof import("../src/photos/process")>()),
  procesarFoto: async (full: Blob) => {
    if (fotos.fallo) throw fotos.fallo;
    return { full, thumb: new Blob(["mini"], { type: "image/jpeg" }) };
  },
}));
const respaldo = vi.hoisted(() => ({ falla: false }));
vi.mock("../src/backup/export", async (orig) => {
  const o = await orig<typeof import("../src/backup/export")>();
  return {
    ...o,
    buildBackup: (...a: Parameters<typeof o.buildBackup>) =>
      respaldo.falla ? Promise.reject(new Error("sin fotos")) : o.buildBackup(...a),
  };
});
// Para el aviso de respaldo grande: un archivo que dice pesar 400 MB y se lee del ZIP de ejemplo.
vi.mock("../src/backup/leer", async (orig) => {
  const o = await orig<typeof import("../src/backup/leer")>();
  return {
    ...o,
    leerArchivoRespaldo: (f: Blob & { real?: Blob }) => o.leerArchivoRespaldo(f.real ?? f),
  };
});

import { montarApp, sinCuentas } from "./a11y-entorno";
import { filas } from "./helpers";
import { S } from "../src/state";
import { put } from "../src/db/idb";
import { hojaRestaurarHTML, initRestoreInput, restaurar } from "../src/backup/restore";
import { RespaldoInvalido } from "../src/backup/validar";
import { usarPrueba } from "../src/db/blobs";

const bytesZip = () => {
  const b = atob(ZIP.slice(ZIP.indexOf(",") + 1)),
    a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
};
const archivoZip = () =>
  new File([bytesZip()], "mi-ganado-respaldo-2026-12-15.zip", { type: "application/zip" });

/** Espera hasta que `f` dé algo (las hojas se abren después de leer el archivo). */
async function esperar<T>(f: () => T | null | undefined, que: string): Promise<T> {
  for (let i = 0; i < 200; i++) {
    const v = f();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error("No apareció: " + que);
}
/** La hoja de arriba. */
const hoja = () => [...document.querySelectorAll<HTMLElement>(".overlay .sheet")].at(-1) ?? null;
/** Espera una hoja cuyo título contenga `titulo` y la devuelve. */
const hojaCon = (titulo: string) =>
  esperar(
    () => {
      const s = hoja();
      return s?.querySelector("h3")?.textContent?.includes(titulo) ? s : null;
    },
    "hoja «" + titulo + "»",
  );
/** Toca el botón con ese texto en la hoja de arriba. */
async function tocarBoton(texto: string) {
  const b = await esperar(
    () =>
      [...(hoja()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
        (x) => x.textContent === texto,
      ),
    "botón «" + texto + "»",
  );
  // Lo que sigue a cada toque espera su propia condición (hojaCon o el fin de restaurar).
  b.click();
}
const toast = () => document.querySelector("#toast")!.textContent;
const ids = async (t: "animals" | "photos" | "full" | "events" | "reminders") =>
  (await filas(t)).map((x) => x.id).sort();
/** Lo que hay en la base: para comprobar que «no se cambió nada». */
const foto = async () =>
  JSON.stringify(
    await Promise.all((["animals", "photos", "events", "reminders"] as const).map(ids)),
  );

let antes = "";
beforeAll(() => {
  URL.revokeObjectURL = () => {};
  HTMLAnchorElement.prototype.click = function () {};
});
beforeEach(async () => {
  await montarApp();
  await sinCuentas(); // el aviso de «antes de las cuentas» se prueba aparte, al final
  // Un animal propio que no está en el respaldo: Reemplazar lo borra y Combinar lo conserva.
  const mio = { ...S.animals[0], id: "propio", arete: "999" };
  await put("animals", mio);
  S.animals.push(mio);
  espacio.quota = 0;
  espacio.usage = 0;
  fotos.fallo = null;
  usarPrueba(async () => true);
  respaldo.falla = false;
  antes = await foto();
});
const TextEncoderJsdom = globalThis.TextEncoder;
afterEach(async () => {
  globalThis.TextEncoder = TextEncoderJsdom;
  const { cerrarHojas } = await import("../src/ui/sheet");
  cerrarHojas();
});

test("un archivo que no es respaldo: hoja de error con el motivo y no cambia nada", async () => {
  await restaurar(new File(["<html><script>x</script></html>"], "respaldo.zip"));
  const s = await hojaCon("no es un respaldo de Mi Ganado");
  expect(s.textContent).toContain("No se cambió nada.");
  expect(await foto()).toBe(antes);
});

test("si el navegador no guarda fotos (Blob) y el respaldo las trae, avisa antes de empezar y no cambia nada", async () => {
  const p = vi.fn(async () => false);
  usarPrueba(p);
  await restaurar(archivoZip());
  expect(p).toHaveBeenCalledTimes(2); // reintentó una vez antes de bloquear
  const s = await hojaCon("no puede guardar fotos");
  expect(s.textContent).toContain("Actualiza el sistema del celular");
  expect(s.textContent).toContain("Este respaldo trae fotos: no se cambió nada.");
  expect(await foto()).toBe(antes);
});

test("un archivo que el celular no deja leer (se movió, sin permiso): su propio mensaje, no «dañado»", async () => {
  class Movido extends File {
    override slice() {
      return {
        arrayBuffer: () => Promise.reject(new DOMException("movido", "NotReadableError")),
      } as unknown as Blob;
    }
  }
  await restaurar(new Movido([new Uint8Array(5000)], "mi-ganado-respaldo-2026-03-10.zip"));
  const s = await hojaCon("No se pudo leer el archivo.");
  expect(s.textContent).toContain("elígelo otra vez");
  expect(s.textContent).toContain("No se cambió nada. Código: SIN-LECTURA.");
  expect(s.textContent).not.toContain("dañado");
  expect(await foto()).toBe(antes);
});

test("la hoja dice qué trae el archivo; Cancelar no cambia nada", async () => {
  const p = restaurar(archivoZip());
  const s = await hojaCon("Restaurar respaldo");
  expect(s.textContent).toContain("3 animales y 3 fotos. Respaldo del");
  await tocarBoton("Cancelar");
  await p;
  expect(await foto()).toBe(antes);
});

test("Reemplazar con datos y sin respaldo de hoy pregunta antes; Cancelar no cambia nada", async () => {
  const p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  const s = await hojaCon("¿Guardar primero un respaldo?");
  expect(s.textContent).toContain("Todavía no has hecho ningún respaldo.");
  await tocarBoton("Cancelar");
  await p;
  expect(await foto()).toBe(antes);
});

test("Reemplazar sin guardar: deja solo lo del archivo y lo dice", async () => {
  const p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  await hojaCon("¿Guardar primero un respaldo?");
  await tocarBoton("Reemplazar sin guardar");
  await p;
  expect(await ids("animals")).toEqual(["a1", "a2", "a3"]);
  expect(await ids("photos")).toEqual(await ids("full"));
  expect(toast()).toBe("Respaldo restaurado");
  expect(hoja()).toBeNull();
  expect(S.animals.map((a) => a.id).sort()).toEqual(["a1", "a2", "a3"]);
});

test("Guardar respaldo primero: lo prepara, lo entrega, anota la fecha y después reemplaza", async () => {
  // El Blob de jsdom no tiene arrayBuffer(), que el ZIP usa para el CRC: miniaturas con el de Node
  // (Response viene de Node; jsdom no lo trae).
  // TextEncoder da un Uint8Array de otro «realm» que crearZip no reconoce: se copia a uno de aquí.
  for (const f of S.photos)
    f.thumb = await new Response("jpeg", { headers: { "content-type": "image/jpeg" } }).blob();
  globalThis.TextEncoder = class extends TextEncoderJsdom {
    override encode(t?: string) {
      return new Uint8Array(super.encode(t));
    }
  };
  const p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  await hojaCon("¿Guardar primero un respaldo?");
  await tocarBoton("Guardar respaldo primero");
  expect((await hojaCon("Respaldo listo")).textContent).toMatch(/Respaldo listo \(\d+\.\d MB\)/);
  await tocarBoton("Guardar / compartir archivo");
  await hojaCon("Respaldo compartido");
  expect((await filas("meta")).map((m) => m.k)).toEqual(["lastBackup"]);
  await tocarBoton("Reemplazar ahora");
  await p;
  expect(await ids("animals")).toEqual(["a1", "a2", "a3"]);
});

test("si no se puede preparar el respaldo previo, lo dice y no reemplaza", async () => {
  respaldo.falla = true;
  const p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  await hojaCon("¿Guardar primero un respaldo?");
  await tocarBoton("Guardar respaldo primero");
  expect((await hojaCon("No se pudo preparar el respaldo")).textContent).toContain(
    "No se cambió nada.",
  );
  await tocarBoton("Cancelar");
  await p;
  expect(await foto()).toBe(antes);
});

test("con un respaldo de hoy, Reemplazar no pregunta", async () => {
  S.lastBackup = new Date().toISOString();
  const p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  await p;
  expect(await ids("animals")).toEqual(["a1", "a2", "a3"]);
});

test("Combinar con ids repetidos pide confirmar: Cancelar no cambia nada; Combinar conserva lo propio", async () => {
  let p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Combinar con lo que ya tengo");
  expect((await hojaCon("Se van a reemplazar")).textContent).toMatch(
    /Se van a reemplazar \d+ registros de este celular/,
  );
  await tocarBoton("Cancelar");
  await p;
  expect(await foto()).toBe(antes);

  p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Combinar con lo que ya tengo");
  await hojaCon("Se van a reemplazar");
  await tocarBoton("Combinar");
  await p;
  expect(await ids("animals")).toEqual(["a1", "a2", "a3", "propio"]);
});

test("sin espacio en el celular: dice cuánto falta y no cambia nada", async () => {
  espacio.quota = 1000;
  espacio.usage = 990;
  S.lastBackup = new Date().toISOString();
  const p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  await p;
  expect((await hojaCon("No hay espacio suficiente")).textContent).toMatch(/faltan unos \d+ MB/);
  expect(await foto()).toBe(antes);
});

test("una foto dañada a mitad: «El respaldo está dañado» y no cambia nada", async () => {
  fotos.fallo = new RespaldoInvalido("crc");
  S.lastBackup = new Date().toISOString();
  const p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  await p;
  expect((await hojaCon("El respaldo está dañado")).textContent).toContain("No se cambió nada.");
  expect(await foto()).toBe(antes);
  expect(await filas("etapa")).toEqual([]);
});

test("otro fallo al restaurar: mensaje general y no cambia nada", async () => {
  fotos.fallo = new Error("se cayó");
  S.lastBackup = new Date().toISOString();
  const p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  await p;
  expect((await hojaCon("No se pudo restaurar el respaldo")).textContent).toContain(
    "No se cambió nada.",
  );
  expect(await foto()).toBe(antes);
});

test("elegir el archivo en «Restaurar» abre la hoja y deja el campo listo para elegir otra vez", async () => {
  initRestoreInput();
  const input = document.querySelector<HTMLInputElement>("#inRestore")!;
  Object.defineProperty(input, "files", { configurable: true, value: [archivoZip()] });
  input.dispatchEvent(new Event("change"));
  await hojaCon("Restaurar respaldo");
  expect(input.value).toBe("");
  await tocarBoton("Cancelar");
});

test("tocar fuera de la hoja de restaurar o de «¿Guardar primero?» es como Cancelar", async () => {
  let p = restaurar(archivoZip());
  (await hojaCon("Restaurar respaldo")).parentElement!.click();
  await p;
  expect(hoja()).toBeNull();

  p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  const s = await hojaCon("¿Guardar primero un respaldo?");
  s.querySelector("p")!.click(); // dentro de la hoja pero no en un botón: no hace nada
  expect(hoja()).toBe(s);
  s.parentElement!.click();
  await p;
  expect(hoja()).toBeNull();
  expect(await foto()).toBe(antes);
});

test("Combinar con un solo id repetido lo dice en singular", async () => {
  S.animals = S.animals.filter((a) => a.id === "a1");
  S.events = [];
  S.reminders = [];
  S.photos = [];
  const p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Combinar con lo que ya tengo");
  await hojaCon("Se va a reemplazar 1 registro de este celular");
  await tocarBoton("Cancelar");
  await p;
});

test("un respaldo de más de 300 MB avisa cuánto puede tardar; Cancelar no cambia nada, Empezar restaura", async () => {
  S.lastBackup = new Date().toISOString();
  const grande = () =>
    Object.defineProperty(
      Object.assign(new File(["x"], "grande.zip"), { real: archivoZip() }),
      "size",
      { value: 400 * 1048576 },
    );
  let p = restaurar(grande());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  expect((await hojaCon("Este respaldo es grande: 400 MB y 3 fotos")).textContent).toContain(
    "¿Empezar ahora?",
  );
  await tocarBoton("Cancelar");
  await p;
  expect(await foto()).toBe(antes);

  p = restaurar(grande());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  await hojaCon("Este respaldo es grande");
  await tocarBoton("Empezar");
  await p;
  expect(await ids("animals")).toEqual(["a1", "a2", "a3"]);
});

test("sin fecha válida en el archivo, la hoja no inventa una", () => {
  expect(hojaRestaurarHTML({ animals: [1], photos: [], fecha: "" })).toContain(
    "1 animal y 0 fotos.</p>",
  );
  expect(hojaRestaurarHTML({ animals: [], photos: [], fecha: "ayer" })).not.toContain(
    "Respaldo del",
  );
});

// Cuentas (F2): reemplazar con un respaldo de antes de las cuentas las borraría.
test("con cuentas en el celular, Reemplazar con un respaldo viejo avisa primero; Cancelar no cambia nada", async () => {
  const gasto = {
    id: "m1",
    creado: 1,
    tipo: "gasto" as const,
    fecha: "2026-12-01",
    monto: 5000,
    categoriaId: "fija-transporte",
    detalle: "",
    animalId: "",
    origen: "manual" as const,
    refId: "",
  };
  await put("movimientos", gasto);
  S.movimientos = [gasto];
  const p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  const s = await hojaCon("Este respaldo es de antes de las cuentas");
  expect(s.querySelector("h3")!.textContent).toBe(
    "Este respaldo es de antes de las cuentas: si reemplazas, se borran tus gastos, ingresos, ventas, alquileres y pagos. ¿Reemplazar de todos modos?",
  );
  await tocarBoton("Cancelar");
  await p;
  expect(await foto()).toBe(antes);
  expect((await filas("movimientos")).map((m) => m.id)).toEqual(["m1"]);
});

test("con cuentas, aceptar el aviso sigue con «¿Guardar primero?» y reemplaza; Combinar no avisa", async () => {
  const gasto = {
    id: "m1",
    creado: 1,
    tipo: "gasto" as const,
    fecha: "2026-12-01",
    monto: 5000,
    categoriaId: "fija-transporte",
    detalle: "",
    animalId: "",
    origen: "manual" as const,
    refId: "",
  };
  await put("movimientos", gasto);
  S.movimientos = [gasto];
  // Combinar: sin aviso, las cuentas quedan.
  let p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Combinar con lo que ya tengo");
  await hojaCon("¿Combinar de todos modos?"); // los animales del ejemplo ya están: se sobrescriben
  await tocarBoton("Combinar");
  await p;
  expect((await filas("movimientos")).map((m) => m.id)).toEqual(["m1"]);
  // Reemplazar: aviso, después «¿Guardar primero?» (cuenta el gasto), y se borran.
  p = restaurar(archivoZip());
  await hojaCon("Restaurar respaldo");
  await tocarBoton("Reemplazar todo lo que hay ahora");
  await hojaCon("Este respaldo es de antes de las cuentas");
  await tocarBoton("Reemplazar");
  const g = await hojaCon("¿Guardar primero un respaldo?");
  expect(g.textContent).toContain("y 1 gasto o ingreso");
  await tocarBoton("Reemplazar sin guardar");
  await p;
  expect(await filas("movimientos")).toEqual([]);
  expect(S.movimientos).toEqual([]);
});
