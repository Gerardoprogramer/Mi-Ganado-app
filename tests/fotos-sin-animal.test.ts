// @vitest-environment jsdom
// Fotos para un animal que ya no está (se borró desde otra ventana o mientras se elegían): no se
// guarda nada, el aviso «Guardando foto…» no se queda un minuto y el usuario sabe qué pasó.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";

vi.mock("../src/photos/process", async (orig) => ({
  ...(await orig<typeof import("../src/photos/process")>()),
  procesarFoto: async (f: Blob) => ({ full: f, thumb: new Blob(["mini"], { type: "image/jpeg" }) }),
}));

import { montarApp } from "./a11y-entorno";
import { filas } from "./helpers";
import { ui } from "../src/state";
import { initPhotoInputs } from "../src/photos/intake";
import { cerrarHojas } from "../src/ui/sheet";

const toast = () => document.querySelector<HTMLElement>("#toast")!;
const hoja = () => [...document.querySelectorAll<HTMLElement>(".overlay .sheet")].at(-1) ?? null;

beforeAll(async () => {
  await montarApp();
  initPhotoInputs();
});
beforeEach(montarApp);
afterEach(() => cerrarHojas());

test("animal que ya no existe: avisa, quita «Guardando foto…» y no guarda nada", async () => {
  const antes = (await filas("photos")).length;
  ui.target = { type: "animal", id: "no-existe" };
  const input = document.querySelector<HTMLInputElement>("#inCam")!;
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [new File([new Uint8Array([1])], "vaca.jpg", { type: "image/jpeg" })],
  });
  input.dispatchEvent(new Event("change"));
  for (let i = 0; i < 100 && !hoja(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(hoja()?.textContent).toContain("Este animal ya no está.");
  expect(toast().hidden).toBe(true);
  expect((await filas("photos")).length).toBe(antes);
});
