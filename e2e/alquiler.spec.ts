// Alquiler de potreros de punta a punta y con el dedo: configurar un potrero alquilado, ver el pago en
// Pendientes, pagar y ver el gasto en Cuentas. Dos potreros, uno por modo:
// - «La Loma», por días, con un animal todo el período y otro que entra a mitad (el monto se calcula
//   aquí a mano, igual que con calculadora);
// - «El Bajo», por cabezas presentes el día del pago, con un animal que muere ese mismo día (no cuenta).
// «Hoy» es el 10 de marzo de 2026 (ayudas.ts).
import { expect, test, type Page } from "@playwright/test";
import { abrirApp, agregarAnimal, hoja, irALista, pestana, registrar, tocarEnHoja } from "./ayudas";

const colones = (n: number) => "₡" + n.toLocaleString("es-CR").replace(/\s/g, "\u00a0");

/** Pantalla Potreros → el potrero → alquilado con estos datos → Guardar. */
async function alquilar(
  page: Page,
  nombre: string,
  d: { tarifa: string; dia: string; modo: RegExp; desde: string },
) {
  await irALista(page);
  await page.getByRole("link", { name: "Potreros" }).click();
  await page.locator('[data-v^="potrero-"]').filter({ hasText: nombre }).click();
  await expect(page.locator("#app h1")).toHaveText(nombre);
  const fp = page.locator("#fp");
  await expect(fp.getByLabel("Tarifa por cabeza al mes (₡)")).toBeHidden();
  await fp.getByRole("radio", { name: "Alquilado", exact: true }).check();
  await fp.getByLabel("Tarifa por cabeza al mes (₡)").fill(d.tarifa);
  await fp.getByLabel("Día de pago").selectOption(d.dia);
  await fp.getByRole("radio", { name: d.modo }).check();
  await fp.getByLabel("Alquilado desde").fill(d.desde);
  await fp.getByRole("button", { name: "Guardar" }).click();
  await expect(page).toHaveURL(/#potreros$/);
  await expect(page.locator('[data-v^="potrero-"]').filter({ hasText: nombre })).toContainText(
    "Alquilado",
  );
}

test("potrero alquilado → pago en Pendientes → pagar → gasto en Cuentas (por días y por cabezas)", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  const fila = (potrero: string) => page.locator(".pago-alq").filter({ hasText: potrero });

  await test.step("animales: 101 en La Loma desde el 15 ene, 102 desde el 10 feb; 103 y 104 en El Bajo", async () => {
    await agregarAnimal(page, { arete: "101" });
    await registrar(page, { tipo: "Cambio de potrero", fecha: "2026-01-15", potrero: "La Loma" });
    await agregarAnimal(page, { arete: "102" });
    await registrar(page, { tipo: "Cambio de potrero", fecha: "2026-02-10", potrero: "La Loma" });
    await agregarAnimal(page, { arete: "103" });
    await registrar(page, { tipo: "Cambio de potrero", fecha: "2026-02-20", potrero: "El Bajo" });
    // 104 murió el 5 mar, el mismo día del pago de El Bajo: no cuenta.
    await agregarAnimal(page, { arete: "104", estado: "Muerto", estadoFecha: "2026-03-05" });
    await registrar(page, { tipo: "Cambio de potrero", fecha: "2026-02-20", potrero: "El Bajo" });
  });

  // Por días: ₡10 000 por cabeza al mes, día de pago 31, desde el 31 ene. El pago del 28 feb es del
  // 31 ene al 27 feb: 28 días, y el período completo (31 ene → 28 feb) también tiene 28.
  // 101: los 28 días → ₡10 000. 102: del 10 al 27 feb = 18 días → 10 000 × 18 / 28 = 6428,57 → ₡6429.
  const dias102 = 18;
  const monto102 = Math.round((10000 * dias102) / 28);
  const totalLoma = 10000 + monto102;
  expect([monto102, totalLoma]).toEqual([6429, 16429]);

  await test.step("La Loma, por días: el pago del 28 feb sale vencido con su monto", async () => {
    await alquilar(page, "La Loma", {
      tarifa: "10.000",
      dia: "31",
      modo: /^Por días/,
      desde: "2026-01-31",
    });
    await pestana(page, "Pendientes");
    const vencido = fila("La Loma").filter({ hasText: "días del 31 ene 2026 al 27 feb 2026" });
    await expect(vencido).toContainText("2 cabezas");
    await expect(vencido.locator(".monto [aria-hidden]")).toHaveText(colones(totalLoma));
    await expect(vencido.locator(".monto .solo-lector")).toHaveText(totalLoma + " colones");
    // El punto de Pendientes lo cuenta, con texto para el lector.
    await expect(page.locator('#tabs a[href="#pendientes"] .solo-lector')).toContainText(
      "1 pago de alquiler",
    );
  });

  await test.step("pagar: el detalle por animal y el monto ya puesto → Marcar pagado", async () => {
    await page
      .getByRole("button", { name: "Pagar alquiler de La Loma, vence el 28 feb 2026" })
      .click();
    const h = hoja(page);
    await expect(h.getByRole("heading")).toHaveText("Pagar alquiler de La Loma");
    await h.locator(".detalle-pago summary").click();
    await expect(h.locator(".detalle-pago li")).toHaveText([
      /Arete 101\s*28 días · ₡10\u00a0000/,
      new RegExp("Arete 102\\s*18 días · " + colones(monto102)),
    ]);
    await expect(h.getByLabel("Monto pagado (₡)")).toHaveValue(String(totalLoma));
    await expect(h.getByLabel("Fecha del pago")).toHaveValue("2026-03-10");
    await tocarEnHoja(page, "Marcar pagado");
    await expect(page.locator(".overlay")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Pagar alquiler de La Loma, vence el 28 feb 2026" }),
    ).toHaveCount(0);
  });

  await test.step("El Bajo, por cabezas: cuenta las presentes el 5 mar (104 murió ese día)", async () => {
    await alquilar(page, "El Bajo", {
      tarifa: "12000",
      dia: "5",
      modo: /^Cabezas presentes/,
      desde: "2026-02-06",
    });
    await pestana(page, "Pendientes");
    const vencido = fila("El Bajo").filter({ hasText: "días del 6 feb 2026 al 4 mar 2026" });
    await expect(vencido).toContainText("1 cabeza ·");
    await expect(vencido.locator(".monto [aria-hidden]")).toHaveText(colones(12000));
    // El próximo (5 abr) todavía no llega: «estimado», con las cabezas de hoy, y sin Pagar.
    const proximo = fila("El Bajo").filter({ hasText: "estimado" });
    await expect(proximo).toContainText("1 cabeza (estimado: las de hoy)");
    await expect(proximo.locator(".monto .solo-lector")).toHaveText("estimado 12000 colones");
    await expect(proximo.getByRole("button", { name: /^Pagar/ })).toHaveCount(0);
    await page
      .getByRole("button", { name: "Pagar alquiler de El Bajo, vence el 5 mar 2026" })
      .click();
    await expect(hoja(page).getByLabel("Monto pagado (₡)")).toHaveValue("12000");
    await tocarEnHoja(page, "Marcar pagado");
    await expect(page.locator(".overlay")).toHaveCount(0);
  });

  await test.step("Cuentas: los dos gastos «Alquiler de potrero», con potrero y cabezas", async () => {
    await pestana(page, "Cuentas");
    const loma = page
      .locator('[data-act="mov-edit"][data-id^="alq_"]')
      .filter({ hasText: "La Loma" });
    await expect(loma).toContainText("Alquiler de potrero");
    await expect(loma).toContainText("2 cabezas");
    await expect(loma).toContainText(colones(totalLoma));
    const bajo = page
      .locator('[data-act="mov-edit"][data-id^="alq_"]')
      .filter({ hasText: "El Bajo" });
    await expect(bajo).toContainText("1 cabeza");
    await expect(bajo).toContainText(colones(12000));
    await expect(page.getByRole("region", { name: "Resumen", exact: true })).toContainText(
      "Gastos" + colones(totalLoma + 12000),
    );
  });

  await test.step("con pagos, el potrero no se borra: dice por qué y qué hacer", async () => {
    await irALista(page);
    await page.getByRole("link", { name: "Potreros" }).click();
    await page.locator('[data-v^="potrero-"]').filter({ hasText: "La Loma" }).click();
    await expect(page.locator(".acciones-potrero")).toContainText(
      "Tiene pagos registrados: archívalo en vez de borrarlo.",
    );
    await expect(page.getByRole("button", { name: "Borrar este potrero" })).toHaveCount(0);
  });

  await test.step("todo sigue ahí al volver a abrir la app", async () => {
    await page.reload();
    await pestana(page, "Cuentas");
    await expect(page.locator('[data-act="mov-edit"][data-id^="alq_"]')).toHaveCount(2);
  });

  expect(errores, "Errores de JavaScript en la página").toEqual([]);
});
