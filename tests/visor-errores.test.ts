// @vitest-environment jsdom
// Abrir el visor de fotos lee las fotos completas de la base. Si esa lectura falla, el usuario tiene
// que ver un aviso (antes el error quedaba sin atender y al tocar la foto no pasaba nada). Y un doble
// toque, mientras se leen las fotos, no abre dos visores.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ir, montarApp, tocar } from "./a11y-entorno";
import { cerrarHojas } from "../src/ui/sheet";
import { cerrarVisor } from "../src/ui/lightbox";

const hoja = () => [...document.querySelectorAll<HTMLElement>(".overlay .sheet")].at(-1) ?? null;
async function esperar(f: () => boolean, que: string) {
  for (let i = 0; i < 200; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error("No pasó: " + que);
}

beforeAll(montarApp);
beforeEach(async () => {
  await montarApp();
  await ir("animal-a1");
});
afterEach(() => {
  vi.restoreAllMocks();
  cerrarHojas();
  cerrarVisor();
});

test("si no se pueden leer las fotos, avisa y no abre el visor", async () => {
  vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(() => {
    throw new DOMException("se cayó", "UnknownError");
  });
  tocar('.grid [data-act="open-photo"]');
  await esperar(() => !!hoja(), "aviso");
  expect(hoja()!.textContent).toContain("No se pudieron abrir las fotos.");
  expect(document.querySelector(".lb")).toBeNull();
});

test("doble toque en una foto abre un solo visor", async () => {
  const b = document.querySelector<HTMLElement>('.grid [data-act="open-photo"]')!;
  b.click();
  b.click();
  for (let i = 0; i < 100 && !document.querySelector(".lb"); i++)
    await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 30));
  expect(document.querySelectorAll(".lb")).toHaveLength(1);
});
