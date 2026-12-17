// @vitest-environment jsdom
// Doble toque en Guardar de un registro o un recordatorio nuevo: cada envío arma su propio id, así
// que sin protección quedaban dos registros (y dos recordatorios de «repetir»).
import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { ir, montarApp, tanda, tocar } from "./a11y-entorno";
import { filas } from "./helpers";
import { cerrarHojas } from "../src/ui/sheet";

const hoja = () => [...document.querySelectorAll<HTMLElement>(".overlay .sheet")].at(-1)!;
async function dobleToque() {
  const f = hoja().querySelector("form")!;
  f.requestSubmit();
  f.requestSubmit();
  for (let i = 0; i < 10; i++) await tanda();
}

beforeAll(montarApp);
beforeEach(async () => {
  await montarApp();
  await ir("animal-a1");
});
afterEach(() => cerrarHojas());

test("registro nuevo con «repetir»: un solo registro y un solo recordatorio", async () => {
  const ev = (await filas("events")).length,
    rem = (await filas("reminders")).length;
  tocar('[data-act="ev-new"]');
  hoja().querySelector<HTMLInputElement>("#e-rep")!.value = "30";
  await dobleToque();
  expect((await filas("events")).length).toBe(ev + 1);
  expect((await filas("reminders")).length).toBe(rem + 1);
});

test("recordatorio nuevo: uno solo", async () => {
  const rem = (await filas("reminders")).length;
  tocar('[data-act="rem-new"]');
  hoja().querySelector<HTMLInputElement>("#r-tx")!.value = "Desparasitar";
  await dobleToque();
  expect((await filas("reminders")).length).toBe(rem + 1);
});
