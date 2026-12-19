// H2: guardar un animal nuevo con fotos hacía varias transacciones (animal, cada foto en photos
// y en full, portada). Si fallaba a mitad (sin espacio, app cerrada), quedaba el animal sin fotos
// o una foto sin su versión completa, y al tocar Guardar otra vez se creaba un segundo animal.
import { beforeEach, expect, test } from "vitest";
import { guardarAnimal, type FotoNueva } from "../src/db/repo";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";

const animal = (o: Partial<Animal> = {}): Animal => ({
  id: "a1",
  creado: 1,
  portadaId: null,
  arete: "1",
  nombre: "",
  areteOficial: "",
  sexo: "H",
  raza: "",
  nacimiento: "",
  madre: "",
  padre: "",
  potreroId: "",
  estado: "finca",
  estadoFecha: "",
  estadoNota: "",
  notas: "",
  origen: "",
  ...o,
});
const foto = (n: string): FotoNueva => ({
  full: new Blob(["full" + n], { type: "image/jpeg" }),
  thumb: new Blob(["mini" + n], { type: "image/jpeg" }),
  fecha: "2026-12-15",
});
/** Una foto que la base no puede guardar (DataCloneError): simula un fallo a mitad del guardado. */
const fotoMala = (): FotoNueva => ({ ...foto("x"), thumb: (() => 1) as unknown as Blob });

const contar = async () => ({
  animals: (await filas("animals")).length,
  photos: (await filas("photos")).length,
  full: (await filas("full")).length,
});

beforeEach(baseNueva);

test("guarda el animal, sus fotos (miniatura y completa) y pone de portada la primera", async () => {
  const g = await guardarAnimal(animal(), [{ ...foto("1"), nota: "primera" }, foto("2")]);
  expect(await contar()).toEqual({ animals: 1, photos: 2, full: 2 });
  const fotos = await filas("photos");
  expect(g.portadaId).toBe(fotos.find((p) => p.nota === "primera")!.id);
  expect((await filas("animals"))[0].portadaId).toBe(g.portadaId);
  expect((await filas("full")).map((f) => f.id).sort()).toEqual(fotos.map((p) => p.id).sort());
});

test("exploit: si una foto falla a mitad, no queda nada guardado (ni el animal ni las otras fotos)", async () => {
  await expect(guardarAnimal(animal(), [foto("1"), fotoMala(), foto("3")])).rejects.toThrow();
  expect(await contar()).toEqual({ animals: 0, photos: 0, full: 0 });
});

test("exploit: volver a tocar Guardar después de un fallo deja un solo animal", async () => {
  const borrador = [foto("1"), fotoMala()];
  await expect(guardarAnimal(animal({ id: "intento1" }), borrador)).rejects.toThrow();
  borrador.pop(); // el usuario libera espacio y vuelve a intentar con el mismo borrador
  await guardarAnimal(animal({ id: "intento2" }), borrador);
  expect(await contar()).toEqual({ animals: 1, photos: 1, full: 1 });
});

test("al editar, conserva la portada que ya tenía", async () => {
  const g = await guardarAnimal(animal({ portadaId: "p-vieja", nombre: "Lola" }));
  expect(g.portadaId).toBe("p-vieja");
  expect((await filas("animals"))[0].nombre).toBe("Lola");
});
