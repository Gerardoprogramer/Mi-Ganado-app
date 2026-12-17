// Lector ZIP estricto: solo acepta lo que escribe la app. Cada prueba arma un ZIP válido con
// crearZip y lo rompe a propósito (tamaños falsos, índice cortado, nombres repetidos o maliciosos,
// CRC malo, compresión, cifrado, bytes escondidos, comentario, topes).
import { expect, test } from "vitest";
import {
  abrirZip,
  crc32,
  crearZip,
  ZipIncompleto,
  ZipInvalido,
  type ReglasZip,
} from "../src/backup/zip";

const FECHA = new Date("2026-12-15T12:00:00.000Z");
const txt = (s: string) => new TextEncoder().encode(s);
const TODO: ReglasZip = { nombreValido: () => true, maxEntradas: 100, maxTam: () => 1_000_000 };
const RESPALDO: ReglasZip = {
  nombreValido: (n) => n === "datos.json" || /^fotos\/[A-Za-z0-9_-]{1,64}\.jpg$/.test(n),
  maxEntradas: 100,
  maxTam: () => 1_000_000,
};

const zip = async (...e: [string, string][]) =>
  new Uint8Array(
    await (
      await crearZip(
        e.map(([nombre, d]) => ({ nombre, datos: txt(d) })),
        FECHA,
      )
    ).arrayBuffer(),
  );
const DOS = () => zip(["datos.json", "{}"], ["fotos/p1.jpg", "uno"], ["fotos/p2.jpg", "dos"]);
const abrir = (b: Uint8Array, r = RESPALDO) => abrirZip(new Blob([b.slice()]), r);
const leerTodo = async (b: Uint8Array, r = RESPALDO) => {
  for (const e of await abrir(b, r)) await e.leer();
};
const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
/** Posición del índice central (sacada del fin de archivo). */
const central = (b: Uint8Array) => dv(b).getUint32(b.length - 22 + 16, true);
/** Posición de la entrada `i` en el índice central. */
function entradaCentral(b: Uint8Array, i: number) {
  let p = central(b);
  for (let k = 0; k < i; k++) p += 46 + dv(b).getUint16(p + 28, true);
  return p;
}
/** Posición de la cabecera local de la entrada `i`. */
const local = (b: Uint8Array, i: number) => dv(b).getUint32(entradaCentral(b, i) + 42, true);

test("CRC-32 conocido", () => {
  expect(crc32(txt("123456789"))).toBe(0xcbf43926);
  expect(crc32(txt("6789"), crc32(txt("12345")))).toBe(0xcbf43926);
});

test("lo que escribe crearZip se lee igual", async () => {
  const e = await abrir(await DOS());
  expect(e.map((x) => x.nombre)).toEqual(["datos.json", "fotos/p1.jpg", "fotos/p2.jpg"]);
  expect(new TextDecoder().decode(await e[2].leer())).toBe("dos");
});

test("exploit: tamaño declarado más grande que el real (en el índice)", async () => {
  const b = await DOS(),
    p = entradaCentral(b, 1);
  dv(b).setUint32(p + 20, 999, true);
  dv(b).setUint32(p + 24, 999, true);
  await expect(abrir(b)).rejects.toThrow(ZipInvalido);
});

test("exploit: tamaño declarado más chico que el real (en el índice)", async () => {
  const b = await DOS(),
    p = entradaCentral(b, 1);
  dv(b).setUint32(p + 20, 1, true);
  dv(b).setUint32(p + 24, 1, true);
  await expect(abrir(b)).rejects.toThrow(/huecos o solapadas/);
});

test("exploit: tamaño comprimido distinto del real", async () => {
  const b = await DOS();
  dv(b).setUint32(entradaCentral(b, 1) + 20, 2, true);
  await expect(abrir(b)).rejects.toThrow(/tamaño comprimido distinto/);
});

test("exploit: la cabecera local dice otro tamaño que el índice", async () => {
  const b = await DOS(),
    l = local(b, 1);
  dv(b).setUint32(l + 18, 2, true);
  dv(b).setUint32(l + 22, 2, true);
  const e = await abrir(b);
  await expect(e[1].leer()).rejects.toThrow(/cabecera local distinta/);
});

test("exploit: la cabecera local dice otro nombre que el índice", async () => {
  const b = await DOS(),
    l = local(b, 1);
  b[l + 30 + "fotos/p".length] = "9".charCodeAt(0); // fotos/p9.jpg en la cabecera local
  await expect((await abrir(b))[1].leer()).rejects.toThrow(/otro nombre/);
});

test("exploit: archivo cortado (sin el fin de archivo): ZipIncompleto, sea donde sea el corte", async () => {
  const b = await DOS();
  for (const corte of [5, 21, 22, 23, 60, b.length - 30])
    await expect(abrir(b.subarray(0, b.length - corte)), "cortado " + corte).rejects.toThrow(
      ZipIncompleto,
    );
  await expect(abrir(b.subarray(0, 10))).rejects.toThrow(/demasiado corto/);
  await expect(abrir(b.subarray(0, 10))).rejects.toThrow(ZipIncompleto);
});

