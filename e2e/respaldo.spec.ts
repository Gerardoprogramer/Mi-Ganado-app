// Pasar los datos a otro celular con el respaldo: crearlo y descargarlo en uno, restaurarlo en otro
// (un contexto nuevo del navegador, con su base vacía), y Combinar o Reemplazar encima de datos.
import { expect, test, type Page } from "@playwright/test";
import {
  abrirApp,
  abrirFicha,
  agregarAnimal,
  descargarRespaldo,
  elegirRespaldo,
  FOTO_1,
  hoja,
  irALista,
  mensaje,
  recordar,
  registrar,
  tocarEnHoja,
} from "./ayudas";

/** Animales que muestra la lista (pestaña Todos), por su título. */
async function animalesEnLista(page: Page) {
  await irALista(page);
  await page.getByRole("button", { name: "Todos" }).click();
  return page.locator("#lista .card .t").allTextContents();
}

test("respaldo: se crea en un celular y se restaura en otro; Combinar y Reemplazar", async ({
  page,
  browser,
}, info) => {
  const erroresA = await abrirApp(page);
  let archivo = "";

  await test.step("celular A: datos con foto, registro y recordatorio, y el respaldo", async () => {
    await agregarAnimal(page, { arete: "401", nombre: "Mora", potrero: "La quebrada" }, [FOTO_1]);
    await registrar(page, { tipo: "Peso", peso: "412" });
    await recordar(page, "Vacuna de brucelosis");
    await agregarAnimal(page, { arete: "402" });
    const descarga = await descargarRespaldo(page);
    expect(descarga.suggestedFilename(), "Respaldo: nombre del archivo").toBe(
      "mi-ganado-respaldo-2026-03-10.ganado",
    );
    archivo = (await descarga.path())!;
    await expect(page.locator("#lastbk")).toContainText("Último respaldo: hoy.");
    await irALista(page);
    await expect(
      page.getByText("Todavía no has hecho un respaldo."),
      "La lista sigue pidiendo un respaldo",
    ).toHaveCount(0);
  });

  // Otro celular: un contexto nuevo con la misma pantalla, sin nada guardado.
  const otro = await browser.newContext({ ...info.project.use, baseURL: info.project.use.baseURL });
  const b = await otro.newPage();
  const erroresB = await abrirApp(b);

  await test.step("celular B (vacío): restaurar sin preguntas y queda igual", async () => {
    await elegirRespaldo(b, archivo);
    await expect(hoja(b), "Restaurar: la hoja no dice qué trae el archivo").toContainText(
      "2 animales y 1 foto. Respaldo del",
    );
    await tocarEnHoja(b, "Reemplazar todo lo que hay ahora");
    await expect(mensaje(b)).toHaveText("Respaldo restaurado");
    expect(await animalesEnLista(b)).toEqual(["Arete 401", "Arete 402"]);
    await abrirFicha(b, "401", "Arete 401");
    await expect(
      b.locator("#app").getByText("1 foto", { exact: true }),
      "Ficha 401 restaurada: falta la foto",
    ).toBeVisible();
    await expect(b.locator("dl"), "Ficha 401 restaurada: faltan datos").toContainText(
      "La quebrada",
    );
    await expect(b.locator("dl")).toContainText("412 kg");
    await expect(
      b.getByRole("button", { name: "Marcar como hecho: Vacuna de brucelosis" }),
    ).toBeVisible();
    // La foto restaurada se recodificó y se puede dibujar.
    const ancho = await b
      .locator("#heroimg")
      .evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth));
    expect(ancho, "Ficha 401 restaurada: la miniatura no es una imagen válida").toBe(360);
  });

  await test.step("celular B con un animal propio: Combinar avisa lo repetido y lo conserva", async () => {
    await agregarAnimal(b, { arete: "999" });
    await elegirRespaldo(b, archivo);
    await tocarEnHoja(b, "Combinar con lo que ya tengo");
    await expect(
      hoja(b).getByRole("heading"),
      "Combinar: no avisó los registros repetidos",
    ).toHaveText(/^Se van a reemplazar \d+ registros de este celular/);
    await tocarEnHoja(b, "Combinar");
    await expect(mensaje(b)).toHaveText("Respaldo restaurado");
    expect(await animalesEnLista(b)).toEqual(["Arete 401", "Arete 402", "Arete 999"]);
  });

  await test.step("Reemplazar con datos pide guardar antes; «Reemplazar sin guardar» deja solo el archivo", async () => {
    await elegirRespaldo(b, archivo);
    await tocarEnHoja(b, "Reemplazar todo lo que hay ahora");
    await expect(hoja(b).getByRole("heading")).toHaveText("¿Guardar primero un respaldo?");
    await expect(hoja(b)).toContainText("3 animales y 1 foto");
    await tocarEnHoja(b, "Reemplazar sin guardar");
    await expect(mensaje(b)).toHaveText("Respaldo restaurado");
    expect(await animalesEnLista(b)).toEqual(["Arete 401", "Arete 402"]);
  });

  await otro.close();
  expect(erroresA, "Errores de JavaScript en el celular A").toEqual([]);
  expect(erroresB, "Errores de JavaScript en el celular B").toEqual([]);
});

test("un archivo que no es respaldo: mensaje claro y no cambia nada", async ({ page }) => {
  await abrirApp(page);
  await agregarAnimal(page, { arete: "500" });
  await elegirRespaldo(page, "e2e/fixtures/vaca-1.jpg");
  await expect(hoja(page), "Restaurar una foto: no dijo que no es un respaldo").toContainText(
    "Ese archivo no es un respaldo de Mi Ganado.",
  );
  await tocarEnHoja(page, "Entendido");
  expect(await animalesEnLista(page)).toEqual(["Arete 500"]);
});

test("un respaldo .zip de antes (el formato de siempre, con su nombre viejo) se restaura", async ({
  page,
}) => {
  const errores = await abrirApp(page);
  // El respaldo congelado de las pruebas: así eran los .zip antes de llamarse .ganado.
  await elegirRespaldo(page, "tests/fixtures/respaldo-v2.zip");
  await expect(hoja(page), "No leyó el .zip viejo").toContainText(
    "3 animales y 3 fotos. Respaldo del",
  );
  await tocarEnHoja(page, "Reemplazar todo lo que hay ahora");
  await expect(mensaje(page)).toHaveText("Respaldo restaurado");
  expect(await animalesEnLista(page)).toEqual(["Arete 55", "Arete 1234", "Pinta"]);
  // Y el respaldo que se hace ahora con esos datos ya es .ganado.
  const descarga = await descargarRespaldo(page);
  expect(descarga.suggestedFilename()).toBe("mi-ganado-respaldo-2026-03-10.ganado");
  expect(errores, "Errores de JavaScript").toEqual([]);
});
