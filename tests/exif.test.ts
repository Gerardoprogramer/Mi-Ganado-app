// Fecha de la toma desde el EXIF de un JPEG. El lector es a mano y acotado: con archivos truncados,
// basura o valores falsos devuelve null y nunca lanza. Sin fecha, se usa lastModified.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BYTES_EXIF, fechaDeTexto, fechaExif, fechaExifDeBytes } from "../src/photos/exif";
import { fechaDe } from "../src/photos/intake";
import { today } from "../src/lib/dates";
import { fijarDia } from "./helpers";

// «Hoy» fijo: la prueba compara con today() y no depende del reloj real (ni de la medianoche).
beforeEach(() => {
  fijarDia(2026, 12, 15);
});
afterEach(() => vi.useRealTimers());
const HOY = "2026-12-16";

interface Entrada {
  tag: number;
  tipo: number;
  cant: number;
  valor: number[] | string;
}
/**
 * Arma un JPEG mínimo con EXIF: IFD0 con `ifd0` y, si se da `exif`, un directorio EXIF enlazado.
 * Los textos se guardan después de los directorios.
 */
function jpeg(o: { le?: boolean; ifd0?: Entrada[]; exif?: Entrada[]; antes?: number[][] } = {}) {
  const le = o.le ?? true,
    t: number[] = [];
  const u16 = (x: number) => (le ? [x & 255, (x >> 8) & 255] : [(x >> 8) & 255, x & 255]);
  const u32 = (x: number) =>
    le
      ? [x & 255, (x >> 8) & 255, (x >> 16) & 255, x >>> 24]
      : [x >>> 24, (x >> 16) & 255, (x >> 8) & 255, x & 255];
  const ifd0 = [...(o.ifd0 ?? [])],
    exif = o.exif;
  if (exif) ifd0.push({ tag: 0x8769, tipo: 4, cant: 1, valor: [] });
  const largoDir = (n: number) => 2 + n * 12 + 4;
  const pos0 = 8,
    posExif = pos0 + largoDir(ifd0.length);
  let datos = posExif + (exif ? largoDir(exif.length) : 0);
  const extra: number[] = [];
  const dir = (es: Entrada[]) => {
    const r = [...u16(es.length)];
    for (const e of es) {
      r.push(...u16(e.tag), ...u16(e.tipo), ...u32(e.cant));
      if (e.tag === 0x8769 && exif) r.push(...u32(posExif));
      else if (typeof e.valor === "string") {
        r.push(...u32(datos + extra.length));
        extra.push(...e.valor.split("").map((c) => c.charCodeAt(0)));
      } else r.push(...(e.valor.length ? e.valor : [0, 0, 0, 0]));
    }
    return [...r, 0, 0, 0, 0];
  };
  t.push(...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(pos0), ...dir(ifd0));
  if (exif) t.push(...dir(exif));
  t.push(...extra);
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...t];
  const seg = (m: number, d: number[]) => [
    0xff,
    m,
    (d.length + 2) >> 8,
    (d.length + 2) & 255,
    ...d,
  ];
  return new Uint8Array([
    0xff,
    0xd8,
    ...(o.antes ?? []).flat(),
    ...seg(0xe1, app1),
    ...seg(0xdb, [0, 1, 2]),
    0xff,
    0xda,
    0,
    2,
    9,
    9,
    0xff,
    0xd9,
  ]);
}
const txt = (tag: number, s: string): Entrada => ({ tag, tipo: 2, cant: s.length, valor: s });
const ORIGINAL = (s = "2021:03:07 08:15:00\0") => txt(0x9003, s);

test("lee DateTimeOriginal del directorio EXIF, en los dos órdenes de bytes", () => {
  expect(fechaExifDeBytes(jpeg({ exif: [ORIGINAL()] }), HOY)).toBe("2021-03-07");
  expect(fechaExifDeBytes(jpeg({ le: false, exif: [ORIGINAL()] }), HOY)).toBe("2021-03-07");
});

test("prefiere la fecha de la toma; si no, la digitalizada; si no, la del archivo (IFD0)", () => {
  expect(
    fechaExifDeBytes(
      jpeg({
        ifd0: [txt(0x0132, "2024:01:01 00:00:00\0")],
        exif: [txt(0x9004, "2022:02:02 10:00:00\0"), ORIGINAL()],
      }),
      HOY,
    ),
  ).toBe("2021-03-07");
  expect(
    fechaExifDeBytes(
      jpeg({
        ifd0: [txt(0x0132, "2024:01:01 00:00:00\0")],
        exif: [txt(0x9004, "2022:02:02 10:00:00\0")],
      }),
      HOY,
    ),
  ).toBe("2022-02-02");
  expect(fechaExifDeBytes(jpeg({ ifd0: [txt(0x0132, "2024:01:01 00:00:00\0")] }), HOY)).toBe(
    "2024-01-01",
  );
});

test("salta otros segmentos antes del EXIF (JFIF, relleno 0xFF)", () => {
  const jfif = [0xff, 0xe0, 0, 7, 0x4a, 0x46, 0x49, 0x46, 0],
    relleno = [0xff];
  expect(fechaExifDeBytes(jpeg({ antes: [jfif, relleno], exif: [ORIGINAL()] }), HOY)).toBe(
    "2021-03-07",
  );
});

