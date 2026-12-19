// Crear y entregar el respaldo: cuánto pesará, la descarga cuando no se puede compartir, la fecha
// del último respaldo y el avance al armarlo. Compartir y cancelar están en avisos-ios.test.ts.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { put } from "../src/db/idb";
import { S, loadAll } from "../src/state";
import { BYTES_FOTO } from "../src/backup/duracion";
import {
  buildBackup,
  bytesUsados,
  descargar,
  entregarRespaldo,
  markBackup,
} from "../src/backup/export";
import { leerArchivoRespaldo } from "../src/backup/leer";
import { baseNueva, conexion, filas } from "./helpers";
import type { Animal, Foto } from "../src/model/types";

/** DOM mínimo: el toast, la línea «Último respaldo» y lo que hace falta para descargar. */
let toast: { textContent: string; hidden: boolean },
  lastbk: { textContent: string } | null,
  enlaces: { href: string; download: string; click: () => void; remove: () => void }[];
const navOriginal = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const conNavegador = (n: object) =>
  Object.defineProperty(globalThis, "navigator", { value: n, configurable: true });
beforeEach(async () => {
  await baseNueva();
  S.photos = [];
  S.lastBackup = null;
  toast = { textContent: "", hidden: true };
  lastbk = { textContent: "Todavía no has hecho ningún respaldo." };
  enlaces = [];
  vi.stubGlobal("document", {
    querySelector: (s: string) => (s === "#toast" ? toast : s === "#lastbk" ? lastbk : null),
    createElement: () => {
      const a = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
      enlaces.push(a);
      return a;
    },
    body: { appendChild: () => {} },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (navOriginal) Object.defineProperty(globalThis, "navigator", navOriginal);
});

const archivo = new File(["x"], "mi-ganado-respaldo-2026-12-15.zip", { type: "application/zip" });
const jpeg = (n: number) =>
  new Blob([new Uint8Array([0xff, 0xd8, 0xff, n])], { type: "image/jpeg" });
const foto = (id: string, thumb?: Blob): Foto => ({
  id,
  animalId: "a1",
  fecha: "2026-01-01",
  nota: "",
  thumb: thumb as Blob,
  creado: 1,
});

test("cuánto pesará: lo que dice el navegador; si no lo sabe o falla, las fotos por un peso típico", async () => {
  S.photos = [foto("p1"), foto("p2")];
  conNavegador({ storage: { estimate: async () => ({ usage: 12345 }) } });
  expect(await bytesUsados()).toBe(12345);
  conNavegador({ storage: { estimate: async () => ({ usage: 0 }) } });
  expect(await bytesUsados()).toBe(2 * BYTES_FOTO);
  conNavegador({
    storage: {
      estimate: async () => {
        throw new Error("no");
      },
    },
  });
  expect(await bytesUsados()).toBe(2 * BYTES_FOTO);
  conNavegador({});
  expect(await bytesUsados()).toBe(2 * BYTES_FOTO);
});

test("sin hoja de compartir, se descarga el archivo, se anota la fecha y lo dice", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const revocar = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:respaldo");
  conNavegador({});
  expect(await entregarRespaldo(archivo)).toBe(true);
  expect(enlaces).toHaveLength(1);
  expect(enlaces[0]).toMatchObject({ href: "blob:respaldo", download: archivo.name });
  expect(enlaces[0].click).toHaveBeenCalledOnce();
  expect(enlaces[0].remove).toHaveBeenCalledOnce();
  expect(toast.textContent).toBe("Respaldo descargado");
  expect(lastbk!.textContent).toBe("Último respaldo: hoy.");
  expect((await filas("meta")).map((m) => m.k)).toEqual(["lastBackup"]);
  // La URL temporal se suelta un minuto después: con un respaldo grande, la descarga puede tardar
  // en empezar (en iOS se abre antes una vista previa) y soltarla antes la cortaría.
  expect(revocar).not.toHaveBeenCalled();
  vi.advanceTimersByTime(59_999);
  expect(revocar).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(revocar).toHaveBeenCalledWith("blob:respaldo");
});

test("si compartir falla por otra cosa que cancelar, se descarga igual", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:respaldo");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  conNavegador({
    canShare: () => true,
    share: async () => {
      throw new DOMException("no permitido", "NotAllowedError");
    },
  });
  expect(await entregarRespaldo(archivo)).toBe(true);
  expect(enlaces).toHaveLength(1);
  expect(toast.textContent).toBe("Respaldo descargado");
});

test("si el celular no puede compartir archivos, se descarga", async () => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:respaldo");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const share = vi.fn();
  conNavegador({ canShare: () => false, share });
  expect(await entregarRespaldo(archivo)).toBe(true);
  expect(share).not.toHaveBeenCalled();
  expect(enlaces).toHaveLength(1);
});

test("si no se puede anotar la fecha (sin espacio), el respaldo no falla y la pantalla dice «hoy»", async () => {
  const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
  conexion().close(); // cualquier escritura falla
  await expect(markBackup()).resolves.toBeUndefined();
  expect(aviso).toHaveBeenCalledWith("No se pudo anotar la fecha del respaldo:", expect.anything());
  expect(S.lastBackup).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(lastbk!.textContent).toBe("Último respaldo: hoy.");
});

test("fuera de la pestaña Respaldo (sin la línea del último respaldo) igual anota la fecha", async () => {
  lastbk = null;
  await markBackup();
  expect((await filas("meta")).map((m) => m.k)).toEqual(["lastBackup"]);
});

test("el avance cuenta las fotos; una foto sin completa ni miniatura no entra (no hay nada que guardar)", async () => {
  await put("animals", {
    id: "a1",
    creado: 1,
    portadaId: null,
    arete: "1",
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
  } satisfies Animal);
  await put("photos", foto("p1", jpeg(1)));
  await put("photos", foto("p2", jpeg(2)));
  await put("full", { id: "p2", blob: jpeg(22) });
  await loadAll();
  S.photos.push(foto("vacia"));
  const avance: [number, number][] = [];
  const zip = await buildBackup(new Date("2026-12-15T12:00:00Z"), (h, t) => avance.push([h, t]));
  expect(avance.at(-1)).toEqual([2, 2]);
  expect(avance.every(([h, t]) => h >= 0 && h <= t && t === 2)).toBe(true);
  const r = await leerArchivoRespaldo(zip);
  expect(r.photos.map((p) => p.id)).toEqual(["p1", "p2"]);
  expect([...new Uint8Array(await (await r.leerFoto("p2")).arrayBuffer())]).toEqual([
    0xff, 0xd8, 0xff, 22,
  ]);
});

test("descargar suelta la URL aunque nadie espere", () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const revocar = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
  descargar(archivo);
  vi.runAllTimers();
  expect(revocar).toHaveBeenCalledOnce();
});
