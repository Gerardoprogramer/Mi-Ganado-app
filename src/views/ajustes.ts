import { diasDesde } from "../lib/dates";
import { $, esc } from "../lib/dom";
import { nombreRespaldo } from "../backup/export";
import { S, ui } from "../state";
import { entornoActual, instaladaIOS, type Entorno } from "../lib/plataforma";
import { avisoPestanaHTML } from "./list";
import { getOne } from "../db/idb";
import { contarHuerfanos, totalHuerfanos, type Huerfanos } from "../db/huerfanos";
import { listaSinInternet } from "../pwa";
import { plural } from "../lib/text";

/** En la app instalada en iOS, borrar el ícono borra los datos: se avisa en Respaldo. */
export const avisoIconoHTML = (e: Entorno) =>
  instaladaIOS(e)
    ? '<p class="aviso-fijo">Si borras el ícono de Mi Ganado, se borran tus datos. Haz un respaldo antes.</p>'
    : "";
/** El respaldo lleva gastos e ingresos: se avisa en Respaldo y junto al botón de compartir. */
export const AVISO_CUENTAS = "El respaldo incluye tus cuentas: guárdalo en un lugar privado.";
const hayCuentas = () =>
  S.movimientos.length > 0 ||
  S.categorias.length > 0 ||
  S.ventas.length > 0 ||
  S.pagosAlquiler.length > 0;
export const avisoCuentasHTML = (hay = hayCuentas()) =>
  hay ? '<p class="persist-txt aviso-cuentas">' + AVISO_CUENTAS + "</p>" : "";
export function viewAjustes() {
  const e = entornoActual(),
    standalone = e.standalone;
  const d = S.lastBackup ? diasDesde(S.lastBackup) : null;
  return (
    '<header class="top"><div class="grow"><h1>Respaldo</h1><div class="sub">Tu información vive en este celular</div></div></header>' +
    avisoPestanaHTML(e, S.animals.length > 0, false) +
    '<section class="card panel"><h2>Guardar respaldo</h2>' +
    avisoIconoHTML(e) +
    '<p id="lastbk">' +
    (d === null
      ? "Todavía no has hecho ningún respaldo."
      : "Último respaldo: " + (d === 0 ? "hoy" : d === 1 ? "ayer" : "hace " + d + " días") + ".") +
    " Crea un archivo con todos tus animales, fotos y cuentas (" +
    esc(nombreRespaldo()) +
    ") para guardarlo en Archivos, iCloud o Drive.</p>" +
    avisoCuentasHTML() +
    '<button class="btn primary block" data-act="bk-prepare">Preparar respaldo</button><div id="bkout">' +
    (ui.bk ? respaldoListoHTML(ui.bk) : "") +
    "</div></section>" +
    '<section class="card panel"><h2>Restaurar</h2><p>Carga un archivo de respaldo para recuperar tu información, por ejemplo si cambias de celular. Sirven el .ganado y los .zip o .json de antes.</p><button class="btn block" data-act="restore">Elegir archivo de respaldo</button></section>' +
    (standalone ? "" : instalarHTML()) +
    '<section class="card panel"><h2>Almacenamiento</h2><p id="stor">Calculando…</p><div id="sin-internet"></div><div id="persist"></div><div id="sueltos"></div></section>' +
    '<section class="card panel"><h2>Borrar todo</h2><p>Elimina todos los animales, fotos, registros y cuentas de este celular. Haz un respaldo antes.</p><button class="btn danger block" data-act="wipe">Borrar todos los datos</button></section>'
  );
}
/** Respaldo ya preparado: tamaño y botones para guardarlo. Sigue aquí si se salió de Respaldo mientras se preparaba. */
export const respaldoListoHTML = (f: File, cuentas = hayCuentas()) =>
  '<p class="ok bk-listo">✓ Respaldo listo (' +
  (f.size / 1048576).toFixed(1) +
  " MB)</p>" +
  avisoCuentasHTML(cuentas) +
  '<button class="btn primary block" data-act="bk-share">Guardar / compartir archivo</button><button class="btn block" data-act="bk-dl">Descargar</button><p class="nota-chica">En iPhone elige «Guardar en Archivos». En Android se guarda en Descargas.</p>';
/** Pasos para instalar. En iPhone la app instalada guarda aparte, también los archivos para abrir sin señal. */
export const instalarHTML = () =>
  '<section class="card panel"><h2>Instalar como app</h2><ol><li>Abre esta página en <b>Safari</b> (iPhone) o <b>Chrome</b> (Android).</li><li>iPhone: botón Compartir → <b>Agregar a pantalla de inicio</b>. Android: menú ⋮ → <b>Instalar app</b>.</li><li>Abre la app instalada <b>una vez con internet</b>: así queda lista para usarla sin señal en la finca.</li><li>Usa siempre el ícono instalado: los datos de Safari y los de la app instalada son aparte, así que instala primero y registra después.</li></ol></section>';
