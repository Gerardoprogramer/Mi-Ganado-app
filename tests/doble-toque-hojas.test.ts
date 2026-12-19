// @vitest-environment jsdom
// Doble toque en Guardar de un registro o un recordatorio nuevo: cada envío arma su propio id, así
// que sin protección quedaban dos registros (y dos recordatorios de «repetir»).
import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { ir, marcaDibujo, montarApp, tocar } from "./a11y-entorno";
import { filas, hastaQue } from "./helpers";
import { S } from "../src/state";
import { cerrarHojas } from "../src/ui/sheet";

const hoja = () => [...document.querySelectorAll<HTMLElement>(".overlay .sheet")].at(-1)!;
/**
 * Dos envíos seguidos. Espera a que el primero termine del todo (hoja cerrada y S recargado con la
 * fila nueva): un segundo guardado habría escrito antes de esa recarga, así que también se vería.
 */
async function dobleToque(tabla: "events" | "reminders") {
  const antes = S[tabla].length;
  const f = hoja().querySelector("form")!;
  const r = marcaDibujo();
  f.requestSubmit();
  f.requestSubmit();
  await hastaQue(
    () => !document.querySelector(".overlay") && S[tabla].length > antes && r(),
    "guardar y recargar",
  );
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
  await dobleToque("events");
  expect((await filas("events")).length).toBe(ev + 1);
  expect((await filas("reminders")).length).toBe(rem + 1);
});

test("recordatorio nuevo: uno solo", async () => {
  const rem = (await filas("reminders")).length;
  tocar('[data-act="rem-new"]');
  hoja().querySelector<HTMLInputElement>("#r-tx")!.value = "Desparasitar";
  await dobleToque("reminders");
  expect((await filas("reminders")).length).toBe(rem + 1);
});
