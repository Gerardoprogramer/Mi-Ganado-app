// Fotos de un animal a lo largo del tiempo: varias de la galería, el visor (pasar, nota, portada,
// borrar) y una foto que el celular no puede abrir. Las fotos pasan por el canvas del navegador.
import { expect, test } from "@playwright/test";
import {
  abrirApp,
  agregarAnimal,
  elegirArchivos,
  FOTO_1,
  FOTO_2,
  hoja,
  mensaje,
  tocarEnHoja,
} from "./ayudas";

test("galería con varias fotos, visor, nota, portada y borrar una", async ({ page }) => {
  const errores = await abrirApp(page);
  await agregarAnimal(page, { arete: "201", nombre: "Pinta" });
  const ficha = page.locator("#app");
  const visor = page.getByRole("dialog", { name: "Fotos de Arete 201" });

  await test.step("dos fotos de la galería", async () => {
    await elegirArchivos(
      page,
      () => page.getByRole("button", { name: "Agregar fotos de la galería" }).click(),
      [FOTO_1, FOTO_2],
    );
    await expect(mensaje(page)).toHaveText("Fotos guardadas");
    await expect(
      ficha.getByText("2 fotos", { exact: true }),
      "Ficha 201: no dice «2 fotos»",
    ).toBeVisible();
    await expect(
      ficha.locator(".grid button"),
      "Ficha 201: la cuadrícula no muestra las 2 fotos",
    ).toHaveCount(2);
  });

  await test.step("el visor abre en la portada y pasa a la otra", async () => {
    await ficha.locator(".hero").click();
    await expect(visor).toBeVisible();
    const contador = visor.locator("#lbn");
    const primera = await contador.textContent();
    expect(primera, "Visor: el contador no dice «N de 2»").toMatch(/^[12] de 2$/);
    await visor
      .getByRole("button", { name: primera === "1 de 2" ? "Foto siguiente" : "Foto anterior" })
      .click();
    await expect(contador).not.toHaveText(primera!);
  });

  await test.step("nota de la foto", async () => {
    await visor.getByRole("button", { name: "Editar" }).click();
    await hoja(page).getByLabel("Nota").fill("Primera semana en el potrero");
    await tocarEnHoja(page, "Guardar");
    await expect(page.locator("#lbc"), "Visor: la nota no se ve en el pie").toContainText(
      "Primera semana en el potrero",
    );
  });

  await test.step("ponerla de portada", async () => {
    await page.getByRole("button", { name: "Portada" }).click();
    await expect(mensaje(page)).toHaveText("Foto de portada lista");
    await expect(page.locator("#lbc")).toContainText("Foto de portada");
  });

  await test.step("borrar una foto pide confirmar", async () => {
    await page.getByRole("button", { name: "Borrar esta foto" }).click();
    await expect(hoja(page).getByRole("heading")).toHaveText("¿Borrar esta foto?");
    await tocarEnHoja(page, "Borrar");
    await expect(page.locator("#lbn"), "Visor: después de borrar debería quedar 1 foto").toHaveText(
      "1 de 1",
    );
    await page.keyboard.press("Escape");
    await expect(page.locator(".lb")).toHaveCount(0);
    await expect(ficha.getByText("1 foto", { exact: true })).toBeVisible();
  });

  expect(errores, "Errores de JavaScript en la página").toEqual([]);
});

test("una foto que el celular no puede abrir: se guardan las demás y se explica por qué", async ({
  page,
}) => {
  await abrirApp(page);
  await agregarAnimal(page, { arete: "202" });
  await elegirArchivos(
    page,
    () => page.getByRole("button", { name: "Agregar fotos de la galería" }).click(),
    [FOTO_1, "e2e/fixtures/no-es-foto.heic"],
  );
  await expect(hoja(page), "Galería: no explicó la foto que falló").toContainText(
    "Se guardó 1 foto, pero 1 no se pudo abrir.",
  );
  await expect(hoja(page)).toContainText("HEIC");
  await tocarEnHoja(page, "Entendido");
  await expect(page.locator("#app").getByText("1 foto", { exact: true })).toBeVisible();
});
