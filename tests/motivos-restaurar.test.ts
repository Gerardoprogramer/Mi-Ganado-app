// Restaurar: cada causa de que un archivo no sirva tiene su propio mensaje y su código. Antes, un error
// del navegador al leer (permiso, archivo movido o cambiado) salía como «no es un respaldo válido o
// está dañado», igual que un archivo de verdad dañado. Y el nombre o el tipo del archivo (que cambian
// al pasar por WhatsApp, Drive o Descargas) no importan: se miran los bytes.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import ZIP from "./fixtures/respaldo-v2.zip?inline";
import { expect, test } from "vitest";
import {
  ArchivoIlegible,
  ArchivoIncompleto,
  ArchivoReempacado,
  ArchivoVacio,
  leerArchivoRespaldo,
  mensajeArchivo,
  motivoArchivo,
} from "../src/backup/restore";
import { VERSION_MAX, VersionNueva } from "../src/backup/validar";
import { abrirZip, crearZip } from "../src/backup/zip";

const bytesZip = () => {
  const b64 = ZIP.slice(ZIP.indexOf(",") + 1),
    bin = atob(b64),
    a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
};
type Archivo = Parameters<typeof leerArchivoRespaldo>[0];
/** Lo que se le pide al archivo, con el error de lectura que da el navegador. */
const errorDe = (nombre: string) => new DOMException("no se pudo", nombre);

/**
 * Un archivo que se lee bien hasta que `falla(desde)` dice que no: entonces la lectura de ese pedazo
 * da `error` (como Chrome con un archivo que cambió o se movió después de elegirlo).
 */
function conFallo(b: Blob, falla: (desde: number) => boolean, error = errorDe("NotReadableError")) {
  return {
    size: b.size,
    slice: (a?: number, z?: number) =>
      falla(a ?? 0)
        ? ({ arrayBuffer: () => Promise.reject(error) } as unknown as Blob)
        : b.slice(a, z),
    text: () => (falla(0) ? Promise.reject(error) : b.text()),
  } as Archivo;
}
const motivo = async (f: Archivo) => {
  const e = await leerArchivoRespaldo(f).catch((x: unknown) => x);
  return { e, m: motivoArchivo(e), texto: mensajeArchivo(e, f.size) };
};

test("el respaldo de ejemplo abre con cualquier nombre o tipo de archivo (WhatsApp, Drive, Descargas)", async () => {
  const b = bytesZip();
  for (const [nombre, tipo] of [
    ["mi-ganado-respaldo-2026-03-10.ganado", "application/octet-stream"],
    ["mi-ganado-respaldo-2026-03-10(1).ganado", ""],
    ["mi-ganado-respaldo-2026-03-10.zip", "application/zip"],
    ["respaldo(1).zip", "application/zip"],
    ["mi-ganado-respaldo.zip.bin", "application/octet-stream"],
    ["respaldo", ""],
    ["respaldo.zip", "application/x-zip-compressed"],
    ["DOC-20261217-WA0003.", "application/octet-stream"],
  ]) {
    const r = await leerArchivoRespaldo(new File([b], nombre, { type: tipo }));
    expect(r.animals, nombre + " (" + tipo + ")").toHaveLength(3);
    expect(r.photos, nombre).toHaveLength(3);
  }
});

test("VACIO: un archivo de 0 bytes", async () => {
  const { e, m, texto } = await motivo(new File([], "respaldo.zip"));
  expect(e).toBeInstanceOf(ArchivoVacio);
  expect(m).toBe("VACIO");
  expect(texto).toMatch(
    /^El archivo está vacío \(0 bytes\) o ya no está donde lo elegiste\..*No se cambió nada\. Código: VACIO\.$/,
  );
});

test("INCOMPLETO: un ZIP cortado en cualquier punto, o un JSON v1 cortado", async () => {
  const b = bytesZip();
  for (const largo of [30, 1000, Math.floor(b.length / 2), b.length - 23, b.length - 1]) {
    const { e, m } = await motivo(new Blob([b.subarray(0, largo)]));
    expect(e, "ZIP de " + largo + " de " + b.length + " bytes").toBeInstanceOf(ArchivoIncompleto);
    expect(m).toBe("INCOMPLETO");
  }
  const { m, texto } = await motivo(new Blob([TEXTO.slice(0, TEXTO.length / 2)]));
  expect(m).toBe("INCOMPLETO");
  expect(texto).toMatch(/^El respaldo está incompleto\..*WhatsApp.*Código: INCOMPLETO\.$/);
});

