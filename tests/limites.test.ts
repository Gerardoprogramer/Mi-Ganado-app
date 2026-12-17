// B-2: un archivo gigante no se lee entero en memoria, y hay topes de filas y de tamaño por foto.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { expect, test, vi } from "vitest";
import { leerArchivoRespaldo, leerRespaldo } from "../src/backup/restore";
import { ArchivoDemasiadoGrande, MAX_ARCHIVO, MAX_FILAS, MAX_FOTO } from "../src/backup/validar";

test("exploit: archivo más grande que el tope se rechaza sin leerlo", async () => {
  const text = vi.fn(async () => TEXTO);
  const slice = () => new Blob(["{"]); // empieza como JSON
  await expect(leerArchivoRespaldo({ size: MAX_ARCHIVO + 1, slice, text })).rejects.toThrow(
    ArchivoDemasiadoGrande,
  );
  expect(text).not.toHaveBeenCalled();
});

test("un archivo de tamaño normal se lee y se valida", async () => {
  const d = await leerArchivoRespaldo(new Blob([TEXTO]));
  expect(d.animals.length).toBe(3);
});

test("exploit: miles de registros por encima del tope", () => {
  const d = JSON.parse(TEXTO);
  const r = d.reminders[0];
  d.reminders = Array.from({ length: MAX_FILAS + 1 }, (_, i) => ({ ...r, id: "r" + i }));
  expect(() => leerRespaldo(JSON.stringify(d))).toThrow(/reminders: demasiadas filas/);
});

test("exploit: una foto gigante dentro del archivo", () => {
  const d = JSON.parse(TEXTO);
  d.photos[0].data = "data:image/jpeg;base64," + "A".repeat(MAX_FOTO);
  expect(() => leerRespaldo(JSON.stringify(d))).toThrow(
    /photos\[0\]\.data: la foto es demasiado grande/,
  );
});
