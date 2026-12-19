// @vitest-environment jsdom
// Al cambiar de pantalla (botón atrás de Android, gesto de volver) se cierran las hojas y el visor:
// si no, quedaban encima de otra pantalla. Las hojas de progreso no se cierran: el trabajo sigue y
// el usuario tiene que ver cuándo termina; los avisos de error tampoco (no son de una pantalla).
// Si se sale de Respaldo mientras se prepara uno, el resultado espera en Respaldo.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";

const armado = vi.hoisted(() => ({ soltar: (_f: File) => {} }));
vi.mock("../src/backup/export", async (orig) => ({
  ...(await orig<typeof import("../src/backup/export")>()),
  buildBackup: () =>
    new Promise<File>((r) => {
      armado.soltar = r;
    }),
}));

import { dibujada, ir, montarApp, tocar } from "./a11y-entorno";
import { hastaQue } from "./helpers";
import { cerrarHojas } from "../src/ui/sheet";
import { cerrarVisor } from "../src/ui/lightbox";
import { hojaProgreso } from "../src/ui/progreso";
import { avisoError } from "../src/ui/toast";

/** Cambia el hash como el botón atrás (sin cerrar nada antes, a diferencia de `ir`). */
async function cambiarA(hash: string) {
  const listo = new Promise((r) => window.addEventListener("hashchange", r, { once: true }));
  location.hash = hash;
  await listo;
  await hastaQue(() => dibujada(location.hash), "dibujar " + (hash || "la lista"));
}
/** Antes seguía en silencio si no pasaba: ahora falla diciendo qué faltó. */
const esperar = (f: () => boolean) => hastaQue(f, "que cambie la pantalla");

beforeAll(montarApp);
beforeEach(async () => {
  await montarApp();
  await ir("animal-a1");
});
afterEach(() => {
  cerrarHojas();
  cerrarVisor();
});

test("una hoja abierta se cierra al cambiar de pantalla", async () => {
  tocar('[data-act="ev-new"]');
  expect(document.querySelector(".overlay")).not.toBeNull();
  await cambiarA("");
  expect(document.querySelector(".overlay")).toBeNull();
});

test("el visor se cierra al cambiar de pantalla y la página vuelve a desplazarse", async () => {
  tocar('.grid [data-act="open-photo"]');
  await esperar(() => !!document.querySelector(".lb"));
  await cambiarA("");
  expect(document.querySelector(".lb")).toBeNull();
  expect(document.body.classList.contains("noscroll")).toBe(false);
});

test("la hoja de progreso sigue abierta: el trabajo no se corta", async () => {
  const p = hojaProgreso("Preparando respaldo");
  await cambiarA("");
  expect(document.querySelector(".overlay")).not.toBeNull();
  p.cerrar();
});

test("salir de Respaldo mientras se prepara: al volver, el respaldo está listo para guardar", async () => {
  await ir("ajustes");
  tocar('[data-act="bk-prepare"]');
  await esperar(() => !!document.querySelector(".overlay"));
  await cambiarA("");
  armado.soltar(new File(["x"], "mi-ganado-respaldo-2026-12-15.zip"));
  await esperar(() => !document.querySelector(".overlay"));
  await cambiarA("ajustes");
  expect(document.querySelector(".bk-listo")).not.toBeNull();
  expect(document.querySelector('[data-act="bk-share"]')).not.toBeNull();
});

test("un aviso de error sigue abierto al cambiar de pantalla, hasta tocar «Entendido»", async () => {
  avisoError("No se pudo guardar. No se cambió nada.");
  await cambiarA("");
  const s = document.querySelector<HTMLElement>(".overlay .sheet");
  expect(s?.textContent).toContain("No se pudo guardar.");
  tocar('[data-x="ok"]', s!);
  expect(document.querySelector(".overlay")).toBeNull();
});
