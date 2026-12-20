// Reportes de punta a punta y con el dedo: gastos e ingresos en febrero, una venta de 2 animales en
// marzo (uno comprado, otro nacido en la finca) y un potrero alquilado por cabezas con un pago. Cuentas
// → Reportes: el resultado por mes con la palabra (enero «Sin movimientos»), la fila de la venta (abre
// la venta y vuelve), el alquiler, la ganancia por animal y la nota de gastos generales; cambiar el
// período aquí y que Cuentas lo conserve; y con la letra al máximo en 320 px nada se sale de la pantalla.
// Cada cifra se saca a mano en su comentario. «Hoy» es el 10 de marzo de 2026 (ayudas.ts).
import { expect, test } from "@playwright/test";
import {
  abrirApp,
  agregarAnimal,
  anotar,
  hoja,
  irALista,
  pestana,
  registrar,
  titulo,
  tocarEnHoja,
} from "./ayudas";

const colones = (n: number) => "₡" + n.toLocaleString("es-CR").replace(/\s/g, "\u00a0");

// Venta: 201 pesa 400 kg a ₡1000 = ₡400 000; 202 pesa 350,5 kg a ₡1100 = ₡385 550.
// Total ₡785 550; kilos 750,5; promedio 785 550 ÷ 750,5 = 1046,70 → ₡1047 por kilo.
// Ganancia de 201: 400 000 − 300 000 (compra) = ₡100 000. 202 nació en la finca: sin precio de compra.
const TOTAL_VENTA = 400000 + Math.round((3505 * 1100) / 10);
const PROMEDIO = Math.round((TOTAL_VENTA * 10) / 7505);
// Alquiler de «El Alto», por cabezas, ₡8000, día 1, desde el 1 feb: el pago del 1 mar cuenta a 203
// (entró el 1 feb) → ₡8000, pagado hoy. El próximo vence el 1 abr: 1 cabeza, ₡8000 estimado.
// Meses: enero nada; febrero ingreso 50 000 − gasto 20 000 = Ganancia ₡30 000;
// marzo ingreso 785 550 − gasto de alquiler 8000 = Ganancia ₡777 550.

