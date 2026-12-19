// @vitest-environment jsdom
// «Pedir protección de datos»: el usuario tocó el botón, así que siempre ve una respuesta,
// también si el navegador falla al pedirla (antes el error se tragaba en silencio).
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { ir, montarApp, tocar } from "./a11y-entorno";
import { hastaQue } from "./helpers";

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
  await hastaQue(
    () => document.querySelector('[data-act="persist"]'),
    "mostrar el botón de protección",
  );
  // El mensaje de antes se borra para esperar el de este toque.
  document.querySelector("#toast")!.textContent = "";
  tocar('[data-act="persist"]');
  await hastaQue(toast, "responder con un mensaje");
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