test("SIN-LECTURA: el navegador no deja leer (NotReadableError, NotFoundError, SecurityError, AbortError)", async () => {
  const b = new Blob([bytesZip()]);
  for (const nombre of ["NotReadableError", "NotFoundError", "SecurityError", "AbortError"]) {
    const { e, m, texto } = await motivo(conFallo(b, () => true, errorDe(nombre)));
    expect(e, nombre).toBeInstanceOf(ArchivoIlegible);
    expect((e as Error).message).toContain(nombre);
    expect(((e as Error).cause as DOMException).name).toBe(nombre);
    expect(m).toBe("SIN-LECTURA");
    expect(texto).toMatch(
      /^No se pudo leer el archivo\..*movido o borrado.*permiso.*Código: SIN-LECTURA\.$/,
    );
  }
  // JSON v1: falla al leer el texto.
  const json = new Blob([TEXTO]);
  const f: Archivo = {
    size: json.size,
    slice: (a?: number, z?: number) => json.slice(a, z),
    text: () => Promise.reject(errorDe("NotReadableError")),
  };
  expect((await motivo(f)).m).toBe("SIN-LECTURA");
});

test("SIN-LECTURA y no DANADO: si falla al leer el índice o datos.json (antes decía «no es texto UTF-8»)", async () => {
  const b = new Blob([bytesZip()]);
  // Falla todo lo que no sea la cabecera: el índice del final.
  expect((await motivo(conFallo(b, (a) => a > 0))).m).toBe("SIN-LECTURA");
  // La cabecera y el índice se leen; falla la entrada datos.json (empieza en el byte 0, pero la
  // cabecera se pide con slice(0, 64) y datos.json con slice(0, fin)): se cuenta cuántas veces.
  let lecturasDesde0 = 0;
  const f = conFallo(b, (a) => a === 0 && ++lecturasDesde0 > 1);
  expect((await motivo(f)).m).toBe("SIN-LECTURA");
});

test("SIN-LECTURA: el archivo dice tener bytes pero no entrega ninguno (cambió después de elegirlo)", async () => {
  const f: Archivo = { size: 5000, slice: () => new Blob([]), text: async () => "" };
  const { e, m } = await motivo(f);
  expect(e).toBeInstanceOf(ArchivoIlegible);
  expect(m).toBe("SIN-LECTURA");
});

test("SIN-LECTURA al leer una foto durante la restauración", async () => {
  let movido = false;
  const r = await leerArchivoRespaldo(conFallo(new Blob([bytesZip()]), () => movido));
  expect(r.photos).toHaveLength(3);
  movido = true; // ya se revisó; ahora el archivo se movió o se borró
  const e = await r.leerFoto(r.photos[0].id).catch((x: unknown) => x);
  expect(e).toBeInstanceOf(ArchivoIlegible);
  expect(motivoArchivo(e)).toBe("SIN-LECTURA");
});

test("VERSION: un respaldo de una versión más nueva de la app (ZIP o JSON)", async () => {
  const datos = JSON.parse(TEXTO) as Record<string, unknown>;
  const zip = await crearZip(
    [
      {
        nombre: "datos.json",
        datos: new TextEncoder().encode(
          JSON.stringify({ ...datos, version: VERSION_MAX + 1, photos: [], animals: [] }),
        ),
      },
    ],
    new Date(0),
  );
  const { e, m, texto } = await motivo(zip);
  expect(e).toBeInstanceOf(VersionNueva);
  expect(m).toBe("VERSION");
  expect(texto).toMatch(
    /^Este respaldo es de una versión más nueva de Mi Ganado\..*Código: VERSION\.$/,
  );
  expect((await motivo(new Blob([JSON.stringify({ ...datos, version: 7 })]))).m).toBe("VERSION");
  // Una versión vieja o rara no es «más nueva»: el archivo está mal.
  expect((await motivo(new Blob([JSON.stringify({ ...datos, version: 0 })]))).m).toBe("DANADO");
  expect((await motivo(new Blob([JSON.stringify({ ...datos, version: "3" })]))).m).toBe("DANADO");
});

