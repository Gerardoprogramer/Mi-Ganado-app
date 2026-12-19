// Lectura de un archivo de respaldo: ZIP (v6, el que crea la app, o v2 a v5 de antes) o JSON (v1, respaldos de antes).
// Los v1 y v2 traen el potrero como texto: se pasa a potreros igual que en la migración v4 de la base.
// Los de antes del v4 no traen cuentas: llegan sin categorías ni movimientos. Los de antes del v5 no
// traen ventas ni el origen de los animales: llegan sin ventas y con origen "" (igual que la migración v6).
// Los de antes del v6 no traen alquileres: los potreros llegan propios y sin archivar (igual que la
// migración v7) y sin pagos de alquiler.
// Todo se revisa antes de tocar la base. Las fotos del ZIP se leen de a una al restaurar,
// sin cargar el archivo entero en memoria.
import type {
  Animal,
  AnimalSinOrigen,
  Categoria,
  Evento,
  FotoMeta,
  Movimiento,
  PagoAlquiler,
  Potrero,
  PotreroSinArchivo,
  Recordatorio,
  RespaldoV1,
  Venta,
} from "../model/types";
import { desdeTexto } from "../model/potreros";
import { abrirZip, ZipDeOtraApp, ZipIncompleto, ZipInvalido } from "./zip";
import {
  ArchivoDemasiadoGrande,
  ID,
  MAX_ARCHIVO,
  MAX_DATOS,
  MAX_FILAS,
  MAX_FOTO_BYTES,
  RespaldoInvalido,
  validarDatos,
  validarRespaldo,
} from "./validar";

/** El archivo no es ni un ZIP ni un JSON de Mi Ganado. */
export class NoEsRespaldo extends RespaldoInvalido {
  override name = "NoEsRespaldo";
}
/** El archivo pesa 0 bytes: llegó vacío, o se borró después de elegirlo (Chrome no lo distingue). */
export class ArchivoVacio extends RespaldoInvalido {
  override name = "ArchivoVacio";
}
/** Empieza como un respaldo pero le falta el final (se cortó al copiarlo, enviarlo o descargarlo). */
export class ArchivoIncompleto extends RespaldoInvalido {
  override name = "ArchivoIncompleto";
}
/** Es un ZIP con el respaldo, pero otra app lo volvió a armar (ver ZipDeOtraApp). */
export class ArchivoReempacado extends RespaldoInvalido {
  override name = "ArchivoReempacado";
}
/**
 * El navegador no pudo leer el archivo: no es que esté dañado. Pasa si se movió o se borró después
 * de elegirlo, si cambió mientras se leía o si el celular no dio permiso (NotReadableError,
 * NotFoundError, SecurityError…). `cause` trae el error original.
 */
export class ArchivoIlegible extends RespaldoInvalido {
  override name = "ArchivoIlegible";
}
/** Lo que no es un error del formato (ZipInvalido o RespaldoInvalido) vino de leer el archivo. */
const deLectura = (e: unknown) =>
  e instanceof ZipInvalido || e instanceof RespaldoInvalido
    ? e
    : new ArchivoIlegible("no se pudo leer: " + ((e as Error)?.name ?? String(e)), { cause: e });
/** Pasa un error del lector ZIP a uno de respaldo; los de lectura, a ArchivoIlegible. */
const deZip = (e: unknown) =>
  e instanceof ZipIncompleto
    ? new ArchivoIncompleto("zip: " + e.message)
    : e instanceof ZipDeOtraApp
      ? new ArchivoReempacado("zip: " + e.message)
      : e instanceof ZipInvalido
        ? new RespaldoInvalido("zip: " + e.message)
        : deLectura(e);
/** Lee con `leer()`; si el navegador falla al leer, lanza ArchivoIlegible. */
async function leyendo<T>(leer: () => Promise<T>): Promise<T> {
  try {
    return await leer();
  } catch (e) {
    throw deLectura(e);
  }
}

