// Registrar a varios de punta a punta y con el dedo: vacunar a los 3 animales del potrero «Norte»
// (desde la pantalla del potrero, ya marcados) con un recordatorio en una fecha; ver los 3 registros
// en las fichas y los 3 recordatorios en Pendientes; que siga igual al volver a abrir la app; desde la
// lista, elegir con filtros y quitar a uno en Revisar; deshacer el último grupo; y con la letra al
// máximo en 320 px, que nada se salga de la pantalla en ningún paso. Y mover un potrero entero a uno
// alquilado por cabezas presentes: Revisar dice de dónde salen y a dónde entran, Pendientes cuenta
// las cabezas nuevas, y deshacer las devuelve. Y sacar de un potrero alquilado por días a un animal
// sin fecha de entrada: Revisar muestra la entrada que se anota, Pendientes sigue cobrando sus días
// (₡9000 y ₡7714, el ejemplo del informe) y deshacer lo deja como estaba.
// «Hoy» es el 10 de marzo de 2026 (ayudas.ts).
import { expect, test, type Page } from "@playwright/test";
import {
  abrirApp,
  abrirFicha,
  agregarAnimal,
  HOY,
  hoja,
  irALista,
  mensaje,
  pestana,
  registrar,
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
    // Se mide el paso 1, no el potrero: primero que esté dibujado.
    await expect(app.locator(".top .sub")).toHaveText("Paso 1 de 3: Elegir animales");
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

test("pesar a 5 animales de un potrero con pesos distintos: uno vacío se salta, cada ficha con su peso", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  const app = page.locator("#app");
  const sub = app.locator(".top .sub");
  const campo = (arete: string) => app.locator(".peso-lote").filter({ hasText: "Arete " + arete });

  await test.step("cinco animales en el potrero Corral; el 501 ya tiene un peso de 412,5", async () => {
    for (const a of ["501", "502", "503", "504", "505"])
      await agregarAnimal(page, { arete: a, potrero: "Corral" });
    await abrirFicha(page, "501", "Arete 501");
    await registrar(page, { tipo: "Peso", fecha: "2026-01-05", peso: "412.5" });
  });

  await test.step("Corral → «Registrar a todos» → Peso: un campo por animal, sin recordatorio", async () => {
    await page.goto("./#potreros");
    await app.locator('[data-v^="potrero-"]').filter({ hasText: "Corral" }).click();
    await app.getByRole("link", { name: "Registrar a todos (5 animales en finca)" }).click();
    await app.getByRole("button", { name: "Siguiente: qué registrar" }).first().click();
    await expect(sub).toHaveText("Paso 2 de 3: Qué registrar");
    await app.getByText("Peso", { exact: true }).click();
    await expect(app.getByText("Recordatorio para cada animal")).toBeHidden();
    await expect(app.locator(".r-peso")).toHaveCount(5);
    // La sugerencia del 501 se ofrece y no se pone sola.
    await expect(campo("501").locator(".sugerencia")).toContainText(
      "Último: 412,5 kg (5 ene 2026)",
    );
    await expect(campo("501").getByRole("textbox")).toHaveValue("");
  });

  await test.step("todos vacíos no deja seguir; un error de dedo marca su campo", async () => {
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await expect(app.locator("#r-pesos-error")).toHaveText("Escribe al menos un peso.");
    await expect(campo("501").getByRole("textbox")).toBeFocused();
    await campo("502").getByRole("textbox").fill("1.200");
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await expect(campo("502").locator(".error-campo")).toHaveText(
      "Escribe el peso sin punto de miles: por ejemplo, 1200 o 452,5.",
    );
    await expect(campo("502").getByRole("textbox")).toBeFocused();
  });

  await test.step("pesos con «siguiente» del teclado; «Usar el último peso» al tocarlo; el 504 vacío", async () => {
    await campo("501").getByRole("button", { name: "Usar 412,5 kilos para Arete 501" }).click();
    await expect(campo("501").getByRole("textbox")).toHaveValue("412,5");
    await campo("502").getByRole("textbox").fill("455,5");
    await campo("502").getByRole("textbox").press("Enter");
    await expect(campo("503").getByRole("textbox")).toBeFocused();
    await page.keyboard.type("380");
    await campo("503").getByRole("textbox").press("Enter");
    await expect(campo("504").getByRole("textbox")).toBeFocused();
    await campo("504").getByRole("textbox").press("Enter");
    await expect(campo("505").getByRole("textbox")).toBeFocused();
    await page.keyboard.type("501.5");
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await expect(sub).toHaveText("Paso 3 de 3: Revisar y guardar");
  });

  await test.step("Revisar: 4 pesos, «1 sin peso, no se registra» y cada animal con su peso", async () => {
    await expect(app.locator(".resumen-lote")).toContainText("4 pesos, uno por animal");
    await expect(app.locator(".resumen-lote")).not.toContainText("Recordatorio");
    await expect(app.getByText("1 sin peso, no se registra.")).toBeVisible();
    const filas = app.locator(".lista-revisar .row");
    await expect(filas).toHaveCount(4);
    await expect(filas.filter({ hasText: "Arete 501" })).toContainText("412,5 kg");
    await expect(filas.filter({ hasText: "Arete 502" })).toContainText("455,5 kg");
    await expect(filas.filter({ hasText: "Arete 503" })).toContainText("380 kg");
    await expect(filas.filter({ hasText: "Arete 505" })).toContainText("501,5 kg");
    await app.getByRole("button", { name: "Guardar 4 pesos" }).click();
    await expect(mensaje(page)).toHaveText("Registrado a 4 animales");
    await expect(titulo(page)).toHaveText("Corral");
  });

  await test.step("cada ficha con su peso de hoy; el 504 sigue sin peso", async () => {
    const esperado: [string, string][] = [
      ["501", "412.5 kg (10 mar 2026)"],
      ["502", "455.5 kg (10 mar 2026)"],
      ["503", "380 kg (10 mar 2026)"],
      ["505", "501.5 kg (10 mar 2026)"],
    ];
    for (const [a, peso] of esperado) {
      await abrirFicha(page, a, "Arete " + a);
      await expect(app.locator("dd").filter({ hasText: " kg (" })).toHaveText(peso);
    }
    await abrirFicha(page, "504", "Arete 504");
    await expect(app.locator("dd").filter({ hasText: " kg (" })).toHaveCount(0);
  });

  await test.step("deshacer el grupo de pesos: las fichas vuelven como estaban", async () => {
    await page.goto("./#");
    await app.getByRole("link", { name: "Registrar a varios" }).click();
    await expect(app.locator(".ultimo-lote")).toContainText("Peso del 10 mar 2026, a 4 animales.");
    await app.getByRole("button", { name: "Deshacer ese registro en grupo" }).click();
    await tocarEnHoja(page, "Deshacer");
    await expect(mensaje(page)).toHaveText("Se deshizo: 4 registros borrados");
    await abrirFicha(page, "501", "Arete 501");
    await expect(app.locator("dd").filter({ hasText: " kg (" })).toHaveText(
      "412.5 kg (5 ene 2026)",
    );
  });

  await test.step("320 px con la letra al máximo: cada campo se lee entero y «siguiente» lo deja a la vista", async () => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("./#potreros");
    await app.locator('[data-v^="potrero-"]').filter({ hasText: "Corral" }).click();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "53px";
    });
    await app.getByRole("link", { name: /^Registrar a todos/ }).click();
    await app.getByRole("button", { name: "Siguiente: qué registrar" }).first().click();
    await app.getByText("Peso", { exact: true }).click();
    await cabeEnPantalla(page, "paso de pesos");
    // Cada etiqueta se ve entera (sin cortes): su alto alcanza para todas sus líneas.
    const cortadas = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".peso-lote label")]
        .filter((l) => l.scrollWidth > l.clientWidth + 1 || l.scrollHeight > l.clientHeight + 1)
        .map((l) => l.textContent),
    );
    expect(cortadas).toEqual([]);
    const campos = app.locator(".r-peso");
    for (let i = 0; i < 4; i++) {
      await campos.nth(i).focus();
      await campos.nth(i).press("Enter");
      const r = await campos.nth(i + 1).boundingBox();
      expect(r, "el campo que sigue").not.toBeNull();
      expect(r!.y, "el campo que sigue queda a la vista").toBeGreaterThanOrEqual(0);
      expect(r!.y + r!.height).toBeLessThanOrEqual(568);
    }
    await page.goto("./#");
    await tocarEnHoja(page, "Salir");
  });

  expect(errores, "Errores en la página").toEqual([]);
});

