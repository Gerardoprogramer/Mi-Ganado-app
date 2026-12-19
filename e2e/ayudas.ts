// Ayudas de las pruebas de extremo a extremo: abrir la app con una fecha fija, llenar el formulario
// de animal, registrar, recordar, elegir fotos y descargar o elegir un respaldo, como lo haría el
// ganadero con el dedo. Los mensajes de fallo dicen la pantalla, el campo y lo que se esperaba.
import { expect, type Download, type Page } from "@playwright/test";

// El proyecto no trae los tipos de Node: solo lo que se usa aquí (Buffer existe en Node).
declare const Buffer: { from(datos: Uint8Array): Uint8Array };

/** «Hoy» en todas las pruebas: martes 10 de marzo de 2026, 9 a. m. en Costa Rica. */
export const HOY = new Date("2026-03-10T09:00:00-06:00");
export const HOY_YMD = "2026-03-10";

export const FOTO_1 = "e2e/fixtures/vaca-1.jpg";
export const FOTO_2 = "e2e/fixtures/vaca-2.jpg";

export interface DatosAnimal {
  arete?: string;
  nombre?: string;
  areteOficial?: string;
  sexo?: "Hembra" | "Macho";
  raza?: string;
  nacimiento?: string;
  meses?: string;
  madre?: string;
  padre?: string;
  potrero?: string;
  origen?: "Sin indicar" | "Nacido en finca" | "Comprado";
  precioCompra?: string;
  fechaCompra?: string;
  estado?: "En finca" | "Vendido" | "Muerto";
  estadoFecha?: string;
  estadoNota?: string;
  notas?: string;
}
/** Etiqueta en pantalla de cada campo del formulario de animal. */
export const CAMPOS_ANIMAL: Record<keyof DatosAnimal, string> = {
  arete: "Arete",
  nombre: "Nombre",
  areteOficial: "Arete oficial de trazabilidad",
  sexo: "Sexo",
  raza: "Raza",
  nacimiento: "Fecha de nacimiento",
  meses: "o edad aprox. (meses)",
  madre: "Arete de la madre",
  padre: "Padre / toro",
  potrero: "Potrero actual",
  origen: "Origen",
  precioCompra: "Precio de compra (₡, opcional)",
  fechaCompra: "Fecha de compra",
  estado: "Estado",
  estadoFecha: "Fecha de salida",
  estadoNota: "Detalle",
  notas: "Notas",
};

/**
 * Abre la app en un celular nuevo, con la fecha de HOY. Sin hoja de compartir (navigator.share), el
 * respaldo se descarga: así la prueba recibe el archivo. Los errores de la página hacen fallar la prueba.
 */
export async function abrirApp(page: Page, opciones: { compartir?: boolean } = {}) {
  await sinUpgradeEnWebKit(page);
  await page.clock.install({ time: HOY });
  if (!opciones.compartir)
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "share", { value: undefined, configurable: true });
      Object.defineProperty(Navigator.prototype, "canShare", {
        value: undefined,
        configurable: true,
      });
    });
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto("./");
  await expect(
    page.getByRole("heading", { level: 1, name: "Mi Ganado" }),
    "La app no abrió la lista del hato",
  ).toBeVisible();
  return errores;
}

/**
 * La CSP lleva `upgrade-insecure-requests`. WebKit lo aplica también a http://localhost (Chromium no):
 * pide el JS y el CSS por https al servidor de prueba, que no tiene HTTPS, y la app no arranca.
 * Solo en WebKit, se quita esa directiva del index.html que llega al navegador. El resto de la CSP queda
 * igual. En el sitio publicado (todo por HTTPS) esa directiva no cambia nada.
 */
export async function sinUpgradeEnWebKit(page: Page) {
  if (page.context().browser()?.browserType().name() !== "webkit") return;
  await page.route(
    (r) => r.pathname.endsWith("/") || r.pathname.endsWith("/index.html"),
    async (route) => {
      const r = await route.fetch();
      const html = (await r.text()).replace(/;\s*upgrade-insecure-requests/, "");
      await route.fulfill({ response: r, body: html });
    },
  );
}

/** Título de la pantalla (h1). */
export const titulo = (page: Page) => page.locator("#app h1");
/** La hoja inferior de arriba (registro, recordatorio, pregunta…). */
export const hoja = (page: Page) => page.locator(".overlay .sheet").last();
/** El mensaje breve de abajo. */
export const mensaje = (page: Page) => page.locator("#toast");

