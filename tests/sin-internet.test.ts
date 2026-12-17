// Respaldo dice si la app ya abre sin internet, y los pasos de instalación piden abrirla una vez con
// señal: en iPhone la app instalada guarda aparte sus archivos, así que la primera apertura los baja.
import { expect, test } from "vitest";
import { listaSinInternet } from "../src/pwa";
import { instalarHTML, sinInternetHTML } from "../src/views/ajustes";

const nav = (reg: unknown, controller: unknown, falla = false) => ({
  serviceWorker: {
    controller,
    getRegistration: async () => {
      if (falla) throw new Error("x");
      return reg;
    },
  } as unknown as Pick<ServiceWorkerContainer, "controller" | "getRegistration">,
});

test("lista solo si hay un service worker activo que controla la página", async () => {
  expect(await listaSinInternet(nav({ active: {} }, {}))).toBe(true);
  expect(await listaSinInternet(nav({ active: null, installing: {} }, null))).toBe(false); // bajando la app
  expect(await listaSinInternet(nav(undefined, null))).toBe(false);
  expect(await listaSinInternet(nav({ active: {} }, null))).toBe(false); // activo pero aún no tomó la página
  expect(await listaSinInternet(nav(null, null, true))).toBe(false);
  expect(await listaSinInternet({})).toBeNull(); // navegador sin service worker
});

test("textos de Respaldo", () => {
  expect(sinInternetHTML(true)).toBe('<p class="ok">✓ Lista para usar sin internet.</p>');
  expect(sinInternetHTML(false)).toContain("Todavía no está lista para usar sin internet.");
  expect(sinInternetHTML(null)).toBe("");
});

test("los pasos de instalación piden abrirla una vez con internet", () => {
  const h = instalarHTML();
  expect(h).toContain(
    "Abre la app instalada <b>una vez con internet</b>: así queda lista para usarla sin señal en la finca.",
  );
  expect(h.indexOf("una vez con internet")).toBeGreaterThan(
    h.indexOf("Agregar a pantalla de inicio"),
  );
});