test("mover los 3 de Norte a La Loma (alquilada por cabezas): Revisar, Pendientes con las cabezas y deshacer", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  const app = page.locator("#app");
  const sub = app.locator(".top .sub");
  // El próximo pago de La Loma (vence el 5 abr): «estimado», con las cabezas de hoy.
  const proximo = page
    .locator(".pago-alq")
    .filter({ hasText: "La Loma" })
    .filter({ hasText: "estimado" });

  await test.step("tres animales en Norte y uno en La Loma", async () => {
    for (const a of ["601", "602", "603"])
      await agregarAnimal(page, { arete: a, potrero: "Norte" });
    await agregarAnimal(page, { arete: "604", potrero: "La Loma" });
  });

  await test.step("La Loma alquilada: ₡10 000 por cabeza, día 5, cabezas presentes; Pendientes, 1 cabeza", async () => {
    await irALista(page);
    await page.getByRole("link", { name: "Potreros" }).click();
    await app.locator('[data-v^="potrero-"]').filter({ hasText: "La Loma" }).click();
    const fp = page.locator("#fp");
    await fp.getByRole("radio", { name: "Alquilado", exact: true }).check();
    await fp.getByLabel("Tarifa por cabeza al mes (₡)").fill("10.000");
    await fp.getByLabel("Día de pago").selectOption("5");
    await fp.getByRole("radio", { name: /^Cabezas presentes/ }).check();
    await fp.getByLabel("Alquilado desde").fill("2026-02-05");
    await fp.getByRole("button", { name: "Guardar" }).click();
    await expect(page).toHaveURL(/#potreros$/);
    await pestana(page, "Pendientes");
    await expect(proximo).toContainText("1 cabeza (estimado: las de hoy)");
  });

  await test.step("Norte → «Registrar a todos» → Cambio de potrero a La Loma", async () => {
    await page.goto("./#potreros");
    await app.locator('[data-v^="potrero-"]').filter({ hasText: "Norte" }).click();
    await app.getByRole("link", { name: "Registrar a todos (3 animales en finca)" }).click();
    await expect(sub).toHaveText("Paso 1 de 3: Elegir animales");
    await app.getByRole("button", { name: "Siguiente: qué registrar" }).first().click();
    await app.getByText("Cambio de potrero", { exact: true }).click();
    // Sin recordatorio: esa parte no sale.
    await expect(app.getByText("Recordatorio para cada animal")).toBeHidden();
    await app.getByLabel("A qué potrero van").selectOption({ label: "La Loma (alquilado)" });
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await expect(sub).toHaveText("Paso 3 de 3: Revisar y guardar");
    await expect(app.locator(".efecto-cambio p")).toHaveText(
      "Salen de Norte (propio): 3 → Entran a La Loma (alquilado, cabezas presentes)",
    );
    await app.getByRole("button", { name: "Guardar 3 cambios de potrero" }).click();
    await expect(mensaje(page)).toHaveText("Cambio de potrero de 3 animales a La Loma");
    await expect(titulo(page)).toHaveText("Norte");
  });

  await test.step("Pendientes: La Loma cuenta 4 cabezas; cada ficha dice La Loma", async () => {
    await pestana(page, "Pendientes");
    await expect(proximo).toContainText("4 cabezas (estimado: las de hoy)");
    await abrirFicha(page, "602", "Arete 602");
    await expect(app).toContainText("→ La Loma");
  });

  await test.step("deshacer: vuelven a Norte y La Loma cuenta 1 cabeza otra vez", async () => {
    await irALista(page);
    await app.getByRole("link", { name: "Registrar a varios" }).click();
    await expect(app.locator(".ultimo-lote")).toContainText(
      "Cambio de potrero a La Loma del 10 mar 2026, a 3 animales.",
    );
    await app.getByRole("button", { name: "Deshacer ese registro en grupo" }).click();
    await expect(hoja(page)).toContainText(
      "Se borran 3 cambios a La Loma del 10 mar 2026 y esos animales vuelven al potrero que dice su historial.",
    );
    await tocarEnHoja(page, "Deshacer");
    await expect(mensaje(page)).toHaveText(
      "Se deshizo: 3 cambios de potrero borrados, cada animal volvió a su potrero",
    );
    await pestana(page, "Pendientes");
    await expect(proximo).toContainText("1 cabeza (estimado: las de hoy)");
    await page.goto("./#potreros");
    await expect(app.locator('[data-v^="potrero-"]').filter({ hasText: "Norte" })).toContainText(
      "3",
    );
  });

  await test.step("320 px con la letra al máximo: el paso 2 y Revisar caben en la pantalla", async () => {
    await page.setViewportSize({ width: 320, height: 740 });
    await app.locator('[data-v^="potrero-"]').filter({ hasText: "Norte" }).click();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "53px";
    });
    await app.getByRole("link", { name: /^Registrar a todos/ }).click();
    await expect(sub).toHaveText("Paso 1 de 3: Elegir animales");
    await app.getByRole("button", { name: "Siguiente: qué registrar" }).first().click();
    await app.getByText("Cambio de potrero", { exact: true }).click();
    await app.getByLabel("A qué potrero van").selectOption({ label: "Escribir otro potrero" });
    await app.getByLabel("Nombre del potrero").fill("la loma");
    await cabeEnPantalla(page, "paso 2 con el potrero escrito");
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await expect(app.locator(".efecto-cambio p")).toHaveText(
      "Salen de Norte (propio): 3 → Entran a La Loma (alquilado, cabezas presentes)",
    );
    await cabeEnPantalla(page, "Revisar el cambio de potrero");
    await page.goto("./#");
    await tocarEnHoja(page, "Salir");
  });

  expect(errores, "Errores en la página").toEqual([]);
});

