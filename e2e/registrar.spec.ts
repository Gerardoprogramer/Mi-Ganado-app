// Registrar a varios de punta a punta y con el dedo: vacunar a los 3 animales del potrero «Norte»
// (desde la pantalla del potrero, ya marcados) con un recordatorio en una fecha; ver los 3 registros
// en las fichas y los 3 recordatorios en Pendientes; que siga igual al volver a abrir la app; desde la
// lista, elegir con filtros y quitar a uno en Revisar; deshacer el último grupo; y con la letra al
// máximo en 320 px, que nada se salga de la pantalla en ningún paso.
// «Hoy» es el 10 de marzo de 2026 (ayudas.ts).
import { expect, test, type Page } from "@playwright/test";
import {
  abrirApp,
  abrirFicha,
  agregarAnimal,
  hoja,
  mensaje,
  pestana,
  titulo,
  tocarEnHoja,
} from "./ayudas";

/** Nada se sale de la pantalla y todo lo que se toca mide al menos 44 px de alto. */
async function cabeEnPantalla(page: Page, donde: string) {
  const fuera = await page.evaluate(() => {
    const ancho = window.innerWidth;
    return [...document.querySelectorAll<HTMLElement>("#app *")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.right > ancho + 0.5 || r.left < -0.5);
      })
      .map((el) => el.tagName + "." + el.className + ": " + (el.textContent ?? "").slice(0, 40));
  });
  expect(fuera, donde + ": se sale de la pantalla").toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  const chicos = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("#app a, #app button, #app select, #app input")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        // Casillas y opciones van dentro de una fila o etiqueta de 44 px o más, que es lo que se toca.
        return (
          r.height > 0 &&
          r.height < 44 &&
          !["checkbox", "radio"].includes(el.getAttribute("type") ?? "")
        );
      })
      .map((el) => el.outerHTML.slice(0, 80)),
  );
  expect(chicos, donde + ": botones de menos de 44 px").toEqual([]);
}

