// B-3: "Combinar" sobrescribía por id sin avisar. Un archivo armado con ids conocidos (por ejemplo,
// sacados de un respaldo viejo de la víctima) podía pisar registros en silencio. Ahora se cuentan
// los registros que se van a reemplazar y se pide confirmación.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { expect, test } from "vitest";
import { contarReemplazos, leerRespaldo } from "../src/backup/restore";

const data = leerRespaldo(TEXTO);
const ids = (...l: string[]) => l.map((id) => ({ id }));

test("exploit: ids del archivo que ya existen en el celular se cuentan en todas las tablas", () => {
  expect(
    contarReemplazos(data, {
      animals: ids("a1", "z9"),
      events: ids("e3"),
      reminders: ids("r4"),
      photos: ids("p2", "otra"),
    }),
  ).toBe(4);
});

test("sin ids en común no hay nada que avisar", () => {
  expect(
    contarReemplazos(data, { animals: ids("z9"), events: [], reminders: [], photos: [] }),
  ).toBe(0);
});

test("restaurar el mismo respaldo encima avisa que se reemplaza todo", () => {
  const total =
    data.animals.length + data.events.length + data.reminders.length + data.photos.length;
  expect(contarReemplazos(data, data)).toBe(total);
});