test("Cuentas → Reportes: por mes, ventas, alquileres y ganancia por animal, con el período elegido", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  const app = page.locator("#app");
  expect([TOTAL_VENTA, PROMEDIO]).toEqual([785550, 1047]);

  await test.step("febrero: un ingreso de ₡50 000 y un gasto de ₡20 000", async () => {
    await anotar(page, {
      tipo: "ingreso",
      monto: "50000",
      categoria: "Venta de leche",
      fecha: "2026-02-20",
    });
    await anotar(page, {
      tipo: "gasto",
      monto: "20.000",
      categoria: "Alimento y suplementos",
      fecha: "2026-02-15",
    });
  });

  await test.step("animales: 201 comprado a ₡300 000, 202 nacido, 203 en El Alto desde el 1 feb", async () => {
    await agregarAnimal(page, {
      arete: "201",
      origen: "Comprado",
      precioCompra: "300000",
      fechaCompra: "2025-01-10",
    });
    await agregarAnimal(page, { arete: "202", origen: "Nacido en finca" });
    await agregarAnimal(page, { arete: "203" });
    await registrar(page, { tipo: "Cambio de potrero", fecha: "2026-02-01", potrero: "El Alto" });
  });

  await test.step("vender 201 y 202 hoy", async () => {
    await pestana(page, "Cuentas");
    await app.getByRole("link", { name: "Vender animales" }).click();
    for (const a of ["201", "202"]) await app.getByLabel("Arete " + a).check();
    await app.getByRole("button", { name: "Siguiente: pesos y precios" }).click();
    const linea = (a: string) => app.locator("fieldset.linea").filter({ hasText: "Arete " + a });
    await linea("201").getByLabel("Peso (kg)").fill("400");
    await linea("201").getByLabel("Precio por kilo (₡)").fill("1000");
    await linea("202").getByLabel("Peso (kg)").fill("350,5");
    await linea("202").getByLabel("Precio por kilo (₡)").fill("1100");
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await app.getByLabel("Comprador (opcional)").fill("Subasta Upala");
    await app.getByRole("button", { name: "Guardar venta" }).click();
    await expect(titulo(page)).toHaveText(/^Venta del 10 mar 2026$/);
  });

  await test.step("El Alto alquilado por cabezas y su pago del 1 mar", async () => {
    await irALista(page);
    await page.getByRole("link", { name: "Potreros" }).click();
    await page.locator('[data-v^="potrero-"]').filter({ hasText: "El Alto" }).click();
    const fp = page.locator("#fp");
    await fp.getByRole("radio", { name: "Alquilado", exact: true }).check();
    await fp.getByLabel("Tarifa por cabeza al mes (₡)").fill("8000");
    await fp.getByLabel("Día de pago").selectOption("1");
    await fp.getByRole("radio", { name: /^Cabezas presentes/ }).check();
    await fp.getByLabel("Alquilado desde").fill("2026-02-01");
    await fp.getByRole("button", { name: "Guardar" }).click();
    await expect(page).toHaveURL(/#potreros$/);
    await pestana(page, "Pendientes");
    await page
      .getByRole("button", { name: "Pagar alquiler de El Alto, vence el 1 mar 2026" })
      .click();
    await expect(hoja(page).getByLabel("Monto pagado (₡)")).toHaveValue("8000");
    await tocarEnHoja(page, "Marcar pagado");
    await expect(page.locator(".overlay")).toHaveCount(0);
  });

  await test.step("Cuentas → Reportes (Este año): el resultado por mes con la palabra", async () => {
    await pestana(page, "Cuentas");
    await app.getByRole("button", { name: "Este año" }).click();
    await app.getByRole("link", { name: "Reportes del período" }).click();
    await expect(page).toHaveURL(/#reportes$/);
    await expect(titulo(page)).toHaveText("Reportes");
    await expect(app.locator("h2")).toHaveText([
      "Resultado por mes",
      "Ventas",
      "Alquileres",
      "Ganancia por animal",
    ]);
    const mes = (n: string) => app.locator(".resumen.mes").filter({ hasText: n });
    await expect(app.locator(".resumen.mes h3")).toHaveText([
      "Enero de 2026",
      "Febrero de 2026",
      "Marzo de 2026",
    ]);
    await expect(mes("Enero")).toContainText("Sin movimientos");
    await expect(mes("Enero")).not.toContainText("₡");
    await expect(mes("Febrero").locator(".res [aria-hidden]")).toHaveText(
      "Ganancia " + colones(30000),
    );
    await expect(mes("Febrero").locator(".res .solo-lector")).toHaveText(
      "Ganancia de 30000 colones",
    );
    await expect(mes("Marzo").locator(".res [aria-hidden]")).toHaveText(
      "Ganancia " + colones(777550),
    );
  });

  await test.step("ventas: la fila con animales, kilos y promedio; abre la venta y vuelve", async () => {
    const fila = app.locator("section.reporte a.row").filter({ hasText: "Subasta Upala" });
    await expect(fila).toContainText(
      "2 animales · 750,5 kg · " + colones(PROMEDIO) + " por kilo en promedio",
    );
    await expect(fila.locator(".monto [aria-hidden]")).toHaveText(colones(TOTAL_VENTA));
    await fila.click();
    await expect(titulo(page)).toHaveText(/^Venta del 10 mar 2026$/);
    await app.getByRole("button", { name: "Volver" }).click();
    await expect(page).toHaveURL(/#reportes$/);
  });

  await test.step("alquileres: pagado en el período, el próximo estimado y las cabezas", async () => {
    const alto = app.locator(".alq-resumen").filter({ hasText: "El Alto" });
    const dato = (dt: string) => alto.locator("dl > div").filter({ hasText: dt }).locator("dd");
    await expect(dato("Pagado en el período").locator("[aria-hidden]")).toHaveText(colones(8000));
    await expect(dato("Pagado en el período")).toContainText("(1 pago)");
    await expect(dato("Próximo pago").locator("[aria-hidden]")).toHaveText(colones(8000));
    await expect(dato("Próximo pago").locator(".solo-lector")).toHaveText("estimado 8000 colones");
    await expect(dato("Próximo pago")).toContainText("(estimado)Vence el 1 abr 2026 · 1 cabeza");
    await expect(dato("Cabezas hoy")).toHaveText("1 cabeza");
  });

  await test.step("ganancia por animal: 201 gana ₡100 000; 202 sin precio de compra; la nota", async () => {
    const s = app.locator("section.reporte").filter({ hasText: "Ganancia por animal" });
    await expect(s.locator(".row").filter({ hasText: "Arete 201" })).toContainText(
      "Ganancia " + colones(100000),
    );
    await expect(s.locator(".row").filter({ hasText: "Arete 202" })).toContainText(
      "Sin precio de compra",
    );
    await expect(s.locator(".ganancia-total")).toContainText(
      "Animales con precio de compra (1): Ganancia " + colones(100000),
    );
    await expect(s.locator(".ganancia-total")).toContainText(
      "1 animal sin precio de compra no entra en el total.",
    );
    await expect(s.locator(".ganancia-total")).toContainText("No incluye gastos generales");
  });

  await test.step("cambiar el período aquí (solo febrero) y volver: Cuentas lo conserva", async () => {
    await app.getByRole("button", { name: "Rango" }).click();
    await app.getByLabel("Desde").fill("2026-02-01");
    await app.getByLabel("Hasta").fill("2026-02-28");
    // El Alto sigue alquilado: sale aunque en febrero no tenga pagos (₡0 pagado).
    await expect(app.locator("h2")).toHaveText(["Resultado por mes", "Alquileres"]);
    await expect(app.locator(".resumen.mes h3")).toHaveText(["Febrero de 2026"]);
    await app.getByRole("button", { name: "Volver a Cuentas" }).click();
    // El hash cambia antes de que Cuentas se dibuje: se espera su título, no la URL.
    await expect(titulo(page)).toHaveText("Cuentas");
    await expect(page).toHaveURL(/#cuentas$/);
    await expect(app.getByLabel("Desde")).toHaveValue("2026-02-01");
    await expect(app.getByRole("region", { name: "Resumen", exact: true })).toContainText(
      "Ingresos" + colones(50000),
    );
  });

  await test.step("con la letra al máximo en 320 px, nada se sale de la pantalla", async () => {
    await app.getByRole("button", { name: "Este año" }).click();
    await app.getByRole("link", { name: "Reportes del período" }).click();
    // Se mide Reportes, no Cuentas: primero que esté dibujada.
    await expect(titulo(page)).toHaveText("Reportes");
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "53px";
    });
    const fuera = await page.evaluate(() => {
      const ancho = window.innerWidth;
      return [...document.querySelectorAll<HTMLElement>("#app *")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.right > ancho + 0.5 || r.left < -0.5);
        })
        .map((el) => el.tagName + "." + el.className + ": " + (el.textContent ?? "").slice(0, 40));
    });
    expect(fuera, "se sale de la pantalla").toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    // Los enlaces y botones miden al menos 44 px de alto.
    const chicos = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("#app a, #app button")]
        .filter((el) => el.getBoundingClientRect().height < 44)
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(chicos).toEqual([]);
  });

  expect(errores).toEqual([]);
});
