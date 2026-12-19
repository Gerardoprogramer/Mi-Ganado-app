// H6: la lista decodificaba todas las miniaturas al abrir la app (cientos de imágenes en memoria del
// iPhone) y los object URLs de miniaturas nunca se liberaban: cada foto borrada, cada animal eliminado
// y cada render del borrador dejaban su imagen retenida hasta cerrar la app.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { put } from "../src/db/idb";
import { S, loadAll } from "../src/state";
import { agregarFotos, borrarAnimal, borrarFoto } from "../src/db/repo";
import {
  borradorURL,
  miniaturasEnMemoria,
  olvidarMiniaturas,
  soltarBorrador,
  thumbURL,
} from "../src/photos/urls";
import { animalCard } from "../src/views/list";
import { baseNueva } from "./helpers";
import type { Animal } from "../src/model/types";

const animal = (id: string): Animal => ({
  id,
  creado: 1,
  portadaId: null,
  arete: id,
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
});
const foto = () => ({
  full: new Blob(["f"], { type: "image/jpeg" }),
  thumb: new Blob(["t"], { type: "image/jpeg" }),
  fecha: "2026-12-15",
});

let n = 0;
const vivas = new Set<string>();
beforeEach(async () => {
  await baseNueva();
  olvidarMiniaturas();
  soltarBorrador();
  vivas.clear();
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
    const u = "blob:prueba/" + ++n;
    vivas.add(u);
    return u;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((u) => {
    vivas.delete(u);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

test("la lista pide las miniaturas de a poco (lazy) y sin trabar la pantalla (async)", async () => {
  await put("animals", animal("a1"));
  await loadAll();
  await agregarFotos(S.animals[0].id, [foto()]);
  await loadAll();
  const html = animalCard(S.animals[0]);
  expect(html).toMatch(/<img class="thumb"[^>]* loading="lazy"/);
  expect(html).toMatch(/<img class="thumb"[^>]* decoding="async"/);
});

test("una sola URL por miniatura, aunque se dibuje muchas veces", async () => {
  await put("animals", animal("a1"));
  await loadAll();
  await agregarFotos(S.animals[0].id, [foto()]);
  await loadAll();
  for (let i = 0; i < 5; i++) thumbURL(S.photos[0]);
  expect(vivas.size).toBe(1);
});

test("exploit: borrar una foto libera su miniatura", async () => {
  await put("animals", animal("a1"));
  await loadAll();
  const [id] = await agregarFotos(S.animals[0].id, [foto(), foto()]);
  await loadAll();
  S.photos.forEach(thumbURL);
  expect(vivas.size).toBe(2);
  await borrarFoto(S.animals[0], id);
  await loadAll();
  expect(vivas.size).toBe(1);
  expect(miniaturasEnMemoria()).toBe(1);
});

test("exploit: eliminar un animal libera las miniaturas de todas sus fotos", async () => {
  await put("animals", animal("a1"));
  await put("animals", animal("a2"));
  await loadAll();
  await agregarFotos("a1", [foto(), foto(), foto()]);
  await agregarFotos("a2", [foto()]);
  await loadAll();
  S.photos.forEach(thumbURL);
  expect(vivas.size).toBe(4);
  await borrarAnimal("a1");
  await loadAll();
  expect(vivas.size).toBe(1);
});

test("exploit: el borrador de un animal nuevo no crea una URL en cada render y las suelta al terminar", () => {
  const fotos = [new Blob(["1"]), new Blob(["2"])];
  for (let i = 0; i < 10; i++) fotos.forEach(borradorURL);
  expect(vivas.size).toBe(2);
  soltarBorrador();
  expect(vivas.size).toBe(0);
});

test("después de restaurar se sueltan todas (la misma foto puede traer otra miniatura)", async () => {
  await put("animals", animal("a1"));
  await loadAll();
  await agregarFotos(S.animals[0].id, [foto()]);
  await loadAll();
  const antes = thumbURL(S.photos[0]);
  olvidarMiniaturas();
  expect(vivas.has(antes)).toBe(false);
  expect(thumbURL(S.photos[0])).not.toBe(antes);
});
