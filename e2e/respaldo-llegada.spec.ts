// Un respaldo válido que llega a un Android por WhatsApp, Drive o Descargas: con otro nombre, sin
// extensión o con otro tipo, debe abrir igual (la app mira los bytes, no el nombre). Y si el archivo
// cambia después de elegirlo, Chrome no lo deja leer: la app debe decir eso (SIN-LECTURA), no que
// el respaldo está dañado. Si se borra, Chrome dice que pesa 0 bytes (VACIO, que nombra ese caso). El archivo es uno de verdad en disco, no un error
// fingido en JavaScript.
import { expect, test, type Page } from "@playwright/test";
import {
  abrirApp,
  agregarAnimal,
  descargarRespaldo,
  FOTO_1,
  hoja,
  irALista,
  mensaje,
  pestana,
  tocarEnHoja,
} from "./ayudas";

/** Solo en el proyecto android (Chrome con pantalla de Pixel 7). */
const soloAndroid = (proyecto: string) =>
  test.skip(proyecto !== "android", "Se prueba en el proyecto android (Pixel 7)");

/** Celular A: un animal con foto y su respaldo descargado. Devuelve la descarga y los errores de la página. */
async function respaldoDeA(page: Page) {
  const errores = await abrirApp(page);
  await agregarAnimal(page, { arete: "501", nombre: "Canela" }, [FOTO_1]);
  return { descarga: await descargarRespaldo(page), errores };
}

/**
 * Elige `ruta` en un campo de archivo aparte (Chrome guarda una referencia al archivo en disco, como
 * con el selector del celular). Después de `antes()`, le pasa a «Elegir archivo de respaldo» ese
 * archivo con `nombre` y `tipo` (o el mismo File, si no se dan): así llega como desde WhatsApp.
 */
async function elegir(
  page: Page,
  ruta: string,
  { nombre, tipo, antes }: { nombre?: string; tipo?: string; antes?: () => Promise<unknown> } = {},
) {
  await pestana(page, "Respaldo");
  await page.evaluate(() => {
    const aux = document.createElement("input");
    aux.type = "file";
    aux.id = "aux-prueba";
    aux.hidden = true;
    document.body.append(aux);
  });
  await page.setInputFiles("#aux-prueba", ruta);
  await antes?.();
  await page.evaluate(
    ([nombre, tipo]) => {
      const aux = document.querySelector<HTMLInputElement>("#aux-prueba")!;
      const f = aux.files![0];
      const dt = new DataTransfer();
      dt.items.add(nombre === null ? f : new File([f], nombre, { type: tipo ?? "" }));
      const i = document.querySelector<HTMLInputElement>("#inRestore")!;
      i.files = dt.files;
      i.dispatchEvent(new Event("change"));
      aux.remove();
    },
    [nombre ?? null, tipo ?? null] as const,
  );
}

test("un ZIP válido abre con cualquier nombre o tipo con que llegue", async ({
  page,
  browser,
}, info) => {
  soloAndroid(info.project.name);
  const { descarga } = await respaldoDeA(page);
  const ruta = info.outputPath("respaldo.ganado");
  await descarga.saveAs(ruta);

  const otro = await browser.newContext({ ...info.project.use, baseURL: info.project.use.baseURL });
  const b = await otro.newPage();
  const errores = await abrirApp(b);
  const casos: [string, string][] = [
    ["mi-ganado-respaldo-2026-03-10.ganado", "application/octet-stream"],
    ["mi-ganado-respaldo-2026-03-10(1).ganado", ""],
    ["mi-ganado-respaldo-2026-03-10.ganado.zip", "application/zip"],
    ["mi-ganado-respaldo-2026-03-10.zip", "application/zip"],
    ["mi-ganado-respaldo-2026-03-10(1).zip", "application/zip"],
    ["respaldo(1).zip", "application/octet-stream"],
    ["mi-ganado-respaldo-2026-03-10.zip.bin", "application/octet-stream"],
    ["respaldo.zip", "application/x-zip-compressed"],
    ["DOC-20260310-WA0003", ""],
  ];
  for (const [nombre, tipo] of casos) {
    await elegir(b, ruta, { nombre, tipo });
    await expect(
      hoja(b),
      `«${nombre}» (${tipo || "sin tipo"}): no abrió la hoja de restaurar`,
    ).toContainText("1 animal y 1 foto. Respaldo del");
    await tocarEnHoja(b, "Cancelar");
  }
  // El más raro, de punta a punta: sin extensión y sin tipo, se restaura con la foto.
  await elegir(b, ruta, { nombre: "DOC-20260310-WA0003", tipo: "" });
  await tocarEnHoja(b, "Reemplazar todo lo que hay ahora");
  await expect(mensaje(b)).toHaveText("Respaldo restaurado");
  await irALista(b);
  await expect(b.locator("#lista .card .t")).toHaveText(["Arete 501"]);
  await expect(b.locator("#lista .card img")).toHaveCount(1);
  await otro.close();
  expect(errores, "Errores de JavaScript").toEqual([]);
});

async function noSePudoLeer(page: Page, caso: string) {
  await expect(hoja(page), caso + ": no dijo que no se pudo leer").toContainText(
    "No se pudo leer el archivo.",
  );
  await expect(hoja(page)).toContainText("No se cambió nada. Código: SIN-LECTURA.");
  await expect(hoja(page), caso + ": lo llamó dañado").not.toContainText("dañado");
  await tocarEnHoja(page, "Entendido");
}

test("si el archivo cambia o se borra después de elegirlo: nunca «dañado»", async ({
  page,
}, info) => {
  soloAndroid(info.project.name);
  const { descarga, errores } = await respaldoDeA(page);
  await agregarAnimal(page, { arete: "502" });
  const otra = await descargarRespaldo(page);

  // Reemplazado por otro archivo (otro tamaño) después de elegirlo.
  const cambiado = info.outputPath("cambiado.zip");
  await descarga.saveAs(cambiado);
  await elegir(page, cambiado, { antes: () => otra.saveAs(cambiado) });
  await noSePudoLeer(page, "Archivo reemplazado después de elegirlo");

  // Borrado del disco (por ejemplo, WhatsApp limpió sus documentos). Chrome no da error al leerlo:
  // dice que pesa 0 bytes. El mensaje cubre los dos casos y no habla de daño.
  await elegir(page, await descarga.path(), { antes: () => descarga.delete() });
  await expect(hoja(page)).toContainText(
    "El archivo está vacío (0 bytes) o ya no está donde lo elegiste.",
  );
  await expect(hoja(page)).toContainText("No se cambió nada. Código: VACIO.");
  await expect(hoja(page)).not.toContainText("dañado");
  await tocarEnHoja(page, "Entendido");

  // Los datos del celular no cambiaron.
  await irALista(page);
  await expect(page.locator("#lista .card .t")).toHaveText(["Arete 501", "Arete 502"]);
  expect(errores, "Errores de JavaScript").toEqual([]);
});