const colones = (n: number) => "₡" + n.toLocaleString("es-CR").replace(/\s/g, "\u00a0");

test("sacar de La Loma (alquilada por días) a un animal sin fecha de entrada: la entrada se anota y se cobran sus días", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  const app = page.locator("#app");
  const sub = app.locator(".top .sub");
  const vencido = (dias: string) =>
    page.locator(".pago-alq").filter({ hasText: "La Loma" }).filter({ hasText: dias });
  const ENERO = "días del 5 ene 2026 al 4 feb 2026",
    FEBRERO = "días del 5 feb 2026 al 4 mar 2026";

  await test.step("801 anotado el 1 ene en La Loma, sin su cambio de potrero (sin fecha de entrada)", async () => {
    await page.clock.setSystemTime(new Date("2026-01-01T09:00:00-06:00"));
    await agregarAnimal(page, { arete: "801", potrero: "La Loma" });
    await page.clock.setSystemTime(HOY);
    // Se borra el «Cambio de potrero» que hizo el formulario: queda en La Loma sin fecha de entrada.
    await app.locator('[data-act="ev-edit"]').click();
    await hoja(page).getByRole("button", { name: "Borrar este registro" }).click();
    await tocarEnHoja(page, "Borrar");
    await expect(app.locator('[data-act="ev-edit"]')).toHaveCount(0);
  });

  await test.step("La Loma por días: ₡9000, día 5, desde el 5 ene; Pendientes cobra ₡9000 y ₡9000", async () => {
    await irALista(page);
    await page.getByRole("link", { name: "Potreros" }).click();
    await app.locator('[data-v^="potrero-"]').filter({ hasText: "La Loma" }).click();
    const fp = page.locator("#fp");
    await fp.getByRole("radio", { name: "Alquilado", exact: true }).check();
    await fp.getByLabel("Tarifa por cabeza al mes (₡)").fill("9000");
    await fp.getByLabel("Día de pago").selectOption("5");
    await fp.getByRole("radio", { name: /^Por días/ }).check();
    await fp.getByLabel("Alquilado desde").fill("2026-01-05");
    await fp.getByRole("button", { name: "Guardar" }).click();
    // Ya vencieron 2 pagos: la app ofrece «Pagos al día hasta»; no se pagaron, se borra.
    await fp.getByLabel("Pagos al día hasta (opcional)").fill("");
    await fp.getByRole("button", { name: "Guardar" }).click();
    await expect(page).toHaveURL(/#potreros$/);
    await pestana(page, "Pendientes");
    await expect(vencido(ENERO).locator(".monto [aria-hidden]")).toHaveText(colones(9000));
    await expect(vencido(FEBRERO).locator(".monto [aria-hidden]")).toHaveText(colones(9000));
    await expect(vencido(ENERO)).toContainText(
      "sin fecha de entrada, se contó desde el 5 ene 2026",
    );
  });

  await test.step("Registrar a varios: 801 a «Sin potrero» el 1 mar; Revisar muestra la entrada", async () => {
    await irALista(page);
    await app.getByRole("link", { name: "Registrar a varios" }).click();
    await app.locator(".r-elegir[data-id]").first().check();
    await app.getByRole("button", { name: "Siguiente: qué registrar" }).first().click();
    await app.getByText("Cambio de potrero", { exact: true }).click();
    await app.getByLabel("A qué potrero van").selectOption({ label: "Sin potrero" });
    await page.locator("#r-fecha").fill("2026-03-01");
    await app.getByRole("button", { name: "Siguiente: revisar" }).click();
    await expect(sub).toHaveText("Paso 3 de 3: Revisar y guardar");
    const e = app.locator(".entradas-lote");
    await expect(e).toContainText("1 animal no tenía fecha de entrada a La Loma");
    await expect(e).toContainText("Entrada anotada al salir (no tenía fecha)");
    await expect(e.locator(".row")).toHaveText("Arete 801Entró a La Loma el 5 ene 2026");
    await cabeEnPantalla(page, "Revisar con la entrada que se anota");
    await app.getByRole("button", { name: "Guardar 1 cambio de potrero" }).click();
    await expect(mensaje(page)).toHaveText("Cambio de potrero de 1 animal a «Sin potrero»");
  });

  await test.step("Pendientes: ₡9000 (5 ene–4 feb) y ₡7714 (24 de 28 días); la ficha muestra la entrada", async () => {
    await pestana(page, "Pendientes");
    await expect(vencido(ENERO).locator(".monto [aria-hidden]")).toHaveText(colones(9000));
    // 9000 × 24 / 28 = 7714,29 → ₡7714.
    await expect(vencido(FEBRERO).locator(".monto [aria-hidden]")).toHaveText(colones(7714));
    await expect(vencido(ENERO)).not.toContainText("sin fecha de entrada");
    await abrirFicha(page, "801", "Arete 801");
    await expect(app).toContainText("Entrada anotada al salir (no tenía fecha)");
  });

  await test.step("deshacer: se borran la salida y la entrada; Pendientes vuelve a ₡9000 y ₡9000", async () => {
    await irALista(page);
    await app.getByRole("link", { name: "Registrar a varios" }).click();
    await app.getByRole("button", { name: "Deshacer ese registro en grupo" }).click();
    await expect(hoja(page)).toContainText("También se borra 1 entrada anotada al salir.");
    await tocarEnHoja(page, "Deshacer");
    await expect(mensaje(page)).toHaveText(
      "Se deshizo: 1 cambio de potrero borrado y 1 entrada anotada al salir, cada animal volvió a su potrero",
    );
    await pestana(page, "Pendientes");
    await expect(vencido(ENERO).locator(".monto [aria-hidden]")).toHaveText(colones(9000));
    await expect(vencido(FEBRERO).locator(".monto [aria-hidden]")).toHaveText(colones(9000));
    await expect(vencido(ENERO)).toContainText("sin fecha de entrada");
  });

  expect(errores, "Errores en la página").toEqual([]);
});
