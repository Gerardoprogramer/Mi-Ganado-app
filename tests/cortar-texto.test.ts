// @vitest-environment jsdom
// El recordatorio de «repetir» lleva los primeros 40 caracteres del detalle. Cortar con slice(0,40)
// podía partir un emoji (dos unidades UTF-16, o varios unidos como 👨‍👩‍👧) y dejar un «�».
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ir, marcaDibujo, montarApp, tocar } from "./a11y-entorno";
import { filas, hastaQue } from "./helpers";
import { S } from "../src/state";
import { cortar } from "../src/lib/text";
import { cerrarHojas } from "../src/ui/sheet";

/** ¿Tiene una mitad de emoji suelta? */
const mitadSuelta = (s: string) =>
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

test("cortar no parte caracteres y no pasa del tope", () => {
  expect(cortar("hola", 40)).toBe("hola");
  expect(cortar("x".repeat(39) + "🐄", 40)).toBe("x".repeat(39));
  expect(cortar("x".repeat(38) + "🐄z", 40)).toBe("x".repeat(38) + "🐄");
  const familia = "👨‍👩‍👧";
  expect(cortar("x".repeat(36) + familia, 40)).toBe("x".repeat(36));
  expect(cortar(familia + "abc", 40)).toBe(familia + "abc");
  for (let i = 0; i < 45; i++) {
    const r = cortar("x".repeat(i) + "🐄" + familia + "🇨🇷ñ", 40);
    expect(mitadSuelta(r)).toBe(false);
    expect(r.length).toBeLessThanOrEqual(40);
  }
});

test("sin Intl.Segmenter (navegador viejo): tampoco parte un emoji suelto", () => {
  vi.stubGlobal("Intl", {});
  try {
    expect(cortar("x".repeat(39) + "🐄", 40)).toBe("x".repeat(39));
    expect(cortar("x".repeat(38) + "🐄z", 40)).toBe("x".repeat(38) + "🐄");
  } finally {
    vi.unstubAllGlobals();
  }
});

beforeAll(montarApp);
beforeEach(async () => {
  await montarApp();
  await ir("animal-a1");
});
afterEach(() => cerrarHojas());

test("el recordatorio de «repetir» no queda con medio emoji", async () => {
  const antes = new Set((await filas("reminders")).map((r) => r.id));
  tocar('[data-act="ev-new"]');
  const s = document.querySelector<HTMLElement>(".overlay .sheet")!;
  s.querySelector<HTMLTextAreaElement>("#e-det")!.value = "x".repeat(39) + "🐄 vacuna";
  s.querySelector<HTMLInputElement>("#e-rep")!.value = "30";
  const dibujo = marcaDibujo();
  s.querySelector("form")!.requestSubmit();
  await hastaQue(
    () =>
      !document.querySelector(".overlay") && S.reminders.some((r) => !antes.has(r.id)) && dibujo(),
    "guardar el registro y su recordatorio",
  );
  const nuevo = (await filas("reminders")).find((r) => !antes.has(r.id))!;
  expect(mitadSuelta(nuevo.texto)).toBe(false);
  expect(nuevo.texto).toBe("Vacuna: " + "x".repeat(39) + " (repetir)");
});