test("vacunar a los 3 de un potrero con recordatorio, verlo en fichas y Pendientes, y deshacer", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  const app = page.locator("#app");
  const sub = app.locator(".top .sub");

  await test.step("cuatro animales: tres en Norte (uno macho) y uno en Sur", async () => {
    await agregarAnimal(page, { arete: "301", potrero: "Norte", sexo: "Hembra", raza: "Brahman" });
    await agregarAnimal(page, { arete: "302", potrero: "Norte", sexo: "Macho", raza: "Brahman" });
    await agregarAnimal(page, { arete: "303", potrero: "Norte", sexo: "Hembra", raza: "Jersey" });
    await agregarAnimal(page, { arete: "304", potrero: "Sur", sexo: "Hembra", raza: "Brahman" });
  });

  await test.step("Potreros → Norte → «Registrar a todos»: los 3 ya marcados", async () => {
    await page.goto("./#potreros");
    await app.locator('[data-v^="potrero-"]').filter({ hasText: "Norte" }).click();
    await app.getByRole("link", { name: "Registrar a todos (3 animales en finca)" }).click();
    await expect(titulo(page)).toHaveText("Registrar a varios");
    await expect(sub).toHaveText("Paso 1 de 3: Elegir animales");
    await expect(app.locator("#r-cuenta")).toHaveText("3 animales elegidos");
    for (const a of ["301", "302", "303"])
      await expect(app.getByLabel(new RegExp("^Arete " + a))).toBeChecked();
    await app.getByRole("button", { name: "Siguiente: qué registrar" }).first().click();
    await expect(sub).toHaveText("Paso 2 de 3: Qué registrar");
  });

  await test.step("Vacuna, detalle y un recordatorio en una fecha → Revisar", async () => {
    await expect(app.getByRole("radio", { name: "Vacuna" })).toBeChecked();
    await app.getByLabel("Detalle (opcional)").fill("Aftosa");
    await app.getByText("En una fecha").click();
    await app.getByLabel("Fecha del recordatorio").fill("2027-03-10");
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await expect(sub).toHaveText("Paso 3 de 3: Revisar y guardar");
    const r = app.locator(".resumen-lote");
    await expect(r).toContainText("VacunaAftosa");
    await expect(r).toContainText("10 mar 2026");
    await expect(r).toContainText("3 animales");
    await expect(r).toContainText("10 mar 2027, uno para cada animal");
    await expect(r).toContainText("«Vacuna: Aftosa (repetir)»");
  });

  await test.step("Guardar: vuelve al potrero con el mensaje", async () => {
    await app.getByRole("button", { name: "Guardar 3 registros" }).click();
    await expect(mensaje(page)).toHaveText("Registrado a 3 animales, con 3 recordatorios");
    await expect(titulo(page)).toHaveText("Norte");
  });

  await test.step("cada ficha tiene su registro; Pendientes, los 3 recordatorios", async () => {
    for (const a of ["301", "302", "303"]) {
      await abrirFicha(page, a, "Arete " + a);
      await expect(
        app
          .locator('[data-act="ev-edit"]')
          .filter({ hasText: "Vacuna" })
          .filter({ hasText: "Aftosa" }),
      ).toHaveCount(1);
    }
    await abrirFicha(page, "304", "Arete 304");
    await expect(app).not.toContainText("Aftosa");
    await pestana(page, "Pendientes");
    await expect(app.getByText("Vacuna: Aftosa (repetir)")).toHaveCount(3);
  });

  await test.step("al volver a abrir la app sigue igual, con la tarjeta de deshacer", async () => {
    await page.reload();
    await pestana(page, "Pendientes");
    await expect(app.getByText("Vacuna: Aftosa (repetir)")).toHaveCount(3);
    await page.goto("./#");
    await app.getByRole("link", { name: "Registrar a varios" }).click();
    await expect(app.locator(".ultimo-lote")).toContainText(
      "Vacuna del 10 mar 2026, a 3 animales, con 3 recordatorios.",
    );
  });

  await test.step("desde la lista: filtros, marcar los que se ven y quitar a uno en Revisar", async () => {
    await app.getByLabel("Raza").selectOption({ label: "Brahman" });
    await app.getByLabel("Sexo").selectOption({ label: "Hembras" });
    await app.getByRole("button", { name: "Marcar los 2 que se ven" }).click();
    await expect(app.locator("#r-cuenta")).toHaveText("2 animales elegidos");
    await app.getByRole("button", { name: "Siguiente: qué registrar" }).first().click();
    await app.getByRole("radio", { name: "Desparasitación" }).check({ force: true });
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await app.getByText("Ver los 2 animales").click();
    await app.getByRole("button", { name: "Quitar Arete 304" }).click();
    await expect(app.getByRole("button", { name: "Guardar 1 registro" })).toBeVisible();
    // Salir a medias pregunta; «Cancelar» sigue aquí.
    await page.goto("./#");
    await expect(hoja(page)).toContainText("¿Salir sin guardar los registros?");
    await tocarEnHoja(page, "Salir");
    await expect(titulo(page)).toHaveText("Mi Ganado");
  });

  await test.step("deshacer el grupo de la vacuna: se borran los 3 registros y los 3 recordatorios", async () => {
    await app.getByRole("link", { name: "Registrar a varios" }).click();
    await app.getByRole("button", { name: "Deshacer ese registro en grupo" }).click();
    await expect(hoja(page)).toContainText(
      "¿Deshacer el registro en grupo? Se borran 3 registros de Vacuna del 10 mar 2026 y 3 recordatorios.",
    );
    await tocarEnHoja(page, "Deshacer");
    await expect(mensaje(page)).toHaveText("Se deshizo: 3 registros borrados y 3 recordatorios");
    await expect(app.locator(".ultimo-lote")).toHaveCount(0);
    await pestana(page, "Pendientes");
    await expect(app.getByText("Vacuna: Aftosa (repetir)")).toHaveCount(0);
    await abrirFicha(page, "301", "Arete 301");
    await expect(app).not.toContainText("Aftosa");
  });

  await test.step("con la letra al máximo en 320 px, cada paso cabe en la pantalla", async () => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("./#potreros");
    await app.locator('[data-v^="potrero-"]').filter({ hasText: "Norte" }).click();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "53px";
    });
    await app.getByRole("link", { name: /^Registrar a todos/ }).click();
    await cabeEnPantalla(page, "paso 1");
    await app.getByRole("button", { name: "Siguiente: qué registrar" }).first().click();
    await app.getByText("En unos días").click();
    await cabeEnPantalla(page, "paso 2");
    await app.getByRole("button", { name: "1 año" }).click();
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await app.getByText("Ver los 3 animales").click();
    await cabeEnPantalla(page, "paso 3");
  });

  expect(errores, "Errores en la página").toEqual([]);
});