test("un ZIP con comentario al final no es «incompleto»: es un ZIP que esta app no escribe", async () => {
  const b = await DOS();
  const con = new Uint8Array(b.length + 3);
  con.set(b);
  dv(con).setUint16(b.length - 2, 3, true); // largo del comentario
  con.set([0x68, 0x6f, 0x6c], b.length); // "hol"
  const e = await abrir(con).catch((x: unknown) => x);
  expect(e).toBeInstanceOf(ZipInvalido);
  expect(e).not.toBeInstanceOf(ZipIncompleto);
  expect((e as Error).message).toMatch(/comentario/);
});

test("exploit: índice cortado (dice más entradas de las que tiene)", async () => {
  const b = await DOS(),
    f = b.length - 22;
  dv(b).setUint16(f + 8, 4, true);
  dv(b).setUint16(f + 10, 4, true);
  await expect(abrir(b)).rejects.toThrow(/índice cortado/);
});

test("exploit: índice que no está donde dice el fin de archivo", async () => {
  const b = await DOS();
  dv(b).setUint32(b.length - 22 + 16, central(b) - 1, true);
  await expect(abrir(b)).rejects.toThrow(/no está donde dice/);
});

test("exploit: nombres repetidos", async () => {
  const b = await DOS();
  // Cambia fotos/p2.jpg por fotos/p1.jpg en el índice y en la cabecera local (mismo largo).
  const c = entradaCentral(b, 2) + 46 + "fotos/p".length,
    l = local(b, 2) + 30 + "fotos/p".length;
  b[c] = b[l] = "1".charCodeAt(0);
  await expect(abrir(b)).rejects.toThrow(/nombre repetido/);
});

test("exploit: nombres maliciosos o fuera de la lista", async () => {
  for (const n of [
    "../datos.json",
    "fotos/../../x.jpg",
    "/datos.json",
    "fotos\\p1.jpg",
    "fotos/../p1.jpg",
  ])
    await expect(abrir(await zip(["datos.json", "{}"], [n, "x"]), TODO), n).rejects.toThrow(
      /ruta no permitida/,
    );
  for (const n of [
    "otra.txt",
    "fotos/p1.png",
    "fotos/p 1.jpg",
    "fotos/sub/p1.jpg",
    "Datos.json",
    "fotos/" + "x".repeat(65) + ".jpg",
  ])
    await expect(abrir(await zip(["datos.json", "{}"], [n, "x"])), n).rejects.toThrow(
      /nombre no permitido/,
    );
});

test("exploit: CRC que no coincide (foto dañada)", async () => {
  const b = await DOS(),
    l = local(b, 2);
  b[l + 30 + "fotos/p2.jpg".length] ^= 0xff;
  const e = await abrir(b);
  await expect(e[1].leer()).resolves.toBeTruthy();
  await expect(e[2].leer()).rejects.toThrow(/CRC/);
});

test("exploit: entrada comprimida o cifrada", async () => {
  const b = await DOS();
  dv(b).setUint16(entradaCentral(b, 1) + 10, 8, true); // deflate
  await expect(abrir(b)).rejects.toThrow(/comprimida/);
  const c = await DOS();
  dv(c).setUint16(entradaCentral(c, 1) + 8, 0x0801, true); // cifrada
  await expect(abrir(c)).rejects.toThrow(/cifrada/);
  const d = await DOS();
  dv(d).setUint16(entradaCentral(d, 1) + 8, 0x0808, true); // con descriptor de datos
  await expect(abrir(d)).rejects.toThrow(/opciones no soportadas/);
});

test("exploit: campo extra o comentario en una entrada", async () => {
  const b = await DOS();
  dv(b).setUint16(entradaCentral(b, 1) + 32, 1, true);
  await expect(abrir(b)).rejects.toThrow(/campos extra/);
});

test("exploit: bytes escondidos antes del índice", async () => {
  const b = await DOS(),
    c = central(b),
    basura = txt("<script>");
  const nuevo = new Uint8Array(b.length + basura.length);
  nuevo.set(b.subarray(0, c));
  nuevo.set(basura, c);
  nuevo.set(b.subarray(c), c + basura.length);
  dv(nuevo).setUint32(nuevo.length - 22 + 16, c + basura.length, true);
  await expect(abrir(nuevo)).rejects.toThrow(/escondidos/);
});

test("exploit: comentario al final del archivo", async () => {
  const b = await DOS(),
    con = new Uint8Array(b.length + 3);
  con.set(b);
  dv(con).setUint16(b.length - 22 + 20, 3, true);
  await expect(abrir(con)).rejects.toThrow(/comentario/);
});

test("exploit: más entradas o más grandes que los topes", async () => {
  await expect(abrir(await DOS(), { ...RESPALDO, maxEntradas: 2 })).rejects.toThrow(
    /demasiadas entradas/,
  );
  await expect(
    abrir(await DOS(), { ...RESPALDO, maxTam: (n) => (n === "datos.json" ? 1 : 100) }),
  ).rejects.toThrow(/demasiado grande: datos.json/);
});

test("un ZIP bien formado con todo leído no da errores", async () => {
  await expect(leerTodo(await DOS())).resolves.toBeUndefined();
});