/** Un respaldo ya revisado, de cualquier versión: los datos en memoria y las fotos que se leen de a una. */
export interface Respaldo {
  version: 1 | 2 | 3 | 4 | 5 | 6;
  fecha: string;
  potreros: Potrero[];
  /** Categorías propias. Vacío en los respaldos de antes de las cuentas (v1 a v3). */
  categorias: Categoria[];
  movimientos: Movimiento[];
  /** Vacío en los respaldos de antes de las ventas (v1 a v4). */
  ventas: Venta[];
  /** Vacío en los respaldos de antes de los alquileres (v1 a v5). */
  pagosAlquiler: PagoAlquiler[];
  animals: Animal[];
  events: Evento[];
  reminders: Recordatorio[];
  photos: FotoMeta[];
  /** Bytes de todas las fotos (para revisar el espacio antes de empezar). */
  bytesFotos: number;
  /** Foto completa ya revisada: JPEG por sus bytes y con tipo image/jpeg. Lanza si está dañada. */
  leerFoto(id: string): Promise<Blob>;
}

/** data URL ("data:image/jpeg;base64,...") a bytes. */
function d2b(u: string) {
  const b = u.slice(u.indexOf(",") + 1),
    bin = atob(b),
    n = bin.length,
    a = new Uint8Array(n);
  for (let i = 0; i < n; i++) a[i] = bin.charCodeAt(i);
  return a;
}
/** ¿Empieza como un JPEG (FF D8 FF)? */
export const esJPEG = (a: Uint8Array) =>
  a.length > 3 && a[0] === 0xff && a[1] === 0xd8 && a[2] === 0xff;
/** Bytes a Blob JPEG. Rechaza lo que no sea JPEG y fuerza el tipo: así un blob: nunca se abre como HTML. */
const jpeg = (a: Uint8Array) => {
  if (!esJPEG(a)) throw new RespaldoInvalido("la foto no es un JPEG");
  return new Blob([new Uint8Array(a)], { type: "image/jpeg" });
};
/** Foto de un respaldo v1 (data URL) a Blob JPEG. */
export const fotoDeRespaldo = (u: string) => jpeg(d2b(u));

/** Lee el texto de un respaldo v1 (JSON). Lanza si no es JSON o no pasa `validarRespaldo`. */
export function leerRespaldo(text: string): RespaldoV1 {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // Un JSON cortado no termina con "}": se avisa como incompleto, no como dañado.
    if (!text.trimEnd().endsWith("}")) throw new ArchivoIncompleto("el JSON está cortado");
    throw new RespaldoInvalido("el archivo no es JSON");
  }
  if (typeof data !== "object" || data === null || (data as { app?: unknown }).app !== "mi-ganado")
    throw new NoEsRespaldo("app: no es un respaldo de Mi Ganado");
  return validarRespaldo(data);
}

/** Animales de un respaldo de antes del v5: origen "" al final de cada uno, como la migración v6. */
const conOrigen = (animals: AnimalSinOrigen[]): Animal[] =>
  animals.map((a) => ({ ...a, origen: "" }));
/** Potreros de un respaldo de antes del v6: sin archivar, al final de cada uno, como la migración v7. */
const conArchivado = (potreros: PotreroSinArchivo[]): Potrero[] =>
  potreros.map((p) => ({ ...p, archivado: false }));
/** Respaldo v1 ya validado, con la misma forma que uno v2. */
export function desdeV1(d: RespaldoV1): Respaldo {
  const datos = new Map(d.photos.map((p) => [p.id, p.data]));
  const t = desdeTexto(d.animals, d.events);
  return {
    version: 1,
    fecha: d.fecha,
    ...t,
    potreros: conArchivado(t.potreros),
    animals: conOrigen(t.animals),
    categorias: [],
    movimientos: [],
    ventas: [],
    pagosAlquiler: [],
    reminders: d.reminders,
    photos: d.photos.map(({ data: _, ...meta }) => meta),
    bytesFotos: d.photos.reduce((n, p) => n + Math.ceil(p.data.length * 0.75), 0),
    leerFoto: async (id) => fotoDeRespaldo(datos.get(id) ?? ""),
  };
}

const FOTO = /^fotos\/([A-Za-z0-9_-]{1,64})\.jpg$/;
const DATOS = "datos.json";

