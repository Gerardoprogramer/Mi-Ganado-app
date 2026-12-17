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
