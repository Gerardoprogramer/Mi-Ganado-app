// B-1: la foto del respaldo se guardaba con el tipo que dijera la data URL (por ejemplo text/html)
// y sus bytes tal cual. Abierta como blob: en otra pestaña, podía mostrarse como HTML del mismo origen.
// Ahora solo se acepta JPEG (data URL y bytes mágicos), el tipo se fuerza a image/jpeg y la foto
// se vuelve a codificar con canvas.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { beforeEach, expect, test, vi } from "vitest";
import { getOne, put } from "../src/db/idb";
import { aplicarRespaldo, esJPEG, fotoDeRespaldo, leerRespaldo } from "../src/backup/restore";
import { baseNueva, filas } from "./helpers";
import type { Animal } from "../src/model/types";

const HTML = "<script>alert(document.domain)</script>";
const b64 = (bytes: number[] | string) =>
  btoa(typeof bytes === "string" ? bytes : String.fromCharCode(...bytes));
const conFoto = (data: string) => {
  const d = JSON.parse(TEXTO);
  d.photos[0].data = data;
  return JSON.stringify(d);
};
const recodificada = new Blob(["recodificada"], { type: "image/jpeg" });
const procesar = vi.fn(async (_full: Blob) => ({
  full: recodificada,
  thumb: new Blob(["mini"], { type: "image/jpeg" }),
}));

beforeEach(async () => {
  await baseNueva();
  procesar.mockClear();
});

test("exploit: data URL text/html se rechaza al validar", () => {
  expect(() => leerRespaldo(conFoto("data:text/html;base64," + b64(HTML)))).toThrow(
    /photos\[0\]\.data/,
  );
  expect(() =>
    leerRespaldo(conFoto("data:image/svg+xml;base64," + b64("<svg onload=alert(1)>"))),
  ).toThrow(/photos\[0\]\.data/);
});

test("exploit: HTML disfrazado de image/jpeg se rechaza por los bytes mágicos y no cambia nada", async () => {
  await put("animals", { id: "mio" } as Animal);
  const d = leerRespaldo(conFoto("data:image/jpeg;base64," + b64(HTML)));
  await expect(aplicarRespaldo(d, "rep", procesar)).rejects.toThrow(/no es un JPEG/);
  expect(procesar).not.toHaveBeenCalled();
  expect((await filas("animals")).map((a) => a.id)).toEqual(["mio"]);
});

test("bytes mágicos de JPEG", () => {
  expect(esJPEG(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
  expect(esJPEG(new Uint8Array([0x3c, 0x73, 0x63, 0x72]))).toBe(false);
  expect(esJPEG(new Uint8Array([0xff, 0xd8]))).toBe(false);
});

test("la foto se pasa a procesar como image/jpeg y se guarda la versión recodificada", async () => {
  const blob = fotoDeRespaldo("data:image/jpeg;base64," + b64([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
  expect(blob.type).toBe("image/jpeg");
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", procesar);
  expect(procesar).toHaveBeenCalledTimes(3);
  for (const [b] of procesar.mock.calls) expect(b.type).toBe("image/jpeg");
  const full = (await getOne("full", "p1"))!;
  expect(await full.blob.text()).toBe("recodificada");
});
