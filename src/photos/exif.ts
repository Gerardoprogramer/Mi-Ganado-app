// Fecha de la toma de una foto JPEG, leída del EXIF. Lector mínimo: solo busca la fecha
// (DateTimeOriginal, si no DateTimeDigitized, si no DateTime) y descarta todo lo demás.
// Nunca lanza: con un archivo raro, truncado o con valores falsos devuelve null.

/** Solo se leen los primeros bytes: el EXIF va al principio del JPEG (APP1 mide como mucho 64 KB). */
export const BYTES_EXIF = 128 * 1024;
/** Tope de entradas por directorio: más que eso es un archivo dañado o hecho a propósito. */
const MAX_ENTRADAS = 512;

const TAG_EXIF_IFD = 0x8769,
  TAG_ORIGINAL = 0x9003,
  TAG_DIGITALIZADA = 0x9004,
  TAG_FECHA = 0x0132;

/** "AAAA:MM:DD HH:MM:SS" del EXIF a "AAAA-MM-DD", si es una fecha real, desde 1990 y no después de `hoy`. */
export function fechaDeTexto(t: string, hoy: string): string | null {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T]\d{2}:\d{2}:\d{2}/.exec(t);
  if (!m) return null;
  const a = +m[1],
    me = +m[2],
    d = +m[3];
  if (a < 1990 || me < 1 || me > 12 || d < 1) return null;
  if (d > new Date(Date.UTC(a, me, 0)).getUTCDate()) return null;
  const f = m[1] + "-" + m[2] + "-" + m[3];
  return f <= hoy ? f : null;
}

/** Busca la fecha en los bytes de un JPEG. Exportada para las pruebas. */
export function fechaExifDeBytes(b: Uint8Array, hoy: string): string | null {
  try {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (b.length < 4 || v.getUint16(0) !== 0xffd8) return null;
    let i = 2;
    while (i + 4 <= b.length) {
      if (b[i] !== 0xff) return null;
      const marca = b[i + 1];
      if (marca === 0xff) {
        i++;
        continue;
      }
      if (marca === 0xda || marca === 0xd9) return null; // empieza la imagen o termina el archivo: no hay EXIF
      const largo = v.getUint16(i + 2);
      if (largo < 2) return null;
      const ini = i + 4,
        fin = Math.min(b.length, i + 2 + largo);
      if (
        marca === 0xe1 &&
        fin - ini >= 14 &&
        String.fromCharCode(...b.subarray(ini, ini + 6)) === "Exif\0\0"
      )
        return fechaDeTiff(b.subarray(ini + 6, fin), hoy);
      i += 2 + largo;
    }
    return null;
  } catch {
    return null;
  }
}

/** Lee el bloque TIFF del EXIF: directorio 0 y, si lo hay, el directorio EXIF. */
function fechaDeTiff(t: Uint8Array, hoy: string): string | null {
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength);
  if (t.length < 8) return null;
  const orden = v.getUint16(0);
  if (orden !== 0x4949 && orden !== 0x4d4d) return null;
  const le = orden === 0x4949;
  const u16 = (o: number) => (o + 2 <= t.length ? v.getUint16(o, le) : -1);
  const u32 = (o: number) => (o + 4 <= t.length ? v.getUint32(o, le) : -1);
  if (u16(2) !== 42) return null;
  /** Entradas de un directorio: etiqueta → [tipo, cantidad, posición del valor]. */
  const leerDir = (o: number) => {
    const r = new Map<number, [number, number, number]>();
    const n = u16(o);
    if (o < 8 || n < 0 || n > MAX_ENTRADAS || o + 2 + n * 12 > t.length) return r;
    for (let k = 0; k < n; k++) {
      const e = o + 2 + k * 12;
      r.set(u16(e), [u16(e + 2), u32(e + 4), e + 8]);
    }
    return r;
  };
  const texto = (e?: [number, number, number]) => {
    if (!e) return null;
    const [tipo, cant, pos] = e;
    if (tipo !== 2 || cant < 19 || cant > 64) return null; // ASCII de 20 bytes: "AAAA:MM:DD HH:MM:SS\0"
    const o = u32(pos);
    if (o < 8 || o + cant > t.length) return null;
    return fechaDeTexto(String.fromCharCode(...t.subarray(o, o + 19)), hoy);
  };
  const ifd0 = leerDir(u32(4));
  const exif = ifd0.get(TAG_EXIF_IFD);
  const dirExif =
    exif && exif[0] === 4 && exif[1] === 1
      ? leerDir(u32(exif[2]))
      : new Map<number, [number, number, number]>();
  return (
    texto(dirExif.get(TAG_ORIGINAL)) ??
    texto(dirExif.get(TAG_DIGITALIZADA)) ??
    texto(ifd0.get(TAG_FECHA))
  );
}

/** Fecha de la toma ("AAAA-MM-DD") o null si el archivo no la trae o no se puede leer. */
export async function fechaExif(f: Blob, hoy: string): Promise<string | null> {
  try {
    return fechaExifDeBytes(new Uint8Array(await f.slice(0, BYTES_EXIF).arrayBuffer()), hoy);
  } catch {
    return null;
  }
}
