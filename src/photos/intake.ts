import { borradorURL } from "./urls";
import { $, esc } from "../lib/dom";
import { today, ymd } from "../lib/dates";
import { agregarFotos, AnimalNoEsta, type FotoNueva } from "../db/repo";
import { ui, recargarDatos, requestRender } from "../state";
import { byId } from "../model/queries";
import { toast, avisarFallo, avisoError, ocultarToast } from "../ui/toast";
import { procesarFoto, FotoIlegible } from "./process";
import { fechaExif } from "./exif";
import { conTrabajo } from "../lib/ocupado";
import { guardaFotos, SIN_FOTOS } from "../db/blobs";

/** Fotos que se pudieron preparar y cuántas no (`ilegibles`: el celular no pudo abrir el archivo). */
export interface Recibidas {
  fotos: FotoNueva[];
  fallidas: number;
  ilegibles: number;
}

/** Prepara las fotos de a una. Si una falla, sigue con las demás y la cuenta. */
export async function procesarVarias(
  files: File[],
  fecha: (f: File) => Promise<string> | string,
  procesar: typeof procesarFoto = procesarFoto,
): Promise<Recibidas> {
  const r: Recibidas = { fotos: [], fallidas: 0, ilegibles: 0 };
  for (const f of files) {
    try {
      r.fotos.push({ ...(await procesar(f)), fecha: await fecha(f) });
    } catch (e) {
      console.warn("No se pudo preparar una foto:", e);
      r.fallidas++;
      if (e instanceof FotoIlegible) r.ilegibles++;
    }
  }
  return r;
}

const PISTA_FORMATO =
  " Puede estar en un formato que este celular no abre (como HEIC): tómala con la cámara de la app o elige otra.";

/** Mensaje al terminar: cuántas se guardaron y, si alguna falló, por qué puede ser. `agregadas` es para el animal nuevo. */
export function mensajeFotos(
  r: Pick<Recibidas, "fallidas" | "ilegibles"> & { guardadas: number },
  agregadas = false,
): string {
  const { guardadas: g, fallidas: f, ilegibles: i } = r;
  if (!f)
    return g > 1
      ? agregadas
        ? "Fotos agregadas"
        : "Fotos guardadas"
      : agregadas
        ? "Foto agregada"
        : "Foto guardada";
  const pista = i ? PISTA_FORMATO : " Vuelve a intentar.";
  if (!g)
    return (
      (f === 1 ? "No se pudo abrir la foto." : "No se pudo abrir ninguna de las " + f + " fotos.") +
      pista +
      " No se cambió nada."
    );
  return (
    (g === 1
      ? "Se " + (agregadas ? "agregó" : "guardó") + " 1 foto"
      : "Se " + (agregadas ? "agregaron " : "guardaron ") + g + " fotos") +
    ", pero " +
    (f === 1 ? "1 no se pudo abrir." : f + " no se pudieron abrir.") +
    pista
  );
}

/**
 * Fecha de cada foto: hoy si viene de la cámara. De la galería, la de la toma (EXIF); si el archivo
 * no la trae, la de modificación del archivo (en iPhone suele ser el momento en que se eligió).
 */
export const fechaDe = (camara: boolean) => async (f: File) => {
  const hoy = today();
  if (camara) return hoy;
  return (await fechaExif(f, hoy)) ?? (f.lastModified ? ymd(new Date(f.lastModified)) : hoy);
};

/** El animal se borró (en otra ventana, o mientras se elegían las fotos). */
export const ANIMAL_NO_ESTA = "Este animal ya no está. No se guardó ninguna foto.";
/** Se salió de «Nuevo animal» antes de que terminaran de prepararse las fotos. */
export const SALISTE =
  "Saliste de «Nuevo animal» antes de que terminaran las fotos. No se agregaron: vuelve a tomarlas.";
/** Si alguna foto falló, el mensaje queda en una hoja hasta tocar «Entendido»; si no, mensaje corto. */
const avisarFotos = (msg: string, fallo: boolean) => {
  if (fallo) avisoError(msg);
  else toast(msg);
};
/** Recibe fotos de la cámara o la galería según `ui.target` (borrador de animal nuevo o animal existente). */
async function recibirFotos(files: File[], camara: boolean) {
  const t = ui.target;
  if (!t || !files.length) return;
  toast(files.length > 1 ? "Guardando fotos…" : "Guardando foto…", 60000);
  // Donde el navegador no guarda Blob, guardar la foto se quedaría esperando para siempre.
  if (!(await guardaFotos())) {
    avisoError(SIN_FOTOS);
    return;
  }
  try {
    if (t.type === "draft") {
      const borrador = ui.draft;
      if (!borrador) {
        ocultarToast();
        return;
      }
      const r = await procesarVarias(files, fechaDe(camara));
      // Si mientras tanto se salió del formulario, ese borrador ya se descartó.
      if (ui.draft !== borrador) {
        avisoError(SALISTE);
        return;
      }
      borrador.photos.push(...r.fotos);
      const box = $("#draftph");
      if (box)
        box.innerHTML = borrador.photos
          .map((p) => '<img alt="" src="' + esc(borradorURL(p.thumb)) + '">')
          .join("");
      avisarFotos(mensajeFotos({ ...r, guardadas: r.fotos.length }, true), r.fallidas > 0);
      return;
    }
    const a = byId(t.id);
    if (!a) {
      avisoError(ANIMAL_NO_ESTA);
      return;
    }
    // Primero se preparan todas; después se guardan (con la portada) en una sola transacción.
    const r = await procesarVarias(files, fechaDe(camara));
    if (r.fotos.length) {
      try {
        await agregarFotos(a.id, r.fotos);
      } catch (e) {
        if (e instanceof AnimalNoEsta) avisoError(ANIMAL_NO_ESTA);
        else avisarFallo(e, "No se pudo guardar la foto. No se cambió nada: vuelve a intentar.");
        return;
      }
      const leida = await recargarDatos();
      requestRender(true);
      if (!leida) return;
    }
    avisarFotos(mensajeFotos({ ...r, guardadas: r.fotos.length }), r.fallidas > 0);
  } catch (e) {
    avisarFallo(e, "No se pudo guardar la foto. No se cambió nada: vuelve a intentar.");
  }
}
export function initPhotoInputs() {
  $<HTMLInputElement>("#inCam").addEventListener("change", (e) => {
    const i = e.target as HTMLInputElement;
    const f = [...i.files!];
    i.value = "";
    void conTrabajo(() => recibirFotos(f, true));
  });
  $<HTMLInputElement>("#inGal").addEventListener("change", (e) => {
    const i = e.target as HTMLInputElement;
    const f = [...i.files!];
    i.value = "";
    void conTrabajo(() => recibirFotos(f, false));
  });
}