/** Va a una pestaña de abajo. */
export async function pestana(
  page: Page,
  nombre: "Mi hato" | "Pendientes" | "Cuentas" | "Respaldo",
) {
  // Mientras un campo tiene el foco (teclado abierto) las pestañas se esconden: se cierra el teclado.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  // La ficha y el formulario no tienen pestañas: se vuelve a la lista, como con el botón ‹.
  if (await page.locator("#tabs").isHidden()) await page.goto("./#");
  await page.locator("#tabs").getByRole("link", { name: nombre }).click();
}

/** Llena el formulario de animal (nuevo o editar) con `d`. */
export async function llenarAnimal(page: Page, d: DatosAnimal) {
  const form = page.locator("#fa");
  for (const [k, v] of Object.entries(d) as [keyof DatosAnimal, string][]) {
    if (v === undefined) continue;
    const campo = form.getByLabel(CAMPOS_ANIMAL[k], { exact: true });
    if (k === "sexo" || k === "estado" || k === "origen") await campo.selectOption({ label: v });
    else await campo.fill(v);
  }
}

/**
 * Agrega un animal desde el botón + de la lista, con fotos opcionales de la cámara, y espera su ficha.
 * `revisarTitulo: false` deja el título para después (las pruebas de inyección revisan antes qué se ejecutó).
 */
export async function agregarAnimal(
  page: Page,
  d: DatosAnimal,
  fotos: string[] = [],
  { revisarTitulo = true } = {},
) {
  await page.goto("./#");
  await page.getByRole("link", { name: "Agregar animal" }).first().click();
  await expect(titulo(page)).toHaveText("Nuevo animal");
  for (const f of fotos) {
    await elegirArchivos(page, () => page.getByRole("button", { name: "Tomar foto" }).click(), [f]);
    await expect(
      page.locator("#draftph img"),
      "Formulario nuevo: la foto no se agregó al borrador",
    ).toHaveCount(fotos.indexOf(f) + 1);
  }
  await llenarAnimal(page, d);
  await page.locator("#fa").getByRole("button", { name: "Guardar" }).click();
  // Si el arete se repite, la app pregunta; quien llama decide.
  if (await page.locator(".overlay").count()) return;
  await expect(page, "Formulario: al guardar no se abrió la ficha del animal").toHaveURL(
    /#animal-/,
  );
  if (revisarTitulo)
    await expect(titulo(page), "Ficha nueva: el título no es el del animal").toHaveText(
      d.arete ? "Arete " + d.arete : d.nombre || "Sin identificar",
    );
}

/** Vuelve a la lista del hato con la búsqueda vacía (la app recuerda lo último buscado). */
export async function irALista(page: Page) {
  await page.goto("./#");
  await page.getByLabel("Buscar animal").fill("");
}

/** Abre la ficha de un animal desde la lista, buscándolo. */
export async function abrirFicha(page: Page, buscar: string, tituloFicha: string) {
  await page.goto("./#");
  await page.getByLabel("Buscar animal").fill(buscar);
  await page.locator("#lista").getByRole("link").filter({ hasText: tituloFicha }).first().click();
  await expect(titulo(page)).toHaveText(tituloFicha);
}

/** Toca algo que abre el selector de archivos (cámara, galería, restaurar) y elige `archivos`. */
export async function elegirArchivos(
  page: Page,
  tocar: () => Promise<unknown>,
  archivos: (string | { name: string; mimeType: string; buffer: Uint8Array })[],
) {
  const [selector] = await Promise.all([page.waitForEvent("filechooser"), tocar()]);
  await selector.setFiles(archivos as Parameters<typeof selector.setFiles>[0]);
}

/** Un archivo en memoria para el selector (respaldos armados en la prueba). */
export const archivoEnMemoria = async (
  nombre: string,
  datos: Blob | Uint8Array | string,
  mimeType = "application/zip",
) => ({
  name: nombre,
  mimeType,
  buffer: Buffer.from(
    typeof datos === "string"
      ? new TextEncoder().encode(datos)
      : datos instanceof Uint8Array
        ? datos
        : new Uint8Array(await datos.arrayBuffer()),
  ),
});

