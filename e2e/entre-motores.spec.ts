// Respaldo entre motores: un iPhone (WebKit, el motor de Safari) y un Android (Chromium) se pasan el
// respaldo en los dos sentidos. Cada uno crea el suyo con los mismos datos y fotos, el otro lo
// restaura, y se compara la estructura de los dos ZIP campo por campo: nombres, orden, banderas,
// fechas, tamaños, CRC y campos extra. El escritor es el mismo código, pero cada motor tiene su Blob,
// su IndexedDB y su codificador JPEG.
//
// Corre con E2E_ENTRE_MOTORES=1 (job «entre-motores» del CI): instala WebKit aparte. Cada celular
// usa un perfil persistente: en los contextos efímeros de Playwright, WebKit no guarda Blob en
// IndexedDB (en Windows y en Linux). E2E_MOTORES="chromium,chromium" cambia los motores.
import { readFile } from "node:fs/promises";
import {
  chromium,
  devices,
  expect,
  test,
  webkit,
  type BrowserContext,
  type BrowserType,
  type Page,
  type TestInfo,
} from "@playwright/test";
import {
  abrirApp,
  abrirFicha,
  agregarAnimal,
  anotar,
  descargarRespaldo,
  elegirRespaldo,
  FOTO_1,
  FOTO_2,
  hoja,
  irALista,
  mensaje,
  pestana,
  recordar,
  registrar,
  tocarEnHoja,
} from "./ayudas";

declare const process: { env: Record<string, string | undefined> };
const MOTORES: Record<string, BrowserType> = { webkit, chromium };
const [MA, MB] = (process.env.E2E_MOTORES ?? "webkit,chromium").split(",");
/** Nombre de cada celular en los mensajes (con E2E_MOTORES="chromium,chromium" son dos Chromium). */
const A = MA + " (celular 1)",
  B = MB + " (celular 2)";
const MOTOR: Record<string, string> = { [A]: MA, [B]: MB };

test.skip(
  process.env.E2E_ENTRE_MOTORES !== "1",
  "Solo con E2E_ENTRE_MOTORES=1 (necesita WebKit que guarde Blob: Linux o macOS)",
);
// Abre sus propios navegadores: corre una sola vez, no una por proyecto.
test.beforeEach(({ browserName: _ }, info) => {
  test.skip(info.project.name !== "android", "Una sola vez (abre sus propios navegadores)");
});
test.setTimeout(240_000);

const { defaultBrowserType: _i, ...IPHONE } = devices["iPhone 13"];
const { defaultBrowserType: _a, ...ANDROID } = devices["Pixel 7"];

/** Lo que dijo cada página en la consola: si algo falla, va al informe (estas páginas no traen traza). */
const consola: string[] = [];
const celulares: { nombre: string; ctx: BrowserContext; page: Page }[] = [];
/**
 * Un celular nuevo, vacío: WebKit con pantalla de iPhone o Chromium con la de Pixel 7. Con perfil
 * persistente, como Safari y Chrome de verdad: en un contexto efímero de Playwright (como la
 * navegación privada) WebKit no guarda Blob en IndexedDB.
 */
async function celular(motor: string, baseURL: string, info: TestInfo) {
  const nombre = motor + " #" + (celulares.length + 1);
  const ctx = await MOTORES[motor].launchPersistentContext(
    info.outputPath("perfil-" + (celulares.length + 1)),
    {
      ...(motor === "webkit" ? IPHONE : ANDROID),
      baseURL,
      locale: "es-CR",
      timezoneId: "America/Costa_Rica",
      serviceWorkers: "block",
      acceptDownloads: true,
    },
  );
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.on("console", (m) => consola.push(nombre + " [" + m.type() + "] " + m.text()));
  celulares.push({ nombre, ctx, page });
  return page;
}

/** Los mismos datos en cada celular: dos animales, dos fotos, un registro, un recordatorio y un gasto. */
async function llenar(page: Page) {
  await agregarAnimal(page, { arete: "701", nombre: "Lucera", potrero: "El higuerón" }, [
    FOTO_1,
    FOTO_2,
  ]);
  await registrar(page, { tipo: "Peso", peso: "380" });
  await recordar(page, "Desparasitar");
  await agregarAnimal(page, { arete: "702", nombre: "Ñata" });
  await anotar(page, {
    tipo: "gasto",
    monto: "18.500",
    categoriaNueva: "Diésel ñ",
    detalle: "Tractor 🐄",
  });
}

