// @vitest-environment jsdom
// Recibir fotos de la cámara o la galería, desde los campos de archivo de index.html: al borrador del
// animal nuevo o a un animal ya guardado, con la fecha de cada una y los mensajes si alguna falla.
// La foto no se recodifica (jsdom no tiene canvas): las que se llaman «heic» fallan como en Android.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";

const repo = vi.hoisted(() => ({ falla: false }));
vi.mock("../src/photos/process", async (orig) => {
  const o = await orig<typeof import("../src/photos/process")>();
  return {
    ...o,
    procesarFoto: async (f: File) => {
      if (f.name.includes("heic")) throw new o.FotoIlegible();
      if (f.name.includes("rota")) throw new Error("canvas");
      return { full: f, thumb: new Blob(["mini"], { type: "image/jpeg" }) };
    },
  };
});
vi.mock("../src/db/repo", async (orig) => {
  const o = await orig<typeof import("../src/db/repo")>();
  return {
    ...o,
    agregarFotos: (...a: Parameters<typeof o.agregarFotos>) =>
      repo.falla ? Promise.reject(new Error("se cayó")) : o.agregarFotos(...a),
  };
});

import { ir, montarApp } from "./a11y-entorno";
import { hayTrabajo } from "../src/lib/ocupado";
import { fijarDia, filas, hastaQue } from "./helpers";
import { ui } from "../src/state";
import { today } from "../src/lib/dates";
import { initPhotoInputs } from "../src/photos/intake";
import { cerrarHojas } from "../src/ui/sheet";
import { usarPrueba } from "../src/db/blobs";

const MARZO = new Date(2026, 2, 5, 10).getTime();
const archivo = (nombre: string) =>
  new File([new Uint8Array([1, 2, 3])], nombre + ".jpg", {
    type: "image/jpeg",
    lastModified: MARZO,
  });
const toast = () => document.querySelector("#toast")!.textContent;
const hoja = () => document.querySelector<HTMLElement>(".overlay .sheet");

/** Elige `files` en el campo de la cámara o de la galería, como el celular, y espera a que termine. */
async function elegir(campo: "inCam" | "inGal", files: File[]) {
  const input = document.querySelector<HTMLInputElement>("#" + campo)!;
  Object.defineProperty(input, "files", { configurable: true, value: files });
  input.dispatchEvent(new Event("change"));
  expect(input.value).toBe("");
  // Termina cuando acaba el trabajo de las fotos (conTrabajo en intake.ts). Antes miraba el mensaje
  // con un tope de vueltas y seguía en silencio si no terminaba.
  await hastaQue(() => !hayTrabajo(), "terminar de guardar las fotos");
}
const fotosDe = async (id: string) => (await filas("photos")).filter((p) => p.animalId === id);

beforeAll(async () => {
  await montarApp();
  initPhotoInputs();
});
// «Hoy» fijo: la prueba compara con today() y no depende del reloj real (ni de la medianoche).
beforeEach(() => {
  fijarDia(2026, 12, 15);
});
afterEach(() => vi.useRealTimers());
beforeEach(async () => {
  await montarApp();
  cerrarHojas();
  repo.falla = false;
  usarPrueba(async () => true);
  ui.target = null;
  document.querySelector("#toast")!.textContent = "";
});

test("cámara en la ficha: guarda la foto con la fecha de hoy, completa y miniatura, y lo dice", async () => {
  await ir("animal-a1");
  const antes = (await fotosDe("a1")).length;
  ui.target = { type: "animal", id: "a1" };
  await elegir("inCam", [archivo("vaca")]);
  const ahora = await fotosDe("a1");
  expect(ahora).toHaveLength(antes + 1);
  const nueva = ahora.sort((a, b) => b.creado - a.creado)[0];
  expect(nueva.fecha).toBe(today());
  expect((await filas("full")).map((f) => f.id)).toContain(nueva.id);
  expect(toast()).toBe("Foto guardada");
});

test("galería: la fecha sale del archivo (sin EXIF, la de modificación) y varias dicen «Fotos guardadas»", async () => {
  ui.target = { type: "animal", id: "a2" };
  const antes = (await fotosDe("a2")).length;
  await elegir("inGal", [archivo("una"), archivo("otra")]);
  const ahora = await fotosDe("a2");
  expect(ahora).toHaveLength(antes + 2);
  expect(ahora.filter((p) => p.fecha === "2026-03-05")).toHaveLength(2);
  expect(toast()).toBe("Fotos guardadas");
});