/** Si la app ya abre sin internet (null: este navegador no lo permite y no se dice nada). */
export function sinInternetHTML(lista: boolean | null) {
  if (lista === null) return "";
  return lista
    ? '<p class="ok">✓ Lista para usar sin internet.</p>'
    : '<p class="persist-txt">Todavía no está lista para usar sin internet. Déjala abierta un momento con señal y vuelve a esta pantalla.</p>';
}
async function revisarSinInternet() {
  const el = $("#sin-internet");
  if (el) el.innerHTML = sinInternetHTML(await listaSinInternet());
}
let escuchaSW = false;
/** Texto de los datos sueltos (huérfanos): solo se avisa; limpiarlos es decisión del usuario. */
export function sueltosHTML(h: Huerfanos, soloMiniatura: number) {
  const n = totalHuerfanos(h),
    fotos = h.photos.length + h.full.length,
    partes = [];
  if (fotos) partes.push(plural(fotos, "foto", "fotos"));
  if (h.events.length) partes.push(plural(h.events.length, "registro", "registros"));
  if (h.reminders.length) partes.push(plural(h.reminders.length, "recordatorio", "recordatorios"));
  if (h.movimientos.length)
    partes.push(plural(h.movimientos.length, "gasto o ingreso", "gastos e ingresos"));
  if (h.ventasSinIngreso.length)
    partes.push(plural(h.ventasSinIngreso.length, "venta sin su ingreso", "ventas sin su ingreso"));
  if (h.pagosSinGasto.length)
    partes.push(
      plural(
        h.pagosSinGasto.length,
        "pago de alquiler sin su gasto",
        "pagos de alquiler sin su gasto",
      ),
    );
  if (h.gastosSinPago.length)
    partes.push(
      plural(
        h.gastosSinPago.length,
        "gasto de alquiler sin su pago",
        "gastos de alquiler sin su pago",
      ),
    );
  if (h.pagos.length)
    partes.push(
      plural(
        h.pagos.length,
        "pago de un potrero que ya no existe",
        "pagos de potreros que ya no existen",
      ),
    );
  const alquiler = h.pagosSinGasto.length + h.gastosSinPago.length + h.pagos.length;
  const cuentas = h.movimientos.length + h.ventasSinIngreso.length + alquiler;
  return (
    (soloMiniatura
      ? '<p class="nota-chica">' +
        (soloMiniatura === 1
          ? "Una foto antigua se conservó"
          : soloMiniatura + " fotos antiguas se conservaron") +
        " solo en tamaño pequeño, porque la foto completa no se llegó a guardar.</p>"
      : "") +
    (n
      ? '<p class="persist-txt">Hay datos sueltos de ' +
        (cuentas === n
          ? "categorías, animales o ventas que ya no existen"
          : cuentas
            ? "animales, categorías o ventas que ya no existen"
            : "animales que ya no existen") +
        ": " +
        partes.join(", ") +
        ". No se ven en la app. Puedes dejarlos o limpiarlos." +
        (h.ventasSinIngreso.length
          ? " Limpiar no borra las ventas: les vuelve a hacer su ingreso."
          : "") +
        (alquiler
          ? " Limpiar no borra la plata de los alquileres: a cada pago le vuelve a hacer su gasto, y un gasto sin pago queda anotado a mano."
          : "") +
        '</p><button class="btn block" data-act="limpiar-sueltos">Limpiar datos sueltos</button>'
      : "")
  );
}
async function revisarSueltos() {
  try {
    const h = await contarHuerfanos(),
      m = await getOne("meta", "fotosSoloMiniatura");
    const ids = new Set(m && m.k === "fotosSoloMiniatura" ? m.v : []),
      solo = S.photos.filter((p) => ids.has(p.id)).length;
    const el = $("#sueltos");
    if (el) el.innerHTML = sueltosHTML(h, solo);
  } catch (x) {
    console.warn("No se pudieron revisar los datos sueltos:", x);
  }
}
const cuantos = () =>
  plural(S.animals.length, "animal", "animales") + ", " + plural(S.photos.length, "foto", "fotos");
export async function ajustesExtra() {
  void revisarSueltos();
  void revisarSinInternet();
  // La primera vez, el service worker toma la página al terminar de guardar la app: actualizar el texto.
  if (!escuchaSW && "serviceWorker" in navigator) {
    escuchaSW = true;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      void revisarSinInternet();
    });
  }
  try {
    const e = await navigator.storage.estimate();
    const mb = (n: number) => (n / 1048576).toFixed(1) + " MB";
    $("#stor").textContent = cuantos() + ". Espacio usado: " + mb(e.usage || 0) + ".";
  } catch {
    const s = $("#stor");
    if (s) s.textContent = cuantos() + ".";
  }
  try {
    const p = await navigator.storage.persisted();
    const el = $("#persist");
    if (!el) return;
    el.innerHTML = p
      ? '<span class="ok">✓ El celular protege estos datos de borrado automático.</span>'
      : '<p class="persist-txt">El navegador podría borrar los datos si se queda sin espacio. Instalar la app y hacer respaldos lo evita.</p><button class="btn block" data-act="persist">Pedir protección de datos</button>';
  } catch {
    /* sin navigator.storage: no se muestra nada sobre la protección */
  }
}