test("NO-ES y DANADO siguen con su mensaje, ahora con código", async () => {
  const noEs = await motivo(new Blob(["<html>hola</html>"]));
  expect(noEs.m).toBe("NO-ES");
  expect(noEs.texto).toMatch(/^Ese archivo no es un respaldo de Mi Ganado\..*Código: NO-ES\.$/);
  const b = bytesZip();
  b[200] ^= 0xff; // un byte cambiado dentro de datos.json: el CRC no coincide
  const danado = await motivo(new Blob([b]));
  expect(danado.m).toBe("DANADO");
  expect(danado.texto).toMatch(/Código: DANADO\.$/);
});

/** Inicio de la i-ésima entrada del índice del ZIP. */
function entradaCentral(z: Uint8Array, i: number) {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  let p = v.getUint32(z.length - 22 + 16, true);
  for (let k = 0; k < i; k++)
    p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  return { v, p };
}

test("REEMPACADO: el respaldo que otra app volvió a armar (Archivos de iOS, un compresor)", async () => {
  // Los archivos del respaldo, dentro de una carpeta, como al comprimir la carpeta descomprimida.
  const originales = await abrirZip(new Blob([bytesZip()]), {
    nombreValido: () => true,
    maxEntradas: 100,
    maxTam: () => 1e8,
  });
  const carpeta = "mi-ganado-respaldo-2026-03-10/";
  const enCarpeta = await crearZip(
    [
      { nombre: carpeta, datos: new Uint8Array() },
      ...(await Promise.all(
        originales.map(async (e) => ({ nombre: carpeta + e.nombre, datos: await e.leer() })),
      )),
    ],
    new Date(0),
  );
  const sinEntradaDeCarpeta = await crearZip(
    await Promise.all(
      originales.map(async (e) => ({ nombre: carpeta + e.nombre, datos: await e.leer() })),
    ),
    new Date(0),
  );
  const mac = await crearZip(
    [
      ...(await Promise.all(
        originales.map(async (e) => ({ nombre: e.nombre, datos: await e.leer() })),
      )),
      { nombre: "__MACOSX/._datos.json", datos: new Uint8Array([1]) },
    ],
    new Date(0),
  );
  const casos: [string, Blob | Uint8Array<ArrayBuffer>][] = [
    ["carpeta", enCarpeta],
    ["archivos en carpeta", sinEntradaDeCarpeta],
    ["__MACOSX", mac],
  ];
  // Cambios en el índice: compresión, «data descriptor», campo extra, comentario del ZIP.
  const parche = (fn: (v: DataView, p: number, z: Uint8Array) => void) => {
    const z = bytesZip();
    const { v, p } = entradaCentral(z, 1);
    fn(v, p, z);
    return z;
  };
  casos.push(["comprimida", parche((v, p) => v.setUint16(p + 10, 8, true))]);
  casos.push(["data descriptor", parche((v, p) => v.setUint16(p + 8, 0x0808, true))]);
  casos.push(["campo extra", parche((v, p) => v.setUint16(p + 30, 4, true))]);
  const conComentario = new Uint8Array(bytesZip().length + 2);
  conComentario.set(bytesZip());
  new DataView(conComentario.buffer).setUint16(conComentario.length - 4, 2, true);
  casos.push(["comentario", conComentario]);
  for (const [caso, z] of casos) {
    const { e, m, texto } = await motivo(new Blob([z]));
    expect(e, caso).toBeInstanceOf(ArchivoReempacado);
    expect(m, caso).toBe("REEMPACADO");
    expect(texto).toMatch(/^Otra app volvió a armar este archivo.*\.ganado.*Código: REEMPACADO\.$/);
  }
  // Cifrado o un nombre cualquiera no son «otra app armó el respaldo»: está mal.
  expect((await motivo(new Blob([parche((v, p) => v.setUint16(p + 8, 0x0801, true))]))).m).toBe(
    "DANADO",
  );
  const raro = await crearZip([{ nombre: "virus.exe", datos: new Uint8Array([1]) }], new Date(0));
  expect((await motivo(raro)).m).toBe("DANADO");
});