test("si una no se abre (HEIC), se guardan las demás y una hoja explica por qué", async () => {
  ui.target = { type: "animal", id: "a2" };
  const antes = (await fotosDe("a2")).length;
  await elegir("inGal", [archivo("buena"), archivo("foto-heic")]);
  expect(await fotosDe("a2")).toHaveLength(antes + 1);
  expect(hoja()!.textContent).toContain("Se guardó 1 foto, pero 1 no se pudo abrir.");
  expect(hoja()!.textContent).toContain("HEIC");
});

test("si ninguna se puede abrir, no cambia nada y lo dice", async () => {
  ui.target = { type: "animal", id: "a2" };
  const antes = await filas("photos");
  await elegir("inGal", [archivo("rota")]);
  expect(await filas("photos")).toEqual(antes);
  expect(hoja()!.textContent).toContain("No se pudo abrir la foto.");
  expect(hoja()!.textContent).toContain("No se cambió nada.");
});

test("si guardar falla, no cambia nada y lo dice", async () => {
  repo.falla = true;
  ui.target = { type: "animal", id: "a2" };
  const antes = await filas("photos");
  await elegir("inCam", [archivo("vaca")]);
  expect(await filas("photos")).toEqual(antes);
  expect(hoja()!.textContent).toContain("No se pudo guardar la foto.");
});

test("la prueba de fotos (Blob) corre al guardar la primera foto, no al abrir, y una sola vez", async () => {
  const p = vi.fn(async () => true);
  usarPrueba(p);
  await montarApp();
  expect(p).not.toHaveBeenCalled();
  ui.target = { type: "animal", id: "a2" };
  await elegir("inCam", [archivo("vaca")]);
  await elegir("inGal", [archivo("otra")]);
  expect(p).toHaveBeenCalledTimes(1);
  expect(toast()).toBe("Foto guardada");
});

test("si la primera prueba falla (celular lento) y la segunda no, la foto se guarda", async () => {
  const r = [false, true];
  const p = vi.fn(async () => r.shift()!);
  usarPrueba(p);
  ui.target = { type: "animal", id: "a2" };
  const antes = (await fotosDe("a2")).length;
  await elegir("inCam", [archivo("vaca")]);
  expect(p).toHaveBeenCalledTimes(2);
  expect(await fotosDe("a2")).toHaveLength(antes + 1);
  expect(hoja()).toBeNull();
});

test("si el navegador no guarda fotos (Blob), no se queda en «Guardando foto…»: avisa y no cambia nada", async () => {
  const p = vi.fn(async () => false);
  usarPrueba(p);
  ui.target = { type: "animal", id: "a2" };
  const antes = await filas("photos");
  await elegir("inCam", [archivo("vaca")]);
  expect(await filas("photos")).toEqual(antes);
  expect(p).toHaveBeenCalledTimes(2); // reintentó una vez antes de bloquear
  expect(hoja()!.textContent).toContain("no puede guardar fotos");
  expect(hoja()!.textContent).toContain("Los animales y los registros sí se guardan.");
  expect(document.querySelector<HTMLElement>("#toast")!.hidden).toBe(true); // «Guardando…» se fue
  // La segunda vez ya lo sabe: avisa sin volver a probar.
  cerrarHojas();
  await elegir("inGal", [archivo("otra")]);
  expect(p).toHaveBeenCalledTimes(2);
  expect(hoja()!.textContent).toContain("no puede guardar fotos");
});

test("animal nuevo: las fotos van al borrador y se ven en el formulario, sin guardar nada todavía", async () => {
  await ir("nuevo");
  const antes = await filas("photos");
  ui.target = { type: "draft" };
  await elegir("inCam", [archivo("ternero")]);
  await elegir("inGal", [archivo("a"), archivo("b")]);
  expect(ui.draft!.photos).toHaveLength(3);
  expect(ui.draft!.photos.map((p) => p.fecha)).toEqual([today(), "2026-03-05", "2026-03-05"]);
  expect(document.querySelectorAll("#draftph img")).toHaveLength(3);
  expect(toast()).toBe("Fotos agregadas");
  expect(await filas("photos")).toEqual(antes);
});

test("sin destino o sin archivos no hace nada; con un animal que ya no existe, no guarda y avisa", async () => {
  const antes = await filas("photos");
  ui.target = null;
  await elegir("inCam", [archivo("x")]);
  ui.target = { type: "animal", id: "a1" };
  await elegir("inGal", []);
  expect(hoja()).toBeNull();
  ui.target = { type: "animal", id: "no-existe" };
  await elegir("inCam", [archivo("x")]);
  expect(await filas("photos")).toEqual(antes);
  expect(hoja()?.textContent).toContain("Este animal ya no está.");
});