/** Restaura `archivo` en un celular vacío y revisa que quedó todo, con las fotos que se pueden ver. */
async function restaurarYRevisar(page: Page, archivo: string, caso: string) {
  await elegirRespaldo(page, archivo);
  await expect(hoja(page), caso + ": no leyó el archivo").toContainText(
    "2 animales y 2 fotos. Respaldo del",
  );
  await tocarEnHoja(page, "Reemplazar todo lo que hay ahora");
  await expect(mensaje(page), caso).toHaveText("Respaldo restaurado");
  await irALista(page);
  await page.getByRole("button", { name: "Todos" }).click();
  await expect(page.locator("#lista .card .t"), caso).toHaveText(["Arete 701", "Arete 702"]);
  await abrirFicha(page, "701", "Arete 701");
  await expect(page.locator("#app").getByText("2 fotos", { exact: true }), caso).toBeVisible();
  await expect(page.locator("dl"), caso).toContainText("380 kg");
  await expect(page.locator("dl"), caso).toContainText("El higuerón");
  const ancho = await page
    .locator("#heroimg")
    .evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth));
  expect(ancho, caso + ": la miniatura restaurada no es una imagen").toBe(360);
  await pestana(page, "Cuentas");
  await expect(page.locator(".lista-movs .row"), caso + ": el gasto no llegó").toHaveText([
    /Diésel ñGasto · 10 mar 2026Tractor 🐄₡18\u00a0500/,
  ]);
}

