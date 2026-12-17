// El manifiesto (manifest.ts) tiene lo que Chrome y Safari piden para instalar la app, y cada
// ícono existe con el tamaño que declara. El maskable deja el dibujo dentro del círculo seguro.
import { expect, test } from "vitest";
import { ICONOS, MANIFIESTO } from "../manifest";
import INDEX from "../index.html?raw";
import I192 from "../public/icon-192.png?inline";
import I512 from "../public/icon-512.png?inline";
import IMASK from "../public/icon-maskable-512.png?inline";
import IAPPLE from "../public/apple-touch-icon.png?inline";

const ARCHIVOS: Record<string, string> = {
  "icon-192.png": I192,
  "icon-512.png": I512,
  "icon-maskable-512.png": IMASK,
};

interface Png {
  ancho: number;
  alto: number;
  px: (x: number, y: number) => [number, number, number, number];
}

/** Decodificador PNG mínimo para las pruebas: 8 bits, RGB o RGBA, sin entrelazado. */
async function leerPng(dataUrl: string): Promise<Png> {
  const b = Uint8Array.from(atob(dataUrl.split(",")[1]), (c) => c.charCodeAt(0));
  const v = new DataView(b.buffer);
  expect([...b.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  let i = 8,
    ancho = 0,
    alto = 0,
    canales = 0;
  const idat: Uint8Array[] = [];
  while (i < b.length) {
    const largo = v.getUint32(i),
      tipo = String.fromCharCode(...b.subarray(i + 4, i + 8)),
      d = b.subarray(i + 8, i + 8 + largo);
    if (tipo === "IHDR") {
      ancho = v.getUint32(i + 8);
      alto = v.getUint32(i + 12);
      expect(d[8]).toBe(8);
      expect(d[12]).toBe(0);
      canales = d[9] === 6 ? 4 : d[9] === 2 ? 3 : 0;
      expect(canales).toBeGreaterThan(0);
    }
    if (tipo === "IDAT") idat.push(d);
    i += 12 + largo;
  }
  const z = new Uint8Array(
    await new Response(
      new Blob(idat as BlobPart[]).stream().pipeThrough(new DecompressionStream("deflate")),
    ).arrayBuffer(),
  );
  const fila = ancho * canales,
    out = new Uint8Array(fila * alto);
  for (let y = 0; y < alto; y++) {
    const f = z[y * (fila + 1)],
      src = z.subarray(y * (fila + 1) + 1, (y + 1) * (fila + 1));
    for (let x = 0; x < fila; x++) {
      const a = x >= canales ? out[y * fila + x - canales] : 0,
        up = y ? out[(y - 1) * fila + x] : 0,
        c = y && x >= canales ? out[(y - 1) * fila + x - canales] : 0;
      const p = a + up - c,
        pa = Math.abs(p - a),
        pb = Math.abs(p - up),
        pc = Math.abs(p - c);
      const pred = [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][f];
      out[y * fila + x] = (src[x] + pred) & 255;
    }
  }
  return {
    ancho,
    alto,
    px: (x, y) => {
      const o = y * fila + x * canales;
      return [out[o], out[o + 1], out[o + 2], canales === 4 ? out[o + 3] : 255];
    },
  };
}

/** Distancia más lejana al centro de un píxel que no es el fondo (esquina superior izquierda). */
function alcanceDibujo(p: Png) {
  const f = p.px(0, 0),
    c = p.ancho / 2;
  let max = 0;
  for (let y = 0; y < p.alto; y++)
    for (let x = 0; x < p.ancho; x++) {
      const q = p.px(x, y);
      if (Math.abs(q[0] - f[0]) + Math.abs(q[1] - f[1]) + Math.abs(q[2] - f[2]) > 24)
        max = Math.max(max, Math.hypot(x + 0.5 - c, y + 0.5 - c));
    }
  return max / p.ancho;
}

test("campos que piden Chrome y Safari, con id fijo y nombre en español", () => {
  expect(MANIFIESTO).toMatchObject({
    id: "/",
    name: "Mi Ganado",
    short_name: "Mi Ganado",
    lang: "es",
    start_url: "./",
    scope: "./",
    display: "standalone",
  });
  expect(MANIFIESTO.description.length).toBeGreaterThan(10);
  expect(MANIFIESTO.icons.some((i) => i.sizes === "192x192" && i.purpose === "any")).toBe(true);
  expect(MANIFIESTO.icons.some((i) => i.sizes === "512x512" && i.purpose === "any")).toBe(true);
});

test("el maskable es una entrada aparte, no «any maskable»", () => {
  const m = ICONOS.filter((i) => i.purpose.includes("maskable"));
  expect(m).toEqual([
    { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ]);
  for (const i of ICONOS) expect(["any", "maskable"]).toContain(i.purpose);
});

test("cada ícono existe y mide lo que dice el manifiesto", async () => {
  for (const i of ICONOS) {
    const p = await leerPng(ARCHIVOS[i.src]);
    expect(p.ancho + "x" + p.alto, i.src).toBe(i.sizes);
  }
  const a = await leerPng(IAPPLE);
  expect([a.ancho, a.alto]).toEqual([180, 180]);
  expect(a.px(0, 0)[3]).toBe(255); // iOS pinta de negro lo transparente
});

test("el maskable deja el dibujo dentro del círculo seguro (radio 40 %) y el fondo es opaco", async () => {
  const m = await leerPng(IMASK);
  expect(alcanceDibujo(m)).toBeLessThan(0.4);
  expect(m.px(0, 0)[3]).toBe(255);
  // Control: el ícono normal no serviría como maskable (las orejas se salen del círculo).
  expect(alcanceDibujo(await leerPng(I512))).toBeGreaterThan(0.4);
});

test("index.html tiene descripción y los enlaces de íconos de iOS", () => {
  expect(INDEX).toMatch(/<meta name="description" content="[^"]{50,160}">/);
  expect(INDEX).toContain('<link rel="apple-touch-icon" href="apple-touch-icon.png">');
});
