// Cuentas de punta a punta y con el dedo: anotar un gasto y un ingreso, ver el resumen con la palabra
// (Pérdida, Ganancia), el monto sin céntimos, una categoría propia, editar y borrar, el rango de
// fechas, y que todo sigue ahí al volver a abrir la app. «Hoy» es el 10 de marzo de 2026 (ayudas.ts).
import { expect, test } from "@playwright/test";
import { abrirApp, anotar, hoja, mensaje, pestana, titulo, tocarEnHoja } from "./ayudas";

test("gasto → Cuentas: resumen, categorías, editar, borrar, rango y volver a abrir", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  const app = page.locator("#app");
  // La tarjeta de Cuentas, por su nombre: Reportes también usa la clase .resumen.
  const resumen = app.getByRole("region", { name: "Resumen", exact: true });
  const resultado = resumen.locator(".res");

  await test.step("la pestaña Cuentas, vacía, dice cómo anotar", async () => {
    await pestana(page, "Cuentas");
    await expect(titulo(page)).toHaveText("Cuentas");
    await expect(app.locator(".top .sub")).toHaveText("Marzo de 2026");
    await expect(
      app.getByRole("heading", { name: "Sin gastos ni ingresos en este período" }),
    ).toBeVisible();
    await expect(resultado).toHaveText("ResultadoSin ganancia ni pérdida");
  });

  await test.step("un monto con céntimos no se guarda: lo dice debajo del campo", async () => {
    await page.getByRole("button", { name: "+ Gasto" }).click();
    const h = hoja(page);
    await expect(h.getByLabel("Fecha")).toHaveValue("2026-03-10");
    await h.getByLabel("Monto en colones").fill("1500,50");
    await h.getByRole("radio", { name: "Medicina y veterinario" }).check();
    await h.getByRole("button", { name: "Guardar" }).click();
    await expect(h.locator("#m-error")).toHaveText("Sin céntimos: escribe solo colones enteros.");
    await expect(h.getByLabel("Monto en colones")).toBeFocused();
    await tocarEnHoja(page, "Cancelar");
  });

  await test.step("anotar un gasto de ₡15 000: Pérdida", async () => {
    await anotar(page, {
      tipo: "gasto",
      monto: "15.000",
      categoria: "Medicina y veterinario",
      detalle: "Vacuna aftosa",
    });
    await expect(mensaje(page)).toHaveText("Guardado");
    await expect(resumen).toContainText("Gastos₡15\u00a0000");
    await expect(resultado.locator("[aria-hidden]")).toHaveText("Pérdida ₡15\u00a0000");
    await expect(resultado.locator(".solo-lector")).toHaveText("Pérdida de 15000 colones");
    await expect(app.locator(".lista-movs .row")).toHaveText([
      /Medicina y veterinarioGasto · 10 mar 2026Vacuna aftosa₡15\u00a0000/,
    ]);
  });

  await test.step("un ingreso en una categoría nueva: Ganancia", async () => {
    await anotar(page, { tipo: "ingreso", monto: "₡50 000", categoriaNueva: "Venta de queso" });
    await expect(resumen).toContainText("Ingresos₡50\u00a0000");
    await expect(resultado.locator("[aria-hidden]")).toHaveText("Ganancia ₡35\u00a0000");
    await expect(app.locator(".lista-cats .tp")).toHaveText([
      "Medicina y veterinario",
      "Venta de queso",
    ]);
  });

  await test.step("la categoría usada sale primero la próxima vez; Venta de animales no sale a mano", async () => {
    await page.getByRole("button", { name: "+ Gasto" }).click();
    await expect(hoja(page).locator("label.chip").first()).toHaveText("Medicina y veterinario");
    await tocarEnHoja(page, "Cancelar");
    await page.getByRole("button", { name: "+ Ingreso" }).click();
    await expect(hoja(page).locator("label.chip")).toHaveText([
      "Venta de queso",
      "Venta de leche",
      "Otros ingresos",
    ]);
    await tocarEnHoja(page, "Cancelar");
  });

  await test.step("editar el gasto: el mismo, con otro monto", async () => {
    await app.locator(".lista-movs .row").filter({ hasText: "Vacuna aftosa" }).click();
    await expect(hoja(page).getByRole("heading", { name: "Editar gasto" })).toBeVisible();
    await hoja(page).getByLabel("Monto en colones").fill("20000");
    await tocarEnHoja(page, "Guardar");
    await expect(resultado.locator("[aria-hidden]")).toHaveText("Ganancia ₡30\u00a0000");
    await expect(app.locator(".lista-movs .row")).toHaveCount(2);
  });

  await test.step("borrar pide confirmación", async () => {
    await app.locator(".lista-movs .row").filter({ hasText: "Vacuna aftosa" }).click();
    await tocarEnHoja(page, "Borrar este gasto");
    await expect(hoja(page).getByRole("heading")).toHaveText("¿Borrar este gasto?");
    await tocarEnHoja(page, "Cancelar");
    // Cancelar vuelve a la hoja del gasto, que sigue abierta: nada se borró.
    await expect(hoja(page).getByRole("heading", { name: "Editar gasto" })).toBeVisible();
    await tocarEnHoja(page, "Borrar este gasto");
    await tocarEnHoja(page, "Borrar");
    await expect(app.locator(".lista-movs .row")).toHaveCount(1);
    await expect(resultado.locator("[aria-hidden]")).toHaveText("Ganancia ₡50\u00a0000");
  });

  await test.step("rango: al revés muestra el error; con los dos días incluidos sale el ingreso", async () => {
    await page.getByRole("button", { name: "Rango" }).click();
    await expect(page.getByRole("button", { name: "Rango" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByLabel("Desde").fill("2026-03-11");
    await page.getByLabel("Desde").dispatchEvent("change");
    await expect(page.locator("#c-error")).toContainText("«Hasta» tiene que ser igual o después");
    await expect(page.getByLabel("Hasta")).toHaveAttribute("aria-invalid", "true");
    await page.getByLabel("Desde").fill("2026-03-10");
    await page.getByLabel("Desde").dispatchEvent("change");
    await page.getByLabel("Hasta").fill("2026-03-10");
    await page.getByLabel("Hasta").dispatchEvent("change");
    await expect(page.locator("#c-error")).toHaveCount(0);
    await expect(app.locator(".lista-movs .row")).toHaveCount(1);
  });

  await test.step("Respaldo avisa que el archivo lleva las cuentas", async () => {
    await pestana(page, "Respaldo");
    await expect(
      app.getByText("El respaldo incluye tus cuentas: guárdalo en un lugar privado."),
    ).toBeVisible();
  });

  await test.step("al volver a abrir la app, todo sigue ahí", async () => {
    await page.reload();
    await pestana(page, "Cuentas");
    await expect(resumen).toContainText("Ingresos₡50\u00a0000");
    await expect(app.locator(".lista-movs .tp")).toHaveText(["Venta de queso"]);
  });

  await test.step("Categorías: archivar saca la categoría de la hoja, y su movimiento sigue con su nombre", async () => {
    await page.getByRole("link", { name: "Categorías" }).click();
    await expect(titulo(page)).toHaveText("Categorías");
    await app.getByRole("button", { name: /Venta de queso/ }).click();
    await expect(hoja(page).getByText("No se puede borrar: la usa 1 movimiento")).toBeVisible();
    await tocarEnHoja(page, "Archivar (que no salga al anotar)");
    await expect(app.getByRole("button", { name: /Venta de queso/ })).toContainText("Archivada");
    await page.getByRole("button", { name: "Volver" }).click();
    await expect(app.locator(".lista-movs .tp")).toHaveText(["Venta de queso"]);
    await page.getByRole("button", { name: "+ Ingreso" }).click();
    await expect(hoja(page).locator("label.chip")).toHaveText(["Venta de leche", "Otros ingresos"]);
    await tocarEnHoja(page, "Cancelar");
  });

  expect(errores, "Errores de JavaScript en la página").toEqual([]);
});
