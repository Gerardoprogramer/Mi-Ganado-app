// ZIP sin compresión ("store"), escrito a mano: las fotos ya son JPEG y no se comprimen más.
// El escritor arma el archivo como un Blob hecho de pedazos (las fotos no se copian a memoria).
// El lector es estricto a propósito: solo acepta lo que escribe esta app.
// Sin dependencias, para que sirva también en Node (generador de respaldos de prueba).

// ---------- CRC-32 (el de ZIP: polinomio 0xEDB88320) ----------
const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
/** CRC-32 de `datos`. `previo` permite calcularlo por partes. */
export function crc32(datos: Uint8Array, previo = 0) {
  let c = (previo ^ 0xffffffff) >>> 0;
  for (let i = 0; i < datos.length; i++) c = TABLA_CRC[(c ^ datos[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------- Constantes del formato ----------
const FIRMA_LOCAL = 0x04034b50,
  FIRMA_CENTRAL = 0x02014b50,
  FIRMA_FIN = 0x06054b50;
const LOCAL = 30,
  CENTRAL = 46,
  FIN = 22;
/** Bit 11: nombres en UTF-8 (aquí siempre ASCII). Es el único bit de opciones que se escribe y se acepta. */
const UTF8 = 0x0800;
const VERSION = 20;
/** Sin ZIP64: el archivo y cada entrada deben quedar por debajo de 4 GiB, y hay máximo 65535 entradas. */
const MAX_32 = 0xffffffff,
  MAX_ENTRADAS_ZIP = 0xffff;

/** Fecha y hora en formato MS-DOS. Se usa la hora UTC para que el archivo no dependa de la zona horaria. */
function fechaDOS(d: Date) {
  const hora = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1);
  const dia =
    ((Math.max(1980, d.getUTCFullYear()) - 1980) << 9) |
    ((d.getUTCMonth() + 1) << 5) |
    d.getUTCDate();
  return { hora, dia };
}
const ascii = (s: string) => {
  const b = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 0x7e || c < 0x20) throw new Error("nombre no ASCII: " + s);
    b[i] = c;
  }
  return b;
};

// ---------- Escritor ----------
/** Una entrada a escribir: bytes ya en memoria o un Blob (que se lee solo para el CRC). */
export interface EntradaNueva {
  nombre: string;
  datos: Uint8Array | Blob;
}

/**
 * Arma un ZIP "store" con las entradas en el orden dado. El resultado es un Blob hecho de pedazos:
 * los Blob de las entradas no se copian, solo se leen una vez para calcular su CRC.
 * `alAvanzar(hechas,total)` se llama después de cada entrada.
 */
export async function crearZip(
  entradas: EntradaNueva[],
  fecha: Date,
  alAvanzar?: (hechas: number, total: number) => void,
): Promise<Blob> {
  if (entradas.length > MAX_ENTRADAS_ZIP) throw new Error("demasiadas entradas para un ZIP");
  const { hora, dia } = fechaDOS(fecha);
  const partes: BlobPart[] = [],
    central: Uint8Array<ArrayBuffer>[] = [];
  const nombres = new Set<string>();
  let offset = 0;
  for (let i = 0; i < entradas.length; i++) {
    const e = entradas[i],
      nombre = ascii(e.nombre);
    if (nombres.has(e.nombre)) throw new Error("nombre repetido: " + e.nombre);
    nombres.add(e.nombre);
    const bytes =
      e.datos instanceof Uint8Array ? e.datos : new Uint8Array(await e.datos.arrayBuffer());
    const crc = crc32(bytes),
      tam = bytes.length;
    if (offset + LOCAL + nombre.length + tam > MAX_32) throw new Error("el ZIP pasaría de 4 GiB");
    const hb = new ArrayBuffer(LOCAL),
      h = new DataView(hb);
    h.setUint32(0, FIRMA_LOCAL, true);
    h.setUint16(4, VERSION, true);
    h.setUint16(6, UTF8, true);
    h.setUint16(8, 0, true);
    h.setUint16(10, hora, true);
    h.setUint16(12, dia, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, tam, true);
    h.setUint32(22, tam, true);
    h.setUint16(26, nombre.length, true);
    h.setUint16(28, 0, true);
    const cb = new ArrayBuffer(CENTRAL),
      c = new DataView(cb);
    c.setUint32(0, FIRMA_CENTRAL, true);
    c.setUint16(4, VERSION, true);
    c.setUint16(6, VERSION, true);
    c.setUint16(8, UTF8, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, hora, true);
    c.setUint16(14, dia, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, tam, true);
    c.setUint32(24, tam, true);
    c.setUint16(28, nombre.length, true);
    c.setUint16(30, 0, true);
    c.setUint16(32, 0, true);
    c.setUint16(34, 0, true);
    c.setUint16(36, 0, true);
    c.setUint32(38, 0, true);
    c.setUint32(42, offset, true);
    // El Blob original va tal cual (no la copia en memoria); los bytes en memoria, como copia propia.
    partes.push(
      new Uint8Array(hb),
      nombre,
      e.datos instanceof Uint8Array ? new Uint8Array(bytes.slice().buffer) : e.datos,
    );
    central.push(new Uint8Array(cb), nombre);
    offset += LOCAL + nombre.length + tam;
    alAvanzar?.(i + 1, entradas.length);
  }
  const tamCentral = central.reduce((n, b) => n + b.length, 0);
  if (offset + tamCentral + FIN > MAX_32) throw new Error("el ZIP pasaría de 4 GiB");
  const fb = new ArrayBuffer(FIN),
    f = new DataView(fb);
  f.setUint32(0, FIRMA_FIN, true);
  f.setUint16(4, 0, true);
  f.setUint16(6, 0, true);
  f.setUint16(8, entradas.length, true);
  f.setUint16(10, entradas.length, true);
  f.setUint32(12, tamCentral, true);
  f.setUint32(16, offset, true);
  f.setUint16(20, 0, true);
  return new Blob([...partes, ...central, new Uint8Array(fb)], { type: "application/zip" });
}

// ---------- Lector estricto ----------
/** El ZIP no tiene la forma que escribe esta app (o está dañado). El mensaje dice qué falló. */
export class ZipInvalido extends Error {
  override name = "ZipInvalido";
}
/** El ZIP está cortado: le falta el final (por ejemplo, una copia o un envío que no terminó). */
export class ZipIncompleto extends ZipInvalido {
  override name = "ZipIncompleto";
}
/**
 * Un ZIP armado por otra app (por ejemplo, Archivos de iOS o el compresor de una computadora al
 * descomprimir y volver a comprimir): con compresión, campos extra, «data descriptor», comentario o
 * los archivos dentro de una carpeta. No es el que escribe Mi Ganado.
 */
export class ZipDeOtraApp extends ZipInvalido {
  override name = "ZipDeOtraApp";
}
const mal = (que: string): never => {
  throw new ZipInvalido(que);
};
const deOtraApp = (que: string): never => {
  throw new ZipDeOtraApp(que);
};
/**
 * ¿Hay un fin de ZIP completo (firma PK\x05\x06 y sus 22 bytes) en `b`? Si la firma está pero
 * no caben sus 22 bytes, el archivo se cortó justo ahí.
 */
const tieneFinCompleto = (b: Uint8Array) => {
  for (let i = b.length - 4; i >= 0; i--)
    if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 0x05 && b[i + 3] === 0x06)
      return i + FIN <= b.length;
  return false;
};

