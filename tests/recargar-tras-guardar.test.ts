// @vitest-environment jsdom
// Después de guardar, la app vuelve a leer la base (loadAll). Si esa lectura falla, el cambio YA quedó
// guardado: el mensaje no puede decir «No se cambió nada» (el usuario lo repetiría y quedaría doble),
// y ningún error puede quedar sin atender (el usuario no vería nada).
import ZIP from "./fixtures/respaldo-v2.zip?inline";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";

vi.mock("../src/photos/process", async (orig) => ({
  ...(await orig<typeof import("../src/photos/process")>()),
  procesarFoto: async (f: Blob) => ({ full: f, thumb: new Blob(["mini"], { type: "image/jpeg" }) }),
}));

import { ir, montarApp, sinCuentas, tanda, tocar } from "./a11y-entorno";
import { filas } from "./helpers";
import { S, ui } from "../src/state";
import { initPhotoInputs } from "../src/photos/intake";
import { restaurar } from "../src/backup/restore";
import { cerrarHojas } from "../src/ui/sheet";

const MENSAJE = "El cambio quedó guardado, pero la pantalla no se pudo actualizar.";
const hoja = () => [...document.querySelectorAll<HTMLElement>(".overlay .sheet")].at(-1) ?? null;
const textoHoja = () => hoja()?.textContent ?? "";
async function esperar(f: () => boolean, que: string) {
  for (let i = 0; i < 200; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error("No pasó: " + que);
}
/**
 * Espera a que la app termine de cambiar a la pantalla `hash` (cambio de hash y render). Así lo que se
 * revisa después es el estado final, no lo que se alcanzó a ver antes de cambiar de pantalla.
 */
async function despuesDeIrA(hash: RegExp) {
  await esperar(() => hash.test(location.hash.slice(1)), "cambiar a " + hash);
  for (let i = 0; i < 5; i++) await tanda();
}
/** Desde ahora, leer tablas enteras (lo que hace loadAll) falla. */
const romperLectura = () =>
  vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(() => {
    throw new DOMException("se cayó", "UnknownError");
  });

beforeAll(async () => {
  await montarApp();
  initPhotoInputs();
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await montarApp();
  await sinCuentas();
  cerrarHojas();
});
afterEach(() => {
  vi.restoreAllMocks();
  cerrarHojas();
});

test("animal nuevo: queda guardado una vez y el mensaje no dice «No se pudo guardar»", async () => {
  await ir("nuevo");
  (document.querySelector("#f-arete") as HTMLInputElement).value = "777";
  romperLectura();
  document.querySelector<HTMLFormElement>("#fa")!.requestSubmit();
  // Después de guardar se va a la ficha: el aviso tiene que seguir a la vista ahí.
  await despuesDeIrA(/^animal-/);
  expect(textoHoja()).toContain(MENSAJE);
  expect(textoHoja()).not.toContain("No se pudo guardar");
  vi.restoreAllMocks();
  expect((await filas("animals")).filter((a) => a.arete === "777")).toHaveLength(1);
});

test("registro nuevo: avisa con la hoja, sin errores sin atender", async () => {
  await ir("animal-a1");
  tocar('[data-act="ev-new"]');
  romperLectura();
  hoja()!.querySelector("form")!.requestSubmit();
  await esperar(() => textoHoja().includes(MENSAJE), "aviso");
  vi.restoreAllMocks();
  expect((await filas("events")).length).toBe(S.events.length + 1);
});

test("eliminar un animal: el aviso sigue a la vista en la lista, sin errores sin atender", async () => {
  await ir("animal-a2");
  tocar('[data-act="del-animal"]');
  await esperar(() => !!hoja(), "confirmación");
  romperLectura();
  tocar('[data-x="y"]', hoja()!);
  await despuesDeIrA(/^$/);
  expect(textoHoja()).toContain(MENSAJE);
  vi.restoreAllMocks();
  expect((await filas("animals")).map((a) => a.id)).not.toContain("a2");
});

test("borrar todo: el aviso sigue a la vista en la lista", async () => {
  await ir("ajustes");
  tocar('[data-act="wipe"]');
  await esperar(() => !!hoja()?.querySelector('[data-x="y"]'), "primera confirmación");
  tocar('[data-x="y"]', hoja()!);
  await esperar(
    () => !!hoja()?.textContent?.includes("no se puede deshacer"),
    "segunda confirmación",
  );
  romperLectura();
  tocar('[data-x="y"]', hoja()!);
  await despuesDeIrA(/^$/);
  expect(textoHoja()).toContain(MENSAJE);
  vi.restoreAllMocks();
  expect(await filas("animals")).toEqual([]);
});

test("fotos de un animal: el mensaje no dice «No se cambió nada» si se guardaron", async () => {
  await ir("animal-a1");
  const antes = (await filas("photos")).length;
  ui.target = { type: "animal", id: "a1" };
  const input = document.querySelector<HTMLInputElement>("#inCam")!;
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [new File([new Uint8Array([1])], "vaca.jpg", { type: "image/jpeg" })],
  });
  romperLectura();
  input.dispatchEvent(new Event("change"));
  await esperar(() => !!hoja(), "hoja de aviso");
  expect(textoHoja()).toContain(MENSAJE);
  expect(textoHoja()).not.toContain("No se cambió nada");
  vi.restoreAllMocks();
  expect((await filas("photos")).length).toBe(antes + 1);
});

test("restaurar: si ya se restauró, no dice «No se pudo restaurar»", async () => {
  S.lastBackup = new Date().toISOString();
  const b = atob(ZIP.slice(ZIP.indexOf(",") + 1)),
    a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  romperLectura();
  const fin = restaurar(new File([a], "mi-ganado-respaldo.zip", { type: "application/zip" }));
  await esperar(() => !!hoja()?.querySelector('[data-x="rep"]'), "hoja de restaurar");
  tocar('[data-x="rep"]', hoja()!);
  await fin;
  await tanda();
  expect(textoHoja()).toContain(MENSAJE);
  expect(textoHoja()).not.toContain("No se pudo restaurar");
});
