// Transición: quien tiene una versión sin aviso recibe la nueva sola (una última vez); donde ya
// corrió una versión con aviso, la nueva espera al botón Actualizar.
import { expect, test, vi } from "vitest";
import CODIGO from "../public/sw-transicion.js?raw";
import CONFIG from "../vite.config.ts?raw";
import { marcarAvisoVersion, CACHE_AJUSTES } from "../src/pwa";

/** Caché falsa en memoria, compartida entre la página y el service worker. */
function cachesFalsas() {
  const datos = new Map<string, Map<string, Response>>();
  return {
    open: async (n: string) => {
      if (!datos.has(n)) datos.set(n, new Map());
      const m = datos.get(n)!;
      return {
        put: async (k: string, r: Response) => {
          m.set(k, r);
        },
        match: async (k: string) => m.get(k),
      } as unknown as Cache;
    },
  } as unknown as CacheStorage;
}
/** Corre sw-transicion.js con un `self` falso y dispara install. Devuelve si llamó skipWaiting. */
async function instalar(caches: CacheStorage, scope = "https://ganado.example/") {
  let alInstalar: ((e: { waitUntil(p: Promise<unknown>): void }) => void) | undefined;
  const self = {
    registration: { scope },
    skipWaiting: vi.fn(async () => {}),
    addEventListener: (t: string, f: typeof alInstalar) => {
      if (t === "install") alInstalar = f;
    },
  };
  // Corre public/sw-transicion.js tal cual, como lo hace importScripts en el service worker.
  // oxlint-disable-next-line typescript/no-implied-eval -- el código es un archivo del repositorio
  new Function("self", "caches", CODIGO)(self, caches);
  let espera: Promise<unknown> = Promise.resolve();
  alInstalar!({
    waitUntil: (p) => {
      espera = p;
    },
  });
  await espera;
  return self.skipWaiting.mock.calls.length > 0;
}

test("sin la marca (versión vieja sin aviso, o primera instalación) entra sola", async () => {
  expect(await instalar(cachesFalsas())).toBe(true);
});

test("con la marca de la página, la versión nueva espera al botón", async () => {
  const c = cachesFalsas();
  await marcarAvisoVersion("https://ganado.example/", c);
  expect(await instalar(c)).toBe(false);
  expect(CACHE_AJUSTES).toBe("mi-ganado-ajustes");
});

test("la marca va por carpeta de la app; si la caché falla, no rompe la instalación", async () => {
  const c = cachesFalsas();
  await marcarAvisoVersion("https://x.example/otra/", c);
  expect(await instalar(c, "https://x.example/")).toBe(true);
  expect(
    await instalar({
      open: async () => {
        throw new Error("sin caché");
      },
    } as unknown as CacheStorage),
  ).toBe(false);
});

test("sw.js carga la transición", () => {
  expect(CONFIG).toContain('importScripts: ["sw-transicion.js"]');
});