/** Una entrada del ZIP ya revisada en el índice. `leer()` revisa la cabecera local, el tamaño real y el CRC. */
export interface EntradaZip {
  nombre: string;
  tam: number;
  crc: number;
  leer(): Promise<Uint8Array>;
}

export interface ReglasZip {
  /** ¿Se acepta este nombre? (los nombres ya se revisaron como ASCII y sin "..") */
  nombreValido(n: string): boolean;
  /** Tope de entradas. */
  maxEntradas: number;
  /** Tope de bytes para esa entrada. */
  maxTam(n: string): number;
}
/** Lo mínimo de un Blob o File que hace falta para leer: tamaño y pedazos. */
type Archivo = Pick<Blob, "size" | "slice">;
const leerRango = async (a: Archivo, desde: number, hasta: number) =>
  new Uint8Array(await a.slice(desde, hasta).arrayBuffer());

/**
 * Lee el índice del ZIP y revisa todo lo que se puede sin leer los datos:
 * - fin de archivo exacto al final (sin comentario), un solo disco, cantidad de entradas;
 * - cada entrada: sin cifrado ni opciones raras, sin compresión, tamaño comprimido = real, nombre
 *   permitido, sin "..", sin repetidos, sin campos extra ni comentarios, dentro de los topes;
 * - las entradas van una detrás de la otra desde el byte 0 hasta el índice, sin huecos ni solapes.
 * Los datos de cada entrada se revisan al leerla (cabecera local, tamaño real y CRC).
 */