/** Respaldo v2 a v6: ZIP con datos.json y una foto por archivo en fotos/<id>.jpg. */
async function leerZip(file: Pick<Blob, "size" | "slice">): Promise<Respaldo> {
  let entradas;
  try {
    entradas = await abrirZip(file, {
      nombreValido: (n) => n === DATOS || FOTO.test(n),
      maxEntradas: MAX_FILAS + 1,
      maxTam: (n) => (n === DATOS ? MAX_DATOS : MAX_FOTO_BYTES),
    });
  } catch (e) {
    throw deZip(e);
  }
  const datos = entradas.find((e) => e.nombre === DATOS);
  if (!datos) throw new NoEsRespaldo("zip: no tiene datos.json");
  let bytes: Uint8Array;
  try {
    bytes = await datos.leer();
  } catch (e) {
    throw deZip(e);
  }
  let texto: string;
  try {
    texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new RespaldoInvalido("datos.json no es texto UTF-8");
  }
  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch {
    throw new RespaldoInvalido("datos.json no es JSON");
  }
  const d = validarDatos(json);
  // Cada foto de datos.json tiene exactamente su archivo, y no sobra ninguno.
  const fotos = new Map(
    entradas.filter((e) => e.nombre !== DATOS).map((e) => [FOTO.exec(e.nombre)![1], e]),
  );
  for (const p of d.photos)
    if (!fotos.has(p.id)) throw new RespaldoInvalido("falta el archivo de la foto " + p.id);
  if (fotos.size !== d.photos.length)
    throw new RespaldoInvalido("hay fotos en el ZIP que no están en datos.json");
  const t = d.version === 2 ? desdeTexto(d.animals, d.events) : d;
  return {
    version: d.version,
    fecha: d.fecha,
    potreros: d.version === 6 ? d.potreros : conArchivado(t.potreros as PotreroSinArchivo[]),
    animals: d.version === 5 || d.version === 6 ? d.animals : conOrigen(t.animals),
    events: t.events,
    ...(d.version === 4 || d.version === 5 || d.version === 6
      ? { categorias: d.categorias, movimientos: d.movimientos }
      : { categorias: [], movimientos: [] }),
    ventas: d.version === 5 || d.version === 6 ? d.ventas : [],
    pagosAlquiler: d.version === 6 ? d.pagosAlquiler : [],
    reminders: d.reminders,
    photos: d.photos,
    bytesFotos: d.photos.reduce((n, p) => n + fotos.get(p.id)!.tam, 0),
    leerFoto: async (id) => {
      const e = ID.test(id) ? fotos.get(id) : undefined;
      if (!e) throw new RespaldoInvalido("foto desconocida");
      let b: Uint8Array;
      try {
        b = await e.leer();
      } catch (x) {
        throw deZip(x);
      }
      return jpeg(b);
    },
  };
}

/**
 * Lee y revisa un archivo elegido por el usuario. Mira los primeros bytes (no el nombre ni el tipo,
 * que cambian al pasar por WhatsApp, Drive o Descargas): "PK\x03\x04" es ZIP, "{" es JSON.
 * Cualquier otra cosa no es un respaldo. Cada causa lanza su propio error (ver mensajeArchivo).
 */
export async function leerArchivoRespaldo(
  file: Pick<Blob, "size" | "slice" | "text">,
): Promise<Respaldo> {
  // Chrome también da 0 bytes si el archivo se borró después de elegirlo (no da error al leer).
  if (file.size === 0) throw new ArchivoVacio("el archivo tiene 0 bytes");
  const cabeza = new Uint8Array(await leyendo(() => file.slice(0, 64).arrayBuffer()));
  // El tamaño dice que hay datos pero no se pudo leer nada: el archivo cambió o ya no está.
  if (!cabeza.length) throw new ArchivoIlegible("no se leyó ningún byte");
  if (cabeza[0] === 0x50 && cabeza[1] === 0x4b && cabeza[2] === 0x03 && cabeza[3] === 0x04)
    return leerZip(file);
  let i = cabeza[0] === 0xef && cabeza[1] === 0xbb && cabeza[2] === 0xbf ? 3 : 0;
  while (
    i < cabeza.length &&
    (cabeza[i] === 0x20 || cabeza[i] === 0x09 || cabeza[i] === 0x0a || cabeza[i] === 0x0d)
  )
    i++;
  if (cabeza[i] !== 0x7b) throw new NoEsRespaldo("no es ZIP ni JSON");
  if (file.size > MAX_ARCHIVO)
    throw new ArchivoDemasiadoGrande("archivo de " + file.size + " bytes");
  return desdeV1(leerRespaldo(await leyendo(() => file.text())));
}
