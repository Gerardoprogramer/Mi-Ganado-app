// @vitest-environment jsdom
// Mensajes para VoiceOver: los breves se leen por una región role="status" que siempre está en la
// página; los errores quedan en una hoja con «Entendido», que no se va sola.
import { beforeEach, expect, test } from "vitest";
import { montarApp, ir, fallasAxe } from "./a11y-entorno";
import { toast, avisarFallo, avisoError, partirMensaje } from "../src/ui/toast";
import { closeSheet, fondo } from "../src/ui/sheet";
import { SIN_ESPACIO } from "../src/db/errores";
import INDEX from "../index.html?raw";

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
beforeEach(async () => {
  await montarApp();
  await ir("animal-a1");
});

test("index.html trae la región de avisos fija; el mensaje visible no se lee dos veces", () => {
  expect(INDEX).toContain(
    '<div id="avisos" class="solo-lector" role="status" aria-live="polite" aria-atomic="true"></div>',
  );
  expect(INDEX).toContain('<div id="toast" class="toast" aria-hidden="true" hidden></div>');
});

test("un mensaje breve se anuncia, también si se repite igual", async () => {
  const v = document.querySelector("#avisos")!;
  toast("Guardado");
  await espera(80);
  expect(v.textContent).toBe("Guardado");
  toast("Guardado");
  expect(v.textContent).toBe(""); // se vacía primero, para que se vuelva a leer
  await espera(80);
  expect(v.textContent).toBe("Guardado");
});

test("un error abre una hoja con título, explicación y «Entendido», y no se va sola", async () => {
  avisarFalloSilencioso(
    new Error("x"),
    "No se pudo guardar. No se cambió nada: vuelve a intentar.",
  );
  await espera(3100);
  const s = document.querySelector<HTMLElement>(".overlay .sheet")!;
  expect(s).not.toBeNull();
  expect(s.querySelector("h3")!.textContent).toBe("No se pudo guardar.");
  expect(s.querySelector("p")!.textContent).toBe("No se cambió nada: vuelve a intentar.");
  expect(s.getAttribute("role")).toBe("dialog");
  expect(await fallasAxe()).toEqual([]);
  s.querySelector<HTMLElement>('[data-x="ok"]')!.click();
  expect(document.querySelector(".overlay")).toBeNull();
}, 8000);

test("sin espacio: el mensaje claro de falta de espacio, en hoja", () => {
  const e = Object.assign(new Error("lleno"), { name: "QuotaExceededError" });
  avisarFalloSilencioso(e, "No se pudo guardar.");
  const s = document.querySelector<HTMLElement>(".overlay .sheet")!;
  expect(s.textContent).toContain(partirMensaje(SIN_ESPACIO)[0]);
  closeSheet(fondo(s));
});

test("el título es la primera oración; sin punto, todo es título", () => {
  expect(partirMensaje("No se pudo borrar. No se cambió nada.")).toEqual([
    "No se pudo borrar.",
    "No se cambió nada.",
  ]);
  expect(partirMensaje("Algo raro")).toEqual(["Algo raro", ""]);
});

test("el texto del error pasa por esc()", () => {
  const s = avisoError("<img src=x onerror=alert(1)>. Más");
  expect(s.querySelector("img")).toBeNull();
  closeSheet(fondo(s));
});

/** avisarFallo sin ensuciar la salida de las pruebas con console.warn. */
function avisarFalloSilencioso(e: unknown, base: string) {
  const w = console.warn;
  console.warn = () => {};
  try {
    avisarFallo(e, base);
  } finally {
    console.warn = w;
  }
}
