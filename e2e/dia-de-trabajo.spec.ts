// Un día de trabajo en la finca, de punta a punta y con el dedo: agregar animales con foto, buscar
// por arete, registrar vacunas, pesos y cambios de potrero, recordatorios, Pendientes, vender un
// animal y volver a abrir la app. «Hoy» es el 10 de marzo de 2026 (ayudas.ts).
import { expect, test } from "@playwright/test";
import {
  abrirApp,
  abrirFicha,
  agregarAnimal,
  FOTO_1,
  hoja,
  HOY_YMD,
  irALista,
  llenarAnimal,
  mensaje,
  pestana,
  recordar,
  registrar,
  titulo,
  tocarEnHoja,
} from "./ayudas";

test("un día de trabajo: animales, registros, recordatorios, Pendientes y una venta", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  const lista = page.locator("#lista");
  const ficha = page.locator("#app");

  await test.step("primer uso: la lista vacía invita a agregar", async () => {
    await expect(lista.getByRole("heading", { name: "Todavía no hay animales" })).toBeVisible();
  });

  await test.step("agregar la vaca 101 con foto de la cámara", async () => {
    await agregarAnimal(
      page,
      {
        arete: "101",
        nombre: "Lola",
        sexo: "Hembra",
        raza: "Brahman",
        meses: "30",
        potrero: "Potrero norte",
      },
      [FOTO_1],
    );
    await expect(
      ficha.getByText("1 foto", { exact: true }),
      "Ficha 101: no dice «1 foto»",
    ).toBeVisible();
    // La foto pasó por el canvas de verdad: la miniatura se puede dibujar.
    const ancho = await page
      .locator("#heroimg")
      .evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth));
    expect(ancho, "Ficha 101: la miniatura no es una imagen válida").toBe(360);
    // Con potrero, el historial empieza con su «Cambio de potrero» de hoy (dice desde cuándo está ahí).
    await expect(ficha.getByText("1 registro", { exact: true })).toBeVisible();
    await expect(ficha.locator("[data-act=ev-edit]")).toHaveText(
      /Cambio de potrero.*10 mar.*→ Potrero norte/,
    );
  });

  await test.step("agregar la novilla 102 sin foto", async () => {
    await agregarAnimal(page, { arete: "102", nombre: "Canela", potrero: "Potrero norte" });
  });

  await test.step("un arete repetido en finca pide confirmar; Cancelar no guarda", async () => {
    await page.goto("./#nuevo");
    await llenarAnimal(page, { arete: "101" });
    await page.locator("#fa").getByRole("button", { name: "Guardar" }).click();
    await expect(
      hoja(page).getByRole("heading"),
      "Formulario: no avisó el arete repetido",
    ).toHaveText("Ya tienes otro animal en finca con el arete 101. ¿Guardar de todos modos?");
    await tocarEnHoja(page, "Cancelar");
    await expect(titulo(page)).toHaveText("Nuevo animal");
  });

  await test.step("la lista cuenta los animales y avisa que no hay respaldo", async () => {
    await page.goto("./#");
    await expect(page.locator("#contador")).toHaveText("2 animales en finca");
    await expect(page.getByText("Todavía no has hecho un respaldo.")).toBeVisible();
  });

  await test.step("«123» y «Buscar» con un solo resultado abren la ficha", async () => {
    const num = page.getByRole("button", { name: "123, teclado de números" });
    await num.click();
    await expect(num).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Buscar animal")).toHaveAttribute("inputmode", "numeric");
    await page.getByLabel("Buscar animal").fill("101");
    await page.getByLabel("Buscar animal").press("Enter");
    await expect(titulo(page), "Buscar 101 + Enter no abrió la ficha").toHaveText("Arete 101");
  });

  await test.step("vacuna con «repetir en 1 mes», peso y cambio de potrero en la 101", async () => {
    await registrar(page, { tipo: "Vacuna", detalle: "Aftosa 2 ml", repetir: "1 mes" });
    await expect(mensaje(page)).toHaveText("Guardado");
    await registrar(page, { tipo: "Peso", peso: "350.5" });
    await registrar(page, { tipo: "Cambio de potrero", potrero: "Potrero sur" });
    // El cambio automático de cuando se agregó, más estos tres.
    await expect(ficha.getByText("4 registros")).toBeVisible();
    const datos = ficha.locator("dl");
    await expect(
      datos.locator("dt:has-text('Último peso') + dd"),
      "Ficha 101: último peso",
    ).toContainText("350.5 kg");
    await expect(
      datos.locator("dt:has-text('Potrero') + dd").first(),
      "Ficha 101: el potrero no siguió al cambio",
    ).toHaveText("Potrero sur");
    await expect(
      ficha.getByRole("button", { name: /Marcar como hecho: Vacuna: Aftosa 2 ml \(repetir\)/ }),
      "Ficha 101: falta el recordatorio de repetir",
    ).toBeVisible();
  });

  await test.step("en la 102, «Usados antes» repite el producto de la vacuna", async () => {
    await abrirFicha(page, "102", "Arete 102");
    await registrar(page, { tipo: "Vacuna", usadoAntes: "Aftosa 2 ml" });
    await expect(
      ficha.locator(".row .tx").first(),
      "Ficha 102: el detalle no se llenó con «Usados antes»",
    ).toHaveText("Aftosa 2 ml");
  });

  await test.step("recordatorios para la 102: uno vencido y otro para hoy", async () => {
    await recordar(page, "Desparasitar");
    await ficha
      .getByRole("button", { name: /Desparasitar/ })
      .last()
      .click();
    await hoja(page).getByLabel("Fecha").fill("2026-03-08");
    await tocarEnHoja(page, "Guardar");
    await recordar(page, "Revisar ombligo");
    await ficha
      .getByRole("button", { name: /Revisar ombligo/ })
      .last()
      .click();
    await hoja(page).getByLabel("Fecha").fill(HOY_YMD);
    await tocarEnHoja(page, "Guardar");
    await expect(ficha.getByText("Vencido hace 2 días")).toBeVisible();
  });

  await test.step("el filtro de potrero muestra solo los de ese potrero", async () => {
    await irALista(page);
    const filtro = page.getByLabel("Filtrar por potrero");
    await filtro.selectOption("Potrero sur");
    await expect(lista.getByRole("link"), "Filtro «Potrero sur»").toHaveText([/Arete 101/]);
    await filtro.selectOption("Potrero norte");
    await expect(lista.getByRole("link"), "Filtro «Potrero norte»").toHaveText([/Arete 102/]);
    await filtro.selectOption("");
  });

  await test.step("Pendientes agrupa por fecha y marcar hecho lo quita", async () => {
    await expect(
      page.locator("#tabs .dot"),
      "La pestaña Pendientes no cuenta los de hoy y vencidos",
    ).toContainText("2");
    await pestana(page, "Pendientes");
    const grupo = (n: string) =>
      page.locator("h2.grp", { hasText: n }).locator("xpath=following-sibling::div[1]");
    await expect(grupo("Vencidos")).toContainText("Desparasitar");
    await expect(grupo("Hoy")).toContainText("Revisar ombligo");
    await expect(grupo("Más adelante")).toContainText("Vacuna: Aftosa 2 ml (repetir)");
    await page.getByRole("button", { name: "Marcar como hecho: Revisar ombligo" }).click();
    await expect(mensaje(page)).toHaveText("Hecho");
    await expect(
      page.getByText("Revisar ombligo"),
      "Pendientes: el recordatorio hecho sigue a la vista",
    ).toHaveCount(0);
  });

  await test.step("vender la 102: sale de la lista en finca y de Pendientes", async () => {
    await abrirFicha(page, "102", "Arete 102");
    await ficha.locator(".acts-ficha").getByRole("button", { name: "Editar" }).click();
    await llenarAnimal(page, { estado: "Vendido", estadoNota: "Don Juan, ₡450 000" });
    await expect(
      page.getByLabel("Fecha de salida"),
      "Al vender, la fecha de salida no se llenó con hoy",
    ).toHaveValue(HOY_YMD);
    await page.locator("#fa").getByRole("button", { name: "Guardar" }).click();
    await expect(ficha.locator(".pill.st")).toHaveText("Vendido");
    await irALista(page);
    await expect(lista.getByRole("link")).toHaveText([/Arete 101/]);
    await page.getByRole("button", { name: "Vendidos" }).click();
    await expect(lista.getByRole("link")).toHaveText([/Arete 102.*Vendido/]);
    await pestana(page, "Pendientes");
    await expect(
      page.getByText("Desparasitar"),
      "Pendientes: sigue un recordatorio de un animal vendido",
    ).toHaveCount(0);
  });

  await test.step("al volver a abrir la app, todo sigue ahí", async () => {
    await page.reload();
    await abrirFicha(page, "101", "Arete 101");
    await expect(ficha.getByText("4 registros")).toBeVisible();
    await expect(ficha.getByText("1 foto", { exact: true })).toBeVisible();
  });

  expect(errores, "Errores de JavaScript en la página").toEqual([]);
});

