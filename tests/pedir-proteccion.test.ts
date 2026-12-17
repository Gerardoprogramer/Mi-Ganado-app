// @vitest-environment jsdom
// «Pedir protección de datos»: el usuario tocó el botón, así que siempre ve una respuesta,
// también si el navegador falla al pedirla (antes el error se tragaba en silencio).
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { ir, montarApp, tanda, tocar } from "./a11y-entorno";

const toast = () => document.querySelector("#toast")!.textContent;
const conStorage = (persist: () => Promise<boolean>) =>
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    value: { persist, persisted: async () => false, estimate: async () => ({ usage: 0 }) },
  });

beforeAll(montarApp);
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "storage");
});

async function tocarPedir() {
  await ir("ajustes");
  for (let i = 0; i < 50 && !document.querySelector('[data-act="persist"]'); i++) await tanda();
  tocar('[data-act="persist"]');
  for (let i = 0; i < 5; i++) await tanda();
}

test("si el navegador falla al pedirla, lo dice", async () => {
  conStorage(async () => {
    throw new Error("no");
  });
  await tocarPedir();
  expect(toast()).toBe("No se pudo pedir la protección. Vuelve a intentar.");
});

test("si la da o no la da, también lo dice", async () => {
  conStorage(async () => true);
  await tocarPedir();
  expect(toast()).toBe("Datos protegidos");
  conStorage(async () => false);
  await tocarPedir();
  expect(toast()).toBe("El navegador no lo permitió");
});