export interface Registro {
  tipo: string;
  fecha?: string;
  detalle?: string;
  peso?: string;
  potrero?: string;
  repetir?: string;
  usadoAntes?: string;
}
/** Desde la ficha: Registrar, llenar la hoja y Guardar. */
export async function registrar(page: Page, r: Registro) {
  await page.locator(".acts-ficha").getByRole("button", { name: "Registrar" }).click();
  const h = hoja(page);
  await expect(h.getByRole("heading", { name: "Nuevo registro" })).toBeVisible();
  await h.getByLabel("Tipo").selectOption({ label: r.tipo });
  if (r.fecha) await h.getByLabel("Fecha").fill(r.fecha);
  if (r.peso !== undefined) await h.getByLabel("Peso (kg)").fill(r.peso);
  if (r.potrero !== undefined) await h.getByLabel("Nuevo potrero").fill(r.potrero);
  if (r.usadoAntes)
    await h
      .getByRole("group", { name: "Usados antes" })
      .getByRole("button", { name: r.usadoAntes, exact: true })
      .click();
  if (r.detalle !== undefined) await h.getByLabel("Detalle").fill(r.detalle);
  if (r.repetir)
    await h
      .getByRole("group", { name: "Repetir en" })
      .getByRole("button", { name: r.repetir })
      .click();
  await h.getByRole("button", { name: "Guardar" }).click();
  await expect(page.locator(".overlay"), "La hoja de registro no se cerró al guardar").toHaveCount(
    0,
  );
}

/** Desde la ficha: Recordar, escribir qué hacer y Guardar. */
export async function recordar(page: Page, texto: string, atajo?: string) {
  await page.locator(".acts-ficha").getByRole("button", { name: "Recordar" }).click();
  const h = hoja(page);
  await h.getByLabel("¿Qué hay que hacer?").fill(texto);
  if (atajo) await h.getByRole("button", { name: atajo, exact: true }).click();
  await h.getByRole("button", { name: "Guardar" }).click();
  await expect(
    page.locator(".overlay"),
    "La hoja de recordatorio no se cerró al guardar",
  ).toHaveCount(0);
}

/** Pestaña Respaldo: Preparar y Descargar. Devuelve el archivo descargado. */
export async function descargarRespaldo(page: Page): Promise<Download> {
  await pestana(page, "Respaldo");
  await page.getByRole("button", { name: "Preparar respaldo" }).click();
  await expect(page.locator(".bk-listo"), "Respaldo: no dijo «Respaldo listo»").toBeVisible();
  const [descarga] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Guardar / compartir archivo" }).click(),
  ]);
  return descarga;
}

/** Pestaña Respaldo: elegir un archivo para restaurar. */
export async function elegirRespaldo(
  page: Page,
  archivo: Parameters<typeof elegirArchivos>[2][number],
) {
  await pestana(page, "Respaldo");
  await elegirArchivos(
    page,
    () => page.getByRole("button", { name: "Elegir archivo de respaldo" }).click(),
    [archivo],
  );
}

/** Toca el botón con ese nombre en la hoja de arriba. */
export const tocarEnHoja = (page: Page, nombre: string) =>
  hoja(page).getByRole("button", { name: nombre, exact: true }).click();

/** Un gasto o un ingreso para anotar en Cuentas. */
export interface Movimiento {
  tipo: "gasto" | "ingreso";
  monto: string;
  /** Categoría que ya existe (se toca su botón)… */
  categoria?: string;
  /** …o una nueva, que se agrega desde la hoja. */
  categoriaNueva?: string;
  detalle?: string;
  /** «YYYY-MM-DD»; si falta, queda hoy. */
  fecha?: string;
}
/** Anota un gasto o un ingreso desde la pestaña Cuentas, con el dedo. */
export async function anotar(page: Page, m: Movimiento) {
  await pestana(page, "Cuentas");
  await page.getByRole("button", { name: m.tipo === "gasto" ? "+ Gasto" : "+ Ingreso" }).click();
  const h = hoja(page);
  await h.getByLabel("Monto en colones").fill(m.monto);
  if (m.categoriaNueva) {
    await h.getByRole("button", { name: "+ Agregar categoría" }).click();
    await h.getByLabel("Nombre de la categoría nueva").fill(m.categoriaNueva);
    await h.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect(h.getByRole("radio", { name: m.categoriaNueva, exact: true })).toBeChecked();
  } else await h.getByRole("radio", { name: m.categoria, exact: true }).check();
  if (m.detalle) await h.getByLabel("Detalle (opcional)").fill(m.detalle);
  if (m.fecha) await h.getByLabel("Fecha", { exact: true }).fill(m.fecha);
  await h.getByRole("button", { name: "Guardar" }).click();
  await expect(page.locator(".overlay")).toHaveCount(0);
}