export async function abrirZip(a: Archivo, reglas: ReglasZip): Promise<EntradaZip[]> {
  if (a.size < FIN) throw new ZipIncompleto("archivo demasiado corto");
  if (a.size > MAX_32) mal("archivo demasiado grande");
  const fin = new DataView((await leerRango(a, a.size - FIN, a.size)).buffer);
  if (fin.getUint32(0, true) !== FIRMA_FIN) {
    // Sin el índice al final: o tiene comentario (el fin está antes, a menos de 64 KiB), o está cortado.
    const cola = await leerRango(a, Math.max(0, a.size - FIN - 0xffff), a.size);
    if (tieneFinCompleto(cola)) deOtraApp("el ZIP tiene comentario");
    throw new ZipIncompleto("no termina con el índice del ZIP: el archivo está cortado");
  }
  if (fin.getUint16(4, true) !== 0 || fin.getUint16(6, true) !== 0) mal("ZIP de varios discos");
  const n = fin.getUint16(8, true);
  if (fin.getUint16(10, true) !== n) mal("cantidad de entradas no coincide");
  if (n > reglas.maxEntradas) mal("demasiadas entradas");
  const tamCentral = fin.getUint32(12, true),
    inicioCentral = fin.getUint32(16, true);
  if (fin.getUint16(20, true) !== 0) deOtraApp("el ZIP tiene comentario");
  if (inicioCentral + tamCentral !== a.size - FIN) mal("el índice no está donde dice");
  if (tamCentral > n * (CENTRAL + 256)) mal("índice demasiado grande");
  const cd = await leerRango(a, inicioCentral, inicioCentral + tamCentral),
    v = new DataView(cd.buffer);
  const entradas: EntradaZip[] = [],
    vistos = new Set<string>();
  let p = 0,
    esperado = 0;
  for (let i = 0; i < n; i++) {
    if (p + CENTRAL > cd.length) mal("índice cortado");
    if (v.getUint32(p, true) !== FIRMA_CENTRAL) mal("entrada del índice sin firma");
    const flags = v.getUint16(p + 8, true),
      metodo = v.getUint16(p + 10, true),
      crc = v.getUint32(p + 16, true);
    const comp = v.getUint32(p + 20, true),
      tam = v.getUint32(p + 24, true);
    const largoNombre = v.getUint16(p + 28, true),
      extra = v.getUint16(p + 30, true),
      coment = v.getUint16(p + 32, true);
    const disco = v.getUint16(p + 34, true),
      local = v.getUint32(p + 42, true);
    if (flags & 1) mal("entrada cifrada");
    if ((flags & ~UTF8) !== 0)
      deOtraApp("entrada con opciones no soportadas (por ejemplo, «data descriptor»)");
    if (metodo !== 0) deOtraApp("entrada comprimida (se espera sin compresión)");
    if (comp !== tam) mal("tamaño comprimido distinto del real");
    if (extra !== 0 || coment !== 0) deOtraApp("entrada con campos extra");
    if (disco !== 0) mal("entrada en otro disco");
    if (largoNombre === 0 || p + CENTRAL + largoNombre > cd.length) mal("nombre cortado");
    const nb = cd.subarray(p + CENTRAL, p + CENTRAL + largoNombre);
    let nombre = "";
    for (const c of nb) {
      if (c < 0x20 || c > 0x7e) mal("nombre con caracteres no permitidos");
      nombre += String.fromCharCode(c);
    }
    if (nombre.split("/").includes("..") || nombre.startsWith("/") || nombre.includes("\\"))
      mal("nombre con ruta no permitida: " + nombre);
    if (!reglas.nombreValido(nombre)) {
      // Una carpeta, o los archivos de la app dentro de una carpeta: otra app lo volvió a comprimir.
      const sinCarpeta = nombre.slice(nombre.indexOf("/") + 1);
      if (
        nombre.endsWith("/") ||
        nombre.startsWith("__MACOSX/") ||
        (nombre.includes("/") && reglas.nombreValido(sinCarpeta))
      )
        deOtraApp("archivos dentro de una carpeta: " + nombre);
      mal("nombre no permitido: " + nombre);
    }
    if (vistos.has(nombre)) mal("nombre repetido: " + nombre);
    vistos.add(nombre);
    if (tam > reglas.maxTam(nombre)) mal("entrada demasiado grande: " + nombre);
    // Contiguas: cada entrada empieza justo donde terminó la anterior.
    if (local !== esperado) mal("entradas con huecos o solapadas");
    const inicioDatos = local + LOCAL + largoNombre,
      finDatos = inicioDatos + tam;
    if (finDatos > inicioCentral) mal("entrada se sale del archivo");
    esperado = finDatos;
    entradas.push({
      nombre,
      tam,
      crc,
      leer: async () => {
        const b = await leerRango(a, local, finDatos);
        if (b.length !== finDatos - local) mal("entrada cortada: " + nombre);
        const h = new DataView(b.buffer, b.byteOffset, LOCAL);
        if (h.getUint32(0, true) !== FIRMA_LOCAL) mal("cabecera local sin firma: " + nombre);
        if ((h.getUint16(6, true) & ~UTF8) !== 0 || h.getUint16(8, true) !== 0)
          mal("cabecera local con opciones no soportadas: " + nombre);
        if (
          h.getUint32(14, true) !== crc ||
          h.getUint32(18, true) !== tam ||
          h.getUint32(22, true) !== tam
        )
          mal("cabecera local distinta del índice: " + nombre);
        if (h.getUint16(26, true) !== largoNombre || h.getUint16(28, true) !== 0)
          mal("cabecera local con nombre o extra distinto: " + nombre);
        for (let k = 0; k < largoNombre; k++)
          if (b[LOCAL + k] !== nb[k]) mal("cabecera local con otro nombre: " + nombre);
        const datos = b.subarray(LOCAL + largoNombre);
        if (datos.length !== tam) mal("tamaño real distinto del declarado: " + nombre);
        if (crc32(datos) !== crc) mal("CRC no coincide (archivo dañado): " + nombre);
        return datos;
      },
    });
    p += CENTRAL + largoNombre;
  }
  if (p !== cd.length) mal("sobran bytes en el índice");
  if (esperado !== inicioCentral) mal("hay bytes escondidos antes del índice");
  return entradas;
}
