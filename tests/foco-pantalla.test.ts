// @vitest-environment jsdom
// Al cambiar de pantalla, VoiceOver no queda perdido: el foco va al título nuevo (o, al volver a la
// lista, a la tarjeta del animal de donde se venía) y el título del documento cambia.
import { beforeEach, expect, test } from "vitest";
import { montarApp, ir } from "./a11y-entorno";
import { tituloDocumento } from "../src/router";
import { S } from "../src/state";
import { hastaQue } from "./helpers";

beforeEach(async () => {
  await montarApp();
  await ir("");
});

test.each([
  ["animal-a1", "Arete 1234 · Mi Ganado"],
  ["pendientes", "Pendientes · Mi Ganado"],
  ["ajustes", "Respaldo · Mi Ganado"],
  ["nuevo", "Nuevo animal · Mi Ganado"],
  ["editar-a1", "Editar animal · Mi Ganado"],
])("ir a #%s pone el foco en el título y el título del documento es «%s»", async (hash, titulo) => {
  await ir(hash);
  const h1 = document.querySelector<HTMLElement>("#app h1")!;
  expect(document.activeElement).toBe(h1);
  expect(h1.tabIndex).toBe(-1);
  expect(document.title).toBe(titulo);
});

test("al volver a la lista desde un animal, el foco queda en la tarjeta de ese animal", async () => {
  await ir("animal-a1");
  await ir("");
  expect(document.activeElement).toBe(document.querySelector('a[href="#animal-a1"]'));
  expect(document.title).toBe("Mi Ganado");
});

test("volver a pintar la misma pantalla (por ejemplo al marcar un recordatorio) no mueve el foco al título", async () => {
  await ir("animal-a1");
  const b = document.querySelector<HTMLElement>("[data-act=rem-toggle]")!;
  b.focus();
  const id = b.dataset.id!,
    antes = S.reminders.find((r) => r.id === id)!.hecho;
  b.click();
  // Hasta que el recordatorio cambió y la ficha se volvió a pintar (el botón es otro elemento).
  await hastaQue(
    () =>
      S.reminders.find((r) => r.id === id)!.hecho !== antes &&
      document.querySelector('[data-act=rem-toggle][data-id="' + id + '"]') !== b,
    "marcar el recordatorio y volver a pintar",
  );
  expect((document.activeElement as HTMLElement).dataset.act).toBe("rem-toggle");
});

test("tituloDocumento", () => {
  expect(tituloDocumento("Mi Ganado")).toBe("Mi Ganado");
  expect(tituloDocumento(null)).toBe("Mi Ganado");
  expect(tituloDocumento("Pendientes")).toBe("Pendientes · Mi Ganado");
});
