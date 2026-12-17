// H8: antes de «Reemplazar todo», si hay datos y el último respaldo no es de hoy, se ofrece guardar
// primero un respaldo de lo que hay (por si se eligió el archivo equivocado).
import { expect, test } from "vitest";
import { convieneRespaldoAntes, preguntaRespaldoHTML } from "../src/backup/restore";

const HOY = "2026-12-15";
const con = (lastBackup: string | null, animales = 2, fotos = 3) => ({
  animals: Array.from({ length: animales }, () => ({})),
  photos: Array.from({ length: fotos }, () => ({})),
  lastBackup,
});

test("se ofrece si hay datos y nunca se respaldó o el respaldo es de antes de hoy", () => {
  expect(convieneRespaldoAntes(con(null), HOY)).toBe(true);
  expect(convieneRespaldoAntes(con("2026-12-14T23:00:00.000Z"), HOY)).toBe(true);
  expect(convieneRespaldoAntes(con("2026-11-01T10:00:00.000Z"), HOY)).toBe(true);
});

test("no se ofrece si el respaldo es de hoy o si no hay nada que perder", () => {
  expect(convieneRespaldoAntes(con("2026-12-15T08:00:00.000Z"), HOY)).toBe(false);
  expect(convieneRespaldoAntes(con(null, 0, 0), HOY)).toBe(false);
});

test("la pregunta dice qué se borra y de cuándo es el último respaldo", () => {
  expect(preguntaRespaldoHTML(con(null), HOY)).toContain(
    "2 animales y 3 fotos. Todavía no has hecho ningún respaldo.",
  );
  expect(preguntaRespaldoHTML(con("2026-12-14T10:00:00.000Z"), HOY)).toContain(
    "Tu último respaldo es de ayer.",
  );
  expect(preguntaRespaldoHTML(con("2026-12-01T10:00:00.000Z"), HOY)).toContain("hace 14 días");
  const html = preguntaRespaldoHTML(con(null), HOY);
  expect(html).toContain('data-x="guardar"');
  expect(html).toContain('data-x="seguir"');
  expect(html).toContain('data-x="no"');
});
