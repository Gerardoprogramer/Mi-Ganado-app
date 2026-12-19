// @vitest-environment jsdom
// Un toque que termina en un error que nadie previó (no en los try/catch de cada acción) se le
// muestra al usuario con la hoja de error. Antes la promesa del listener async quedaba rechazada
// sin que nadie la atendiera: el toque no hacía nada y el error solo salía en la consola.
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { ir, montarApp, tanda } from "./a11y-entorno";
import { hastaQue } from "./helpers";
import { S } from "../src/state";
import { escuchar, FALLO_INESPERADO } from "../src/ui/toast";
import { cerrarHojas } from "../src/ui/sheet";

const hoja = () => document.querySelector(".sheet");

beforeAll(montarApp);
afterEach(() => {
  cerrarHojas();
  vi.restoreAllMocks();
});

test("escuchar: si la función falla, sale la hoja de error y la promesa queda atendida", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const boton = document.createElement("button");
  document.body.append(boton);
  escuchar(boton, "click", async () => {
    await tanda();
    throw new Error("inesperado");
  });
  boton.click();
  await hastaQue(
    () => hoja()?.textContent?.includes(FALLO_INESPERADO.split(". ")[0]),
    "mostrar la hoja de error",
  );
  expect(hoja()?.textContent).toContain(FALLO_INESPERADO.split(". ")[0]);
  boton.remove();
});

test("marcar hecho un recordatorio que ya no está en memoria avisa en vez de quedarse callado", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await ir("pendientes");
  const boton = document.querySelector<HTMLElement>('[data-act="rem-toggle"]');
  expect(boton).not.toBeNull();
  // Los datos se recargaron (otra acción, otra ventana) y ese recordatorio ya no está.
  S.reminders = S.reminders.filter((r) => r.id !== boton!.dataset.id);
  boton!.click();
  await hastaQue(
    () => hoja()?.textContent?.includes(FALLO_INESPERADO.split(". ")[0]),
    "mostrar la hoja de error",
  );
  expect(hoja()?.textContent).toContain(FALLO_INESPERADO.split(". ")[0]);
});
