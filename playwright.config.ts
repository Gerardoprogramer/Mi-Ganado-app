// Pruebas de extremo a extremo (npm run test:e2e): la app compilada (npm run build) servida con
// vite preview, con su CSP y su service worker, en un navegador de verdad con pantalla de celular.
// - iphone: WebKit (el motor de Safari) con pantalla, toque y user agent de iPhone 13.
//   En Windows, Chromium con esa misma pantalla: en los contextos efímeros de Playwright (como la
//   navegación privada) WebKit no guarda Blob en IndexedDB, así que no se pueden guardar fotos.
//   Pasa también en Linux; con perfil persistente sí los guarda (ver e2e/entre-motores.spec.ts).
//   IPHONE_WEBKIT=1 lo fuerza igual (para revisar si una versión nueva de Playwright ya lo corrigió).
//   E2E_SOLO_CHROMIUM=1 (el CI) usa Chromium también para el iPhone: un solo navegador que instalar.
// - android: Chromium con pantalla, toque y user agent de Pixel 7.
// WebKit de Playwright no es Safari de iOS: la cámara, «Guardar en Archivos» y la pantalla de
// inicio se siguen probando a mano (tests/checklist-manual.md).
import { defineConfig, devices } from "@playwright/test";

// El proyecto no trae los tipos de Node: solo lo que se usa aquí.
declare const process: { env: Record<string, string | undefined>; platform: string };
const CI = !!process.env.CI;
const PUERTO = 4173;
const IPHONE_WEBKIT =
  process.env.IPHONE_WEBKIT === "1" ||
  (process.platform !== "win32" && process.env.E2E_SOLO_CHROMIUM !== "1");
const { defaultBrowserType: _, ...pantallaIPhone } = devices["iPhone 13"];

export default defineConfig({
  testDir: "e2e",
  // Cada prueba arma su propio celular (contexto nuevo, base vacía): pueden correr a la vez.
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${PUERTO}/`,
    locale: "es-CR",
    timezoneId: "America/Costa_Rica",
    // El service worker solo donde se prueba (sin-internet.spec.ts): así cada prueba ve la versión recién compilada.
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "iphone",
      use: IPHONE_WEBKIT
        ? { ...devices["iPhone 13"] }
        : { ...pantallaIPhone, browserName: "chromium" },
    },
    { name: "android", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PUERTO} --strictPort`,
    url: `http://localhost:${PUERTO}/`,
    reuseExistingServer: !CI,
    timeout: 180_000,
  },
});
