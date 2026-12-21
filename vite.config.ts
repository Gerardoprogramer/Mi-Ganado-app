import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";
import { cspMeta } from "./csp";
import { MANIFIESTO } from "./manifest";

/** Lógica de datos: base, respaldo, modelo, utilidades, fotos y la copia en memoria. Lleva tope de cobertura. */
const LOGICA_DATOS = "src/{db,backup,model,lib,photos}/**/*.ts";
const TOPE = { statements: 90, branches: 90, functions: 90, lines: 90 };

/** Navegadores más viejos que la app soporta (ver tests/compilacion.test.ts). */
export const NAVEGADORES = ["safari16", "ios16", "chrome109", "edge109", "firefox115"];

export default defineConfig({
  // Rutas relativas: la app funciona en la raíz o en una subcarpeta.
  base: "./",
  plugins: [
    {
      // CSP también como <meta> en index.html (solo al compilar: el servidor de desarrollo
      // usa estilos en línea y WebSocket). Así llega a quien ya tiene la app instalada:
      // el service worker sirve index.html desde su caché, con las cabeceras del día en que
      // se instaló, y solo lo renueva cuando cambia el contenido del archivo.
      name: "mi-ganado-csp",
      apply: "build",
      transformIndexHtml: () => [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: cspMeta },
          injectTo: "head-prepend",
        },
      ],
    },
    VitePWA({
      // Mismos nombres que tenía la versión escrita a mano.
      filename: "sw.js",
      manifestFilename: "manifest.json",
      // El registro lo hace src/pwa.ts, sin recargar la página.
      injectRegister: false,
      // La versión nueva se descarga y espera; src/pwa.ts avisa con el botón Actualizar, que le manda
      // SKIP_WAITING. Sin skipWaiting aquí: nunca se activa (ni recarga) sin que el usuario lo pida.
      registerType: "prompt",
      // Los íconos ya entran por globPatterns; así no se repiten en el precache.
      includeManifestIcons: false,
      manifest: MANIFIESTO,
      workbox: {
        // Todo lo que la app necesita para abrir sin internet.
        globPatterns: ["**/*.{js,css,html,png}"],
        navigateFallback: "index.html",
        // AVISOS-TERCEROS.txt no entra al precache (no es js, css, html ni png) y al abrirlo se pide al
        // servidor: sin esto, el service worker respondería con la app en vez del archivo.
        navigateFallbackDenylist: [/^\/AVISOS-TERCEROS\.txt$/],
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: true,
        // Transición desde las versiones que se actualizaban solas (public/sw-transicion.js).
        importScripts: ["sw-transicion.js"],
      },
    }),
  ],
  build: {
    // Fijo para que una versión nueva de Vite no lo suba sin avisar: la app debe correr en
    // Safari 16 (iPhone) y en el Chrome de Android de los últimos años.
    target: NAVEGADORES,
  },
  // Solo para las pruebas: el respaldo ZIP congelado (tests/fixtures/respaldo-v2.zip) se importa con ?inline.
  assetsInclude: ["**/*.zip"],
  test: {
    // Solo las pruebas de Vitest; las de extremo a extremo (e2e/*.spec.ts) las corre Playwright.
    include: ["tests/**/*.test.ts"],
    environment: "node",
    setupFiles: ["tests/setup.ts"],
    // Hora de Costa Rica en todas las pruebas, también en el CI (que corre en UTC).
    globalSetup: ["tests/zona-horaria.ts"],
    // Sin esto Vitest entrega vacío el CSS, también con ?raw (tests/estilos.test.ts lo lee).
    css: true,
    // npm run test:coverage. El tope es solo para la lógica de datos (en conjunto y en los archivos
    // que antes estaban flojos); las pantallas se prueban también con Playwright, que no cuenta aquí.
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text", "html"],
      reportsDirectory: "coverage",
      thresholds: {
        [LOGICA_DATOS]: TOPE,
        "src/state.ts": { statements: 90, branches: 90, lines: 90 },
        "src/backup/restore.ts": TOPE,
        "src/backup/export.ts": TOPE,
        "src/photos/intake.ts": TOPE,
        "src/db/idb.ts": TOPE,
      },
    },
  },
});
