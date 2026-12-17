// A-2: la hoja de restaurar metía data.animals.length y data.photos.length sin escapar.
// Un archivo con "animals": {"length": "<img onerror…>"} ejecutaba código apenas se elegía.
import { expect, test } from "vitest";
import { leerRespaldo, hojaRestaurarHTML } from "../src/backup/restore";
import type { RespaldoV1 } from "../src/model/types";

const CARGA = "<img src=x onerror=alert(document.domain)>";
const EXPLOIT = JSON.stringify({
  app: "mi-ganado",
  version: 1,
  fecha: "2026-12-15T00:00:00.000Z",
  animals: { length: CARGA },
  events: [],
  reminders: [],
  photos: [],
});

test("el archivo del exploit se rechaza antes de mostrar la hoja", () => {
  expect(() => leerRespaldo(EXPLOIT)).toThrow(/animals/);
});

test("aunque llegara un valor raro, la hoja lo escapa", () => {
  const raro = {
    animals: { length: CARGA },
    photos: { length: CARGA },
    fecha: "2026-12-15" + CARGA,
  } as unknown as RespaldoV1;
  const html = hojaRestaurarHTML(raro);
  expect(html).not.toContain("<img");
  expect(html).toContain("NaN animales y NaN fotos.");
});

test("la hoja normal sigue diciendo cuántos animales y fotos trae y de cuándo es", () => {
  const html = hojaRestaurarHTML({
    animals: [{}, {}],
    photos: [{}],
    fecha: "2026-12-14T12:00:00.000Z",
  });
  expect(html).toContain("2 animales y 1 foto. Respaldo del ");
  expect(html).toContain("2026");
});
