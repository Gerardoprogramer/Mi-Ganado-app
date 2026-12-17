import type { FotoProcesada } from "../model/types";

/** El navegador no pudo abrir la imagen (por ejemplo HEIC en Chrome de Android, o un archivo dañado). */
export class FotoIlegible extends Error {
  constructor() {
    super("foto ilegible");
    this.name = "FotoIlegible";
  }
}

/** Imagen abierta y cómo soltar su memoria cuando ya no hace falta. */
interface Abierta {
  img: ImageBitmap | HTMLImageElement;
  soltar: () => void;
}

async function abrir(file: Blob): Promise<Abierta> {
  try {
    const b = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { img: b, soltar: () => b.close() };
  } catch {
    /* sin createImageBitmap o no lo abre: se prueba con <img> */
  }
  const u = URL.createObjectURL(file);
  try {
    const i = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new FotoIlegible());
      i.src = u;
    });
    if (!(i.naturalWidth || i.width)) throw new FotoIlegible();
    return { img: i, soltar: () => URL.revokeObjectURL(u) };
  } catch (e) {
    URL.revokeObjectURL(u);
    throw e instanceof FotoIlegible ? e : new FotoIlegible();
  }
}
/**
 * Redimensiona a `max` px en el lado mayor y devuelve un JPEG. Al terminar el canvas queda en 0×0:
 * Safari tiene un tope de memoria para todos los canvas juntos y no siempre la suelta a tiempo.
 */
export function drawBlob(src: ImageBitmap | HTMLImageElement, max: number, q: number) {
  const w0 = src.width || (src as HTMLImageElement).naturalWidth,
    h0 = src.height || (src as HTMLImageElement).naturalHeight,
    k = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w0 * k));
  c.height = Math.max(1, Math.round(h0 * k));
  const vaciar = () => {
    c.width = 0;
    c.height = 0;
  };
  try {
    c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  } catch (e) {
    vaciar();
    throw e;
  }
  return new Promise<Blob>((res, rej) =>
    c.toBlob(
      (b) => {
        vaciar();
        // Si el navegador no sabe hacer JPEG, toBlob entrega PNG sin avisar (así lo dice el estándar).
        // Guardarlo como foto haría un respaldo que no se puede restaurar (allí se exige JPEG).
        if (b && b.type === "image/jpeg") res(b);
        else rej(new Error("No se pudo convertir la foto"));
      },
      "image/jpeg",
      q,
    ),
  );
}
/** Foto completa (1400 px) y miniatura (360 px). Suelta la imagen original al terminar, salga bien o mal. */
export async function procesarFoto(file: Blob): Promise<FotoProcesada> {
  const a = await abrir(file);
  try {
    return { full: await drawBlob(a.img, 1400, 0.78), thumb: await drawBlob(a.img, 360, 0.7) };
  } finally {
    a.soltar();
  }
}