test("eliminar un animal pide confirmar; Cancelar lo deja y Eliminar lo borra con todo lo suyo", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  await agregarAnimal(page, { arete: "300" }, [FOTO_1]);
  await registrar(page, { tipo: "Nota", detalle: "Cojea" });
  const borrar = page.getByRole("button", { name: "Eliminar este animal" });
  await borrar.click();
  await expect(hoja(page).getByRole("heading")).toHaveText(
    "¿Eliminar este animal con todas sus fotos y registros?",
  );
  await tocarEnHoja(page, "Cancelar");
  await expect(titulo(page)).toHaveText("Arete 300");
  await borrar.click();
  await tocarEnHoja(page, "Eliminar");
  await expect(mensaje(page)).toHaveText("Animal eliminado");
  await expect(
    page.locator("#lista").getByRole("heading", { name: "Todavía no hay animales" }),
  ).toBeVisible();
  expect(errores, "Errores de JavaScript en la página").toEqual([]);
});

test("una palabra más larga que la pantalla no ensancha ninguna pantalla", async ({ page }) => {
  // Un código de lote o un enlace pegado: sin espacios por donde cortar la línea.
  const largo = "LoteSENASA-2026-0001-ABCDEFGHIJKLMNOPQRSTUVWXYZ-0123456789";
  await abrirApp(page);
  const ancho = page.viewportSize()!.width;
  const revisarAncho = async (pantalla: string) =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `[${pantalla}] la página quedó más ancha que la pantalla`,
    ).toBeLessThanOrEqual(ancho);
  await agregarAnimal(page, {
    arete: largo,
    nombre: largo,
    areteOficial: largo,
    raza: largo,
    madre: largo,
    padre: largo,
    potrero: largo,
    notas: largo,
  });
  await registrar(page, { tipo: "Cambio de potrero", potrero: largo + "2", detalle: largo });
  await recordar(page, largo);
  await revisarAncho("ficha");
  await page.locator(".acts-ficha").getByRole("button", { name: "Registrar" }).click();
  await revisarAncho("hoja de registro");
  await tocarEnHoja(page, "Cancelar");
  await irALista(page);
  await revisarAncho("lista");
  await pestana(page, "Pendientes");
  // Se mide Pendientes, no la lista: primero que esté dibujada.
  await expect(titulo(page)).toHaveText("Pendientes");
  await revisarAncho("Pendientes");
});
