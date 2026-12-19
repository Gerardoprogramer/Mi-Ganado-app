import type { DatosV6, FotoMeta } from "../model/types";
import { getOne, put } from "../db/idb";
import { today } from "../lib/dates";
import { $ } from "../lib/dom";
import { S } from "../state";
import { toast } from "../ui/toast";
import { crearZip, type EntradaNueva } from "./zip";
import { BYTES_FOTO } from "./duracion";
import { cuentasParaRespaldo, recuperado } from "../model/ventas";
import { alquilerParaRespaldo } from "../model/alquiler";

/**
 * Nombre del archivo de respaldo: mi-ganado-respaldo-AAAA-MM-DD.ganado (fecha local). Por dentro es
 * el mismo ZIP; con otra extensión, Archivos de iOS no lo descomprime al tocarlo y nadie lo «abre»
 * por error. Restaurar mira los bytes, no la extensión: los .zip y .json de antes siguen sirviendo.
 */
export const nombreRespaldo = (hoy = today()) => "mi-ganado-respaldo-" + hoy + ".ganado";
/**
 * Tipo del archivo: genérico, porque .ganado no es un tipo conocido. Safari comparte cualquier tipo;
 * Chrome solo comparte una lista de extensiones y tipos (ni .ganado ni .zip están): share() da
 * NotAllowedError y el respaldo se descarga (entregarRespaldo).
 */
export const TIPO_RESPALDO = "application/octet-stream";

/**
 * Respaldo v6: un ZIP sin compresión con datos.json (potreros, animales, registros, recordatorios,
 * cuentas, ventas, pagos de alquiler y los datos de cada foto) y la foto completa de cada una en fotos/<id>.jpg. Las fotos no se copian a memoria:
 * se leen de a una solo para calcular su CRC y el archivo final las referencia.
 * Si a una foto le falta la completa, va la miniatura: mejor chica que perdida.
 */
export async function buildBackup(
  ahora = new Date(),
  alAvanzar?: (hechas: number, total: number) => void,
) {
  const photos: FotoMeta[] = [],
    fotos: EntradaNueva[] = [];
  for (const p of S.photos) {
    const f = await getOne("full", p.id),
      b = f ? f.blob : p.thumb;
    if (!b) continue;
    photos.push({ id: p.id, animalId: p.animalId, fecha: p.fecha, nota: p.nota, creado: p.creado });
    fotos.push({ nombre: "fotos/" + p.id + ".jpg", datos: b });
  }
  const alq = alquilerParaRespaldo(S.potreros, S.pagosAlquiler, S.movimientos, recuperado);
  const c = cuentasParaRespaldo(
    S.categorias,
    alq.movimientos,
    S.ventas,
    new Set(S.animals.map((a) => a.id)),
  );
  const datos: DatosV6 = {
    app: "mi-ganado",
    version: 6,
    fecha: ahora.toISOString(),
    potreros: alq.potreros,
    animals: S.animals,
    events: S.events,
    reminders: S.reminders,
    categorias: c.categorias,
    movimientos: c.movimientos,
    ventas: c.ventas,
    pagosAlquiler: alq.pagos,
    photos,
  };
  const zip = await crearZip(
    [{ nombre: "datos.json", datos: new TextEncoder().encode(JSON.stringify(datos)) }, ...fotos],
    ahora,
    alAvanzar && ((h, t) => alAvanzar(Math.max(0, h - 1), t - 1)),
  );
  return new File([zip], nombreRespaldo(), { type: TIPO_RESPALDO });
}
/** Más o menos cuánto pesará el respaldo: lo que usa la app según el navegador, o las fotos por un peso típico. */
export async function bytesUsados() {
  try {
    const e = await navigator.storage.estimate();
    if (e.usage) return e.usage;
  } catch {
    /* sin dato */
  }
  return S.photos.length * BYTES_FOTO;
}
export async function markBackup() {
  S.lastBackup = new Date().toISOString();
  // El archivo ya salió: si no se puede anotar la fecha (sin espacio), no es para fallar el respaldo.
  try {
    await put("meta", { k: "lastBackup", v: S.lastBackup });
  } catch (e) {
    console.warn("No se pudo anotar la fecha del respaldo:", e);
  }
  const l = $("#lastbk");
  if (l) l.textContent = "Último respaldo: hoy.";
}
/** Cuánto esperar antes de soltar la URL del archivo: con un respaldo grande la descarga tarda en empezar (en iOS sale antes una vista previa). */
export const SOLTAR_DESCARGA_MS = 60_000;
export function descargar(f: File) {
  const u = URL.createObjectURL(f),
    a = document.createElement("a");
  a.href = u;
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), SOLTAR_DESCARGA_MS);
}
/**
 * Entrega el archivo: la hoja de compartir del celular (en iPhone, «Guardar en Archivos») o, si no
 * se puede, una descarga. Anota la fecha del respaldo. Devuelve false si el usuario canceló.
 * Al compartir no se puede saber si el destino lo guardó (por ejemplo «Copiar» no guarda nada):
 * por eso dice «Respaldo compartido» y no «guardado».
 */
export const RESPALDO_COMPARTIDO =
  "Respaldo compartido. Revisa que quedó guardado en Archivos, iCloud o Drive.";
let entregando = false;
export async function entregarRespaldo(f: File) {
  // Un doble toque: el segundo share() falla mientras la hoja de compartir está abierta y caería en la descarga.
  if (entregando) return false;
  entregando = true;
  try {
    try {
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f], title: "Respaldo Mi Ganado" });
        await markBackup();
        toast(RESPALDO_COMPARTIDO, 4000);
        return true;
      }
    } catch (x) {
      if (x && (x as Error).name === "AbortError") return false;
    }
    descargar(f);
    await markBackup();
    toast("Respaldo descargado");
    return true;
  } finally {
    entregando = false;
  }
}
