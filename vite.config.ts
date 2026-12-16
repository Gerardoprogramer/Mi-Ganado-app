import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";
import { cspMeta } from "./csp";
import { MANIFIESTO } from "./manifest";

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
      transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: cspMeta }, injectTo: "head-prepend" }],
    },
    VitePWA({
      // Mismos nombres que tenía la versión escrita a mano.
      filename: "sw.js",
      manifestFilename: "manifest.json",
      // El registro lo hace src/pwa.ts, sin recargar la página.
      injectRegister: false,
      // generateSW con skipWaiting + clientsClaim: la versión nueva entra al abrir la app otra vez.
      registerType: "autoUpdate",
      // Los íconos ya entran por globPatterns; así no se repiten en el precache.
      includeManifestIcons: false,
      manifest: MANIFIESTO,
      workbox: {
        // Todo lo que la app necesita para abrir sin internet.
        globPatterns: ["**/*.{js,css,html,png}"],
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  // Solo para las pruebas: el respaldo ZIP congelado (tests/fixtures/respaldo-v2.zip) se importa con ?inline.
  assetsInclude: ["**/*.zip"],
  test: {
    environment: "node",
    setupFiles: ["tests/setup.ts"],
  },
});
