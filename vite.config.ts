import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // Rutas relativas: la app funciona en la raíz o en una subcarpeta.
  base: "./",
  plugins: [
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
      manifest: {
        name: "Mi Ganado",
        short_name: "Mi Ganado",
        description: "Control del hato con fotos, aretes, notas y recordatorios.",
        lang: "es",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "portrait",
        background_color: "#f5f1e6",
        theme_color: "#2f6b3a",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        ],
      },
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
  test: {
    environment: "node",
    setupFiles: ["tests/setup.ts"],
  },
});
