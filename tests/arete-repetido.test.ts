// @vitest-environment jsdom
// Arete repetido en finca: «AB 12», «ab12» y « Ab12 » son el mismo arete (mayúsculas y espacios no
// cuentan), pero «012» y «12» no: los ceros a la izquierda son parte del número que lleva el animal.
import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { ir, montarApp, tanda } from "./a11y-entorno";
import { claveArete } from "../src/lib/text";
import { cerrarHojas } from "../src/ui/sheet";

const hoja = () => document.querySelector<HTMLElement>(".overlay .sheet");

test("mismo arete sin importar mayúsculas ni espacios; los ceros a la izquierda sí cuentan", () => {
  expect(claveArete("AB 12")).toBe(claveArete(" ab12 "));
  expect(claveArete("Ab 12")).toBe(claveArete("aB12"));
  expect(claveArete("012")).not.toBe(claveArete("12"));
  expect(claveArete("1234")).not.toBe(claveArete("12345"));
});

beforeAll(montarApp);
beforeEach(montarApp);
afterEach(() => cerrarHojas());

/** Llena el arete de un animal nuevo y toca Guardar; devuelve si preguntó por el arete repetido. */
async function guardarNuevo(arete: string) {
  await ir("nuevo");
  document.querySelector<HTMLInputElement>("#f-arete")!.value = arete;
  document.querySelector<HTMLFormElement>("#fa")!.requestSubmit();
  for (let i = 0; i < 5; i++) await tanda();
  return !!hoja()?.textContent?.includes("Ya tienes otro animal en finca con el arete");
}

test("con espacios en medio pregunta si guardar de todos modos (ya hay un 1234 en finca)", async () => {
  expect(await guardarNuevo("12 34")).toBe(true);
});

test("con un cero a la izquierda es otro arete: no pregunta", async () => {
  expect(await guardarNuevo("01234")).toBe(false);
});