// ---------- Estructura de un ZIP, leída aparte (sin el lector de la app) ----------
interface Entrada {
  nombre: string;
  hechoPor: number;
  necesita: number;
  banderas: number;
  metodo: number;
  hora: number;
  dia: number;
  crc: number;
  comprimido: number;
  tam: number;
  extra: number;
  comentario: number;
  disco: number;
  atribInt: number;
  atribExt: number;
  local: {
    necesita: number;
    banderas: number;
    metodo: number;
    hora: number;
    dia: number;
    crc: number;
    comprimido: number;
    tam: number;
    extra: number;
  };
  crcReal: number;
}
const TABLA = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (d: Uint8Array) => {
  let c = 0xffffffff;
  for (const x of d) c = TABLA[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function estructura(z: Uint8Array) {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const f = z.length - 22;
  expect(v.getUint32(f, true), "fin del ZIP").toBe(0x06054b50);
  const fin = {
    discos: [v.getUint16(f + 4, true), v.getUint16(f + 6, true)],
    n: v.getUint16(f + 8, true),
    nTotal: v.getUint16(f + 10, true),
    comentario: v.getUint16(f + 20, true),
  };
  let p = v.getUint32(f + 16, true);
  const entradas: Entrada[] = [];
  for (let i = 0; i < fin.n; i++) {
    expect(v.getUint32(p, true), "firma del índice").toBe(0x02014b50);
    const largo = v.getUint16(p + 28, true),
      off = v.getUint32(p + 42, true),
      lExtra = v.getUint16(off + 28, true),
      tam = v.getUint32(p + 24, true),
      ini = off + 30 + v.getUint16(off + 26, true) + lExtra;
    expect(v.getUint32(off, true), "firma local").toBe(0x04034b50);
    entradas.push({
      nombre: new TextDecoder().decode(z.subarray(p + 46, p + 46 + largo)),
      hechoPor: v.getUint16(p + 4, true),
      necesita: v.getUint16(p + 6, true),
      banderas: v.getUint16(p + 8, true),
      metodo: v.getUint16(p + 10, true),
      hora: v.getUint16(p + 12, true),
      dia: v.getUint16(p + 14, true),
      crc: v.getUint32(p + 16, true),
      comprimido: v.getUint32(p + 20, true),
      tam,
      extra: v.getUint16(p + 30, true),
      comentario: v.getUint16(p + 32, true),
      disco: v.getUint16(p + 34, true),
      atribInt: v.getUint16(p + 36, true),
      atribExt: v.getUint32(p + 38, true),
      local: {
        necesita: v.getUint16(off + 4, true),
        banderas: v.getUint16(off + 6, true),
        metodo: v.getUint16(off + 8, true),
        hora: v.getUint16(off + 10, true),
        dia: v.getUint16(off + 12, true),
        crc: v.getUint32(off + 14, true),
        comprimido: v.getUint32(off + 18, true),
        tam: v.getUint32(off + 22, true),
        extra: lExtra,
      },
      crcReal: crc32(z.subarray(ini, ini + tam)),
    });
    p += 46 + largo + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return { fin, entradas };
}
/** Lo que no depende de los datos: todo menos ids, CRC, tamaños y hora (ids y JPEG cambian). */
const forma = (e: Entrada) => ({
  nombre:
    e.nombre === "datos.json"
      ? e.nombre
      : e.nombre.replace(/^fotos\/[^/]+\.jpg$/, "fotos/<id>.jpg"),
  hechoPor: e.hechoPor,
  necesita: e.necesita,
  banderas: e.banderas,
  metodo: e.metodo,
  dia: e.dia,
  extra: e.extra,
  comentario: e.comentario,
  disco: e.disco,
  atribInt: e.atribInt,
  atribExt: e.atribExt,
  local: { ...e.local, crc: 0, comprimido: 0, tam: 0, hora: 0 },
});
/** Cada entrada es coherente consigo misma: índice = cabecera local = datos reales. */
function revisarCoherencia(z: ReturnType<typeof estructura>, motor: string) {
  expect(z.fin, motor + ": fin del ZIP").toEqual({
    discos: [0, 0],
    n: z.entradas.length,
    nTotal: z.entradas.length,
    comentario: 0,
  });
  for (const e of z.entradas) {
    const c = motor + " · " + e.nombre;
    expect(e.crcReal, c + ": CRC real").toBe(e.crc);
    expect(e.comprimido, c + ": sin compresión").toBe(e.tam);
    expect(
      { crc: e.local.crc, tam: e.local.tam, comprimido: e.local.comprimido, hora: e.local.hora },
      c + ": cabecera local = índice",
    ).toEqual({ crc: e.crc, tam: e.tam, comprimido: e.tam, hora: e.hora });
  }
}

test("un respaldo de WebKit se restaura en Chromium y al revés, con la misma estructura de ZIP", async ({
  browserName: _b,
}, info) => {
  const baseURL = info.project.use.baseURL!;
  const x = await celular(MA, baseURL, info),
    y = await celular(MB, baseURL, info);
  try {
    const archivos: Record<string, string> = {};
    const errores: Record<string, string[]> = {};
    for (const [motor, page] of [
      [A, x],
      [B, y],
    ] as const) {
      errores[motor] = await abrirApp(page);
      await llenar(page);
      const d = await descargarRespaldo(page);
      expect(d.suggestedFilename(), motor + ": nombre del archivo").toBe(
        "mi-ganado-respaldo-2026-03-10.ganado",
      );
      const nombre = MOTOR[motor] + (motor === A ? "-1" : "-2") + "-respaldo.ganado";
      archivos[motor] = info.outputPath(nombre);
      await d.saveAs(archivos[motor]);
      await info.attach(nombre, { path: archivos[motor] });
    }

    // Estructura: cada uno coherente, y los dos con la misma forma.
    const zx = estructura(await readFile(archivos[A])),
      zy = estructura(await readFile(archivos[B]));
    revisarCoherencia(zx, A);
    revisarCoherencia(zy, B);
    expect(zx.entradas.map((e) => e.nombre)[0], "datos.json va primero").toBe("datos.json");
    expect(zx.entradas.map(forma), A + " y " + B + ": misma forma de ZIP").toEqual(
      zy.entradas.map(forma),
    );
    expect(zx.entradas[0].banderas, "solo la bandera UTF-8").toBe(0x0800);
    // La hora del respaldo es la del reloj de la prueba (10 de marzo de 2026), en UTC.
    for (const z of [zx, zy])
      for (const e of z.entradas) expect(e.dia).toBe(((2026 - 1980) << 9) | (3 << 5) | 10);

    // Cada respaldo se restaura en el otro motor, en un celular vacío.
    for (const [origen, destino] of [
      [A, B],
      [B, A],
    ] as const) {
      const p = await celular(MOTOR[destino], baseURL, info);
      const err = await abrirApp(p);
      await restaurarYRevisar(p, archivos[origen], "respaldo de " + origen + " en " + destino);
      expect(err, "errores en " + destino).toEqual([]);
    }
    expect(errores[A], "errores en " + A).toEqual([]);
    expect(errores[B], "errores en " + B).toEqual([]);
  } catch (e) {
    for (const { nombre: n, page: p } of celulares) {
      const texto = await p
        .locator("body")
        .innerText()
        .catch(() => "(sin página)");
      await info.attach(n + ".txt", { body: texto, contentType: "text/plain" });
      console.log("----- " + n + " -----\n" + texto);
      const foto = await p.screenshot().catch(() => null);
      if (foto) await info.attach(n + ".png", { body: foto, contentType: "image/png" });
    }
    await info.attach("consola.txt", { body: consola.join("\n"), contentType: "text/plain" });
    console.log("----- consola -----\n" + consola.join("\n"));
    throw e;
  } finally {
    for (const c of celulares) await c.ctx.close();
  }
});
