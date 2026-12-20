// Venta por lote de punta a punta y con el dedo: tres animales (uno comprado con su precio, uno con un
// peso registrado), Vender desde Cuentas, elegir con búsqueda, precio general sin pisar el escrito a
// mano, el peso sugerido, «siguiente» del teclado, revisar, guardar, la ganancia o «Sin precio de
// compra», la venta en Cuentas, que siga ahí al volver a abrir, y borrarla (vuelven a la finca).
// «Hoy» es el 10 de marzo de 2026 (ayudas.ts).
import { expect, test } from "@playwright/test";
import {
  abrirApp,
  abrirFicha,
  agregarAnimal,
  hoja,
  mensaje,
  pestana,
  registrar,
  titulo,
  tocarEnHoja,
} from "./ayudas";

test("venta de 3 animales: elegir, pesos y precios, revisar, guardar, ver en Cuentas y borrar", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  const app = page.locator("#app");
  const linea = (arete: string) =>
    app.locator("fieldset.linea").filter({ hasText: "Arete " + arete });

  await test.step("tres animales: el 101 comprado a ₡350 000, el 102 con un peso registrado", async () => {
    await agregarAnimal(page, {
      arete: "101",
      origen: "Comprado",
      precioCompra: "350.000",
      fechaCompra: "2025-06-01",
    });
    await expect(app.locator(".compra-venta")).toContainText("₡350\u00a0000");
    await agregarAnimal(page, { arete: "102", origen: "Nacido en finca" });
    await registrar(page, { tipo: "Peso", peso: "412.5" });
    await agregarAnimal(page, { arete: "103" });
  });

  await test.step("Cuentas → Vender animales: paso 1, elegir con búsqueda", async () => {
    await pestana(page, "Cuentas");
    await app.getByRole("link", { name: "Vender animales" }).click();
    await expect(titulo(page)).toHaveText("Vender animales");
    await expect(app.locator(".top .sub")).toHaveText("Paso 1 de 3: Elegir animales");
    await app.getByRole("button", { name: "Siguiente: pesos y precios" }).click();
    await expect(app.locator("#v-error")).toHaveText("Elige al menos un animal.");
    await app.getByLabel("Buscar por arete o nombre").fill("10");
    for (const a of ["101", "102", "103"]) await app.getByLabel("Arete " + a).check();
    await expect(app.locator("#v-cuenta")).toHaveText("3 animales elegidos");
    await app.getByRole("button", { name: "Siguiente: pesos y precios" }).click();
    await expect(app.locator(".top .sub")).toHaveText("Paso 2 de 3: Pesos y precios");
  });

  await test.step("paso 2: el precio escrito a mano no se pisa; peso sugerido; siguiente del teclado", async () => {
    await linea("103").getByLabel("Precio por kilo (₡)").fill("1300");
    await app.getByLabel("Precio por kilo para todos (₡)").fill("1215");
    await app.getByRole("button", { name: "Aplicar a todos" }).click();
    await expect(linea("101").getByLabel("Precio por kilo (₡)")).toHaveValue("1215");
    await expect(linea("102").getByLabel("Precio por kilo (₡)")).toHaveValue("1215");
    await expect(linea("103").getByLabel("Precio por kilo (₡)")).toHaveValue("1300");
    // El 102 tiene un peso registrado: se ofrece, no se pone solo.
    await expect(linea("102").getByLabel("Peso (kg)")).toHaveValue("");
    await linea("102").getByRole("button", { name: "Usar 412,5 kilos" }).click();
    await expect(linea("102").getByLabel("Peso (kg)")).toHaveValue("412,5");
    // Peso con coma y «siguiente» del teclado: del peso al precio del mismo animal.
    await linea("101").getByLabel("Peso (kg)").fill("452,5");
    await linea("101").getByLabel("Peso (kg)").press("Enter");
    await expect(linea("101").getByLabel("Precio por kilo (₡)")).toBeFocused();
    await linea("103").getByLabel("Peso (kg)").fill("380");
    // 452,5 × 1215 = 549 787,5 → ₡549 788
    await expect(linea("101").locator(".linea-total")).toContainText("549788 colones");
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await expect(app.locator(".top .sub")).toHaveText("Paso 3 de 3: Revisar y guardar");
  });

  await test.step("paso 3: total del lote, comprador, fecha de hoy y guardar", async () => {
    // 549 788 + 412,5 × 1215 (501 187,5 → 501 188) + 380 × 1300 (494 000) = 1 544 976
    await expect(app.locator(".lista-revisar .total")).toContainText("₡1\u00a0544\u00a0976");
    await expect(app.getByLabel("Fecha de la venta")).toHaveValue("2026-03-10");
    await app.getByLabel("Comprador (opcional)").fill("Subasta Upala");
    await app.getByRole("button", { name: "Guardar venta" }).click();
    await expect(mensaje(page)).toHaveText("Venta guardada");
    await expect(titulo(page)).toHaveText(/^Venta del 10 mar 2026$/);
    const filas = app.locator(".lista-revisar .row");
    await expect(filas.filter({ hasText: "Arete 101" })).toContainText("Ganancia ₡199\u00a0788");
    await expect(filas.filter({ hasText: "Arete 102" })).toContainText("Sin precio de compra");
    await expect(filas.filter({ hasText: "Arete 103" })).toContainText("Sin precio de compra");
  });

  await test.step("Cuentas: la venta con su total (y la compra); la ficha dice vendido, sin «Vender»", async () => {
    await pestana(page, "Cuentas");
    const venta = app.locator(".lista-movs .row").filter({ hasText: "Venta de animales" });
    await expect(venta).toContainText("3 animales · Subasta Upala");
    await expect(venta).toContainText("₡1\u00a0544\u00a0976");
    await expect(app.getByRole("region", { name: "Resumen", exact: true })).toContainText(
      "Ingresos₡1\u00a0544\u00a0976",
    );
    // Vendido: en la lista sale con el filtro «Vendidos».
    await page.goto("./#");
    await page.getByRole("button", { name: "Vendidos" }).click();
    await page.getByLabel("Buscar animal").fill("101");
    await page.locator("#lista").getByRole("link").filter({ hasText: "Arete 101" }).first().click();
    await expect(titulo(page)).toHaveText("Arete 101");
    await expect(app.locator(".pill.st")).toHaveText("Vendido");
    await expect(app.getByRole("link", { name: "Vender este animal" })).toHaveCount(0);
    await expect(app.locator(".compra-venta")).toContainText("Ganancia ₡199\u00a0788");
  });

  await test.step("al volver a abrir la app, la venta sigue ahí", async () => {
    await page.reload();
    await pestana(page, "Cuentas");
    await app.locator(".lista-movs .row").filter({ hasText: "Venta de animales" }).click();
    await expect(titulo(page)).toHaveText(/^Venta del/);
  });

  await test.step("borrar la venta (con confirmación): vuelven a la finca y se va el ingreso", async () => {
    await app.getByRole("button", { name: "Borrar venta" }).click();
    await expect(hoja(page)).toContainText(
      "Los 3 animales vuelven a la finca y se borra su ingreso de ₡1\u00a0544\u00a0976.",
    );
    await tocarEnHoja(page, "Borrar venta");
    await expect(mensaje(page)).toHaveText("Venta borrada: los animales volvieron a la finca");
    await expect(titulo(page)).toHaveText("Cuentas");
    await expect(
      app.locator(".lista-movs .row").filter({ hasText: "Venta de animales" }),
    ).toHaveCount(0);
    await abrirFicha(page, "102", "Arete 102");
    await expect(app.locator(".pill.st")).toHaveCount(0);
    await expect(app.getByRole("link", { name: "Vender este animal" })).toBeVisible();
  });

  expect(errores, "Errores en la página").toEqual([]);
});
