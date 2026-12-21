// En la finca no hay señal: la app, ya abierta una vez con internet, vuelve a abrir sin conexión
// (el service worker la sirve desde su caché) y los datos siguen ahí.
import { expect, test } from "@playwright/test";
import { abrirApp, abrirFicha, agregarAnimal, FOTO_1, pestana, registrar, titulo } from "./ayudas";

test.use({ serviceWorkers: "allow" });

test("abierta una vez con internet, abre y guarda sin señal", async ({
  page,
  context,
  browserName,
}) => {
  // En WebKit, Playwright no intercepta lo que pide el service worker: el index.html de su caché trae
  // upgrade-insecure-requests y no carga por http://localhost (ver sinUpgradeEnWebKit en ayudas.ts).
  test.skip(
    browserName === "webkit",
    "WebKit: la caché del service worker no pasa por la ruta de prueba",
  );
  const errores = await abrirApp(page);

  await test.step("con internet: Respaldo dice que ya está lista para usar sin internet", async () => {
    await pestana(page, "Respaldo");
    await expect(
      page.getByText("✓ Lista para usar sin internet."),
      "Respaldo: el service worker no quedó listo",
    ).toBeVisible({ timeout: 30_000 });
    await agregarAnimal(page, { arete: "601", nombre: "Brisa" }, [FOTO_1]);
  });

  await test.step("sin señal: vuelve a abrir desde cero con los datos", async () => {
    await context.setOffline(true);
    await page.reload();
    await expect(titulo(page), "Sin señal la app no abrió").toHaveText("Arete 601");
    await page.goto("./#pendientes");
    await expect(titulo(page)).toHaveText("Pendientes");
  });

  await test.step("sin señal: registrar y agregar animales sigue funcionando", async () => {
    await abrirFicha(page, "601", "Arete 601");
    await registrar(page, { tipo: "Desparasitación", detalle: "Ivermectina" });
    await expect(page.locator("#app").getByText("1 registro", { exact: true })).toBeVisible();
    await agregarAnimal(page, { arete: "602" });
    await page.reload();
    await expect(titulo(page)).toHaveText("Arete 602");
  });

  await context.setOffline(false);
  expect(errores, "Errores de JavaScript en la página").toEqual([]);
});

test("los avisos de terceros se sirven como texto aunque el service worker mande, y no entran al precache", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName === "webkit",
    "WebKit: la caché del service worker no pasa por la ruta de prueba",
  );
  await abrirApp(page);
  await pestana(page, "Respaldo");
  await expect(page.getByText("✓ Lista para usar sin internet.")).toBeVisible({ timeout: 30_000 });
  // Con el service worker al mando: abrir el archivo da el texto, no la app (navigateFallbackDenylist).
  const r = await page.goto("./AVISOS-TERCEROS.txt");
  expect(r!.headers()["content-type"]).toMatch(/^text\/plain/);
  await expect(page.locator("body")).toContainText("Copyright 2018 Google LLC");
  await expect(page.locator("body")).toContainText("VoidZero Inc. and Vite contributors");
  // No está en el precache: la app sin internet sigue igual que antes.
  const enCache = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const k of await caches.keys())
      for (const q of await (await caches.open(k)).keys()) urls.push(q.url);
    return urls;
  });
  expect(enCache.some((u) => u.includes("index.html"))).toBe(true);
  expect(enCache.some((u) => u.includes("AVISOS-TERCEROS"))).toBe(false);
  // Otra dirección cualquiera sigue abriendo la app (el respaldo de navegación no cambió).
  await page.goto("./cualquier-cosa");
  await expect(page.getByRole("heading", { level: 1, name: "Mi Ganado" })).toBeVisible();
});