test("valores falsos dan null: fecha imposible, futura, muy vieja, tipo o tamaño raro", () => {
  for (const s of [
    "2021:13:07 08:15:00\0",
    "2021:02:30 08:15:00\0",
    "0000:00:00 00:00:00\0",
    "    :  :     :  :  \0",
    "2027:01:01 00:00:00\0",
    "1970:01:01 00:00:00\0",
  ])
    expect(fechaExifDeBytes(jpeg({ exif: [ORIGINAL(s)] }), HOY), s).toBeNull();
  expect(
    fechaExifDeBytes(
      jpeg({ exif: [{ tag: 0x9003, tipo: 3, cant: 20, valor: "2021:03:07 08:15:00\0" }] }),
      HOY,
    ),
  ).toBeNull();
  expect(
    fechaExifDeBytes(
      jpeg({ exif: [{ tag: 0x9003, tipo: 2, cant: 5000, valor: "2021:03:07 08:15:00\0" }] }),
      HOY,
    ),
  ).toBeNull();
  expect(
    fechaExifDeBytes(
      jpeg({ exif: [{ tag: 0x9003, tipo: 2, cant: 20, valor: [0xff, 0xff, 0, 0] }] }),
      HOY,
    ),
  ).toBeNull(); // posición fuera del bloque
  expect(fechaDeTexto("2024:02:29 10:00:00", HOY)).toBe("2024-02-29"); // bisiesto sí
  expect(fechaDeTexto("2023:02:29 10:00:00", HOY)).toBeNull();
  expect(fechaDeTexto("2026:12:16 23:59:59", HOY)).toBe(HOY);
});

test("cabeceras falsas dan null: no es JPEG, orden de bytes raro, 42 que falta, directorios gigantes", () => {
  expect(fechaExifDeBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), HOY)).toBeNull();
  const b = jpeg({ exif: [ORIGINAL()] });
  const app = 2 + 4 + 6; // inicio del bloque TIFF
  const roto = (f: (x: Uint8Array) => void) => {
    const c = b.slice();
    f(c);
    return fechaExifDeBytes(c, HOY);
  };
  expect(
    roto((x) => {
      x[app] = 0x41;
      x[app + 1] = 0x41;
    }),
  ).toBeNull();
  expect(
    roto((x) => {
      x[app + 2] = 43;
    }),
  ).toBeNull();
  expect(
    roto((x) => {
      x[app + 8] = 0xff;
      x[app + 9] = 0xff;
    }),
  ).toBeNull(); // 65535 entradas en IFD0
  expect(
    roto((x) => {
      x[app + 4] = 0xff;
      x[app + 5] = 0xff;
      x[app + 6] = 0xff;
      x[app + 7] = 0x7f;
    }),
  ).toBeNull(); // IFD0 lejísimos
  expect(
    roto((x) => {
      x[4] = 0;
      x[5] = 1;
    }),
  ).toBeNull(); // segmento APP1 con largo menor a 2
  expect(
    roto((x) => {
      x[4] = 0xff;
      x[5] = 0xff;
    }),
  ).toBe("2021-03-07"); // largo mayor al archivo: se acota al final
});

test("JPEG truncado en cualquier punto: nunca lanza, y solo da fecha si llegó completa", () => {
  const b = jpeg({ exif: [ORIGINAL()] });
  let conFecha = 0;
  for (let n = 0; n <= b.length; n++) {
    const r = fechaExifDeBytes(b.subarray(0, n), HOY);
    expect(r === null || r === "2021-03-07").toBe(true);
    if (r) conFecha++;
  }
  expect(conFecha).toBeGreaterThan(0);
  expect(fechaExifDeBytes(b.subarray(0, b.length - 30), HOY)).toBeNull();
});

test("basura al azar (con semilla) y mutaciones del EXIF nunca lanzan", () => {
  let s = 12345;
  const azar = () => (s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32;
  const b = jpeg({ ifd0: [txt(0x0132, "2024:01:01 00:00:00\0")], exif: [ORIGINAL()] });
  for (let k = 0; k < 3000; k++) {
    const c = b.slice();
    for (let j = 0; j < 1 + azar() * 6; j++)
      c[Math.floor(azar() * c.length)] = Math.floor(azar() * 256);
    const r = fechaExifDeBytes(c, HOY);
    expect(r === null || /^\d{4}-\d{2}-\d{2}$/.test(r)).toBe(true);
    const basura = Uint8Array.from({ length: Math.floor(azar() * 200) }, () =>
      Math.floor(azar() * 256),
    );
    basura[0] = 0xff;
    basura[1] = 0xd8;
    fechaExifDeBytes(basura, HOY);
  }
});

test("fechaExif solo lee el principio del archivo", async () => {
  const b = jpeg({ exif: [ORIGINAL()] });
  const grande = new Blob([b, new Uint8Array(5 * 1024 * 1024)]);
  const slice = vi.spyOn(Blob.prototype, "slice");
  expect(await fechaExif(grande, HOY)).toBe("2021-03-07");
  expect(slice).toHaveBeenCalledWith(0, BYTES_EXIF);
  expect(await fechaExif(new Blob(["no es jpeg"]), HOY)).toBeNull();
});

afterEach(() => vi.restoreAllMocks());

test("fecha de cada foto: cámara hoy; galería EXIF; sin EXIF, lastModified", async () => {
  const conExif = new File([jpeg({ exif: [ORIGINAL()] })], "a.jpg", {
    lastModified: Date.UTC(2025, 5, 1, 12),
  });
  const sinExif = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], "b.jpg", {
    lastModified: new Date(2025, 5, 1, 12).getTime(),
  });
  expect(await fechaDe(true)(conExif)).toBe(today());
  expect(await fechaDe(false)(conExif)).toBe("2021-03-07");
  expect(await fechaDe(false)(sinExif)).toBe("2025-06-01");
});
