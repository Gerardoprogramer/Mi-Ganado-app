// Fotos de cámara y galería: se suelta la memoria de cada imagen (Safari tiene tope para los canvas),
// un toBlob vacío es error, y si una foto no se puede abrir (HEIC en Chrome de Android) se guardan
// las demás con un mensaje claro.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { drawBlob, procesarFoto, FotoIlegible } from "../src/photos/process";
import { procesarVarias, mensajeFotos } from "../src/photos/intake";

interface Lienzo {
  width: number;
  height: number;
  getContext: () => { drawImage: () => void };
  toBlob: (cb: (b: Blob | null) => void) => void;
}
let lienzos: Lienzo[] = [];
let toBlobDa: () => Blob | null = () => new Blob(["x"], { type: "image/jpeg" });
const urls = { creadas: 0, liberadas: 0 };

beforeEach(() => {
  lienzos = [];
  toBlobDa = () => new Blob(["x"], { type: "image/jpeg" });
  urls.creadas = urls.liberadas = 0;
  vi.stubGlobal("document", {
    createElement: () => {
      const c: Lienzo = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: () => {} }),
        toBlob: (cb) => queueMicrotask(() => cb(toBlobDa())),
      };
      lienzos.push(c);
      return c;
    },
  });
  vi.stubGlobal("URL", {
    createObjectURL: () => {
      urls.creadas++;
      return "blob:x";
    },
    revokeObjectURL: () => {
      urls.liberadas++;
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

const bitmap = (w = 4000, h = 3000) => ({ width: w, height: h, close: vi.fn() });

test("cada foto se convierte en completa y miniatura; el bitmap se cierra y los canvas quedan en 0×0", async () => {
  const b = bitmap();
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => b),
  );
  const r = await procesarFoto(new Blob(["jpg"]));
  expect(r.full).toBeInstanceOf(Blob);
  expect(r.thumb).toBeInstanceOf(Blob);
  expect(b.close).toHaveBeenCalledTimes(1);
  expect(lienzos.length).toBe(2);
  for (const c of lienzos) expect([c.width, c.height]).toEqual([0, 0]);
});

test("si el canvas no entrega la foto (toBlob da null) es un error, y el bitmap igual se cierra", async () => {
  const b = bitmap();
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => b),
  );
  toBlobDa = () => null;
  await expect(procesarFoto(new Blob(["jpg"]))).rejects.toThrow("No se pudo convertir la foto");
  expect(b.close).toHaveBeenCalledTimes(1);
  expect(lienzos.every((c) => c.width === 0 && c.height === 0)).toBe(true);
});

test("si el navegador entrega PNG en vez de JPEG (toBlob sin JPEG), es error: el respaldo exige JPEG", async () => {
  const b = bitmap();
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => b),
  );
  toBlobDa = () => new Blob(["png"], { type: "image/png" });
  await expect(procesarFoto(new Blob(["jpg"]))).rejects.toThrow("No se pudo convertir la foto");
  expect(b.close).toHaveBeenCalledTimes(1);
});

test("drawBlob reduce al lado mayor pedido sin agrandar fotos chicas", async () => {
  const tam: number[][] = [];
  vi.stubGlobal("document", {
    createElement: () => {
      const c: Lienzo = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: () => tam.push([c.width, c.height]) }),
        toBlob: (cb) => cb(new Blob(["x"], { type: "image/jpeg" })),
      };
      return c;
    },
  });
  await drawBlob(bitmap(8064, 6048), 1400, 0.78);
  await drawBlob(bitmap(300, 200), 1400, 0.78);
  expect(tam).toEqual([
    [1400, 1050],
    [300, 200],
  ]);
});

/** Image falso: `ok` decide si el navegador puede abrir el archivo. */
function imagenFalsa(ok: boolean) {
  return class {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = ok ? 800 : 0;
    width = this.naturalWidth;
    height = ok ? 600 : 0;
    set src(_: string) {
      queueMicrotask(() => (ok ? this.onload?.() : this.onerror?.()));
    }
  };
}

test("plan B con <img>: la URL temporal se libera al terminar", async () => {
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => {
      throw new Error("no");
    }),
  );
  vi.stubGlobal("Image", imagenFalsa(true));
  await procesarFoto(new Blob(["jpg"]));
  expect(urls).toEqual({ creadas: 1, liberadas: 1 });
});

test("un archivo que el navegador no abre (HEIC en Android) da FotoIlegible y libera la URL", async () => {
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => {
      throw new Error("no");
    }),
  );
  vi.stubGlobal("Image", imagenFalsa(false));
  await expect(procesarFoto(new Blob(["heic"]))).rejects.toBeInstanceOf(FotoIlegible);
  expect(urls).toEqual({ creadas: 1, liberadas: 1 });
});

const archivo = (n: string) => new File([n], n, { lastModified: Date.UTC(2024, 4, 10, 12) });

test("de varias fotos, se preparan las buenas y se cuentan las que fallan", async () => {
  const procesar = vi.fn(async (f: Blob) => {
    const n = (f as File).name;
    if (n.endsWith(".heic")) throw new FotoIlegible();
    if (n === "rota.jpg") throw new Error("memoria");
    return { full: new Blob(["f"]), thumb: new Blob(["t"]) };
  });
  const r = await procesarVarias(
    [archivo("a.jpg"), archivo("b.heic"), archivo("c.jpg"), archivo("rota.jpg")],
    () => "2024-05-10",
    procesar,
  );
  expect(r.fotos.length).toBe(2);
  expect(r.fotos[0].fecha).toBe("2024-05-10");
  expect(r.fallidas).toBe(2);
  expect(r.ilegibles).toBe(1);
});

test("mensajes claros según cuántas se guardaron y por qué fallaron", () => {
  expect(mensajeFotos({ guardadas: 1, fallidas: 0, ilegibles: 0 })).toBe("Foto guardada");
  expect(mensajeFotos({ guardadas: 3, fallidas: 0, ilegibles: 0 })).toBe("Fotos guardadas");
  expect(mensajeFotos({ guardadas: 2, fallidas: 0, ilegibles: 0 }, true)).toBe("Fotos agregadas");
  expect(mensajeFotos({ guardadas: 0, fallidas: 1, ilegibles: 1 })).toBe(
    "No se pudo abrir la foto. Puede estar en un formato que este celular no abre (como HEIC): tómala con la cámara de la app o elige otra. No se cambió nada.",
  );
  expect(mensajeFotos({ guardadas: 0, fallidas: 3, ilegibles: 0 })).toBe(
    "No se pudo abrir ninguna de las 3 fotos. Vuelve a intentar. No se cambió nada.",
  );
  expect(mensajeFotos({ guardadas: 4, fallidas: 1, ilegibles: 1 })).toBe(
    "Se guardaron 4 fotos, pero 1 no se pudo abrir. Puede estar en un formato que este celular no abre (como HEIC): tómala con la cámara de la app o elige otra.",
  );
  expect(mensajeFotos({ guardadas: 1, fallidas: 2, ilegibles: 0 }, true)).toBe(
    "Se agregó 1 foto, pero 2 no se pudieron abrir. Vuelve a intentar.",
  );
});
