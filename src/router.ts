import { soltarBorrador } from "./photos/urls";
import { $ } from "./lib/dom";
import { db, falloBase } from "./db/idb";
import { avisoBaseHTML } from "./views/aviso";
import { ui, onRender } from "./state";
import { currentId } from "./nav";
import { tabs, type Pestana } from "./views/tabs";
import { viewList, renderList } from "./views/list";
import { viewPend } from "./views/pendientes";
import { viewAjustes, ajustesExtra } from "./views/ajustes";
import { viewForm } from "./views/form";
import { viewAnimal } from "./views/animal";
import { viewPotreros } from "./views/potreros";
import { viewCuentas } from "./views/cuentas";
import { viewCategorias } from "./views/categorias";
import { avisarCambio } from "./lib/ocupado";
import { olvidarIndiceFotos } from "./model/queries";
import { claveFoco, enfocar, tituloPantalla } from "./ui/ventana";
import { cerrarHojas } from "./ui/sheet";
import { cerrarVisor } from "./ui/lightbox";

/** Pantalla de la que se viene (para devolver el foco a la tarjeta del animal al volver a la lista). */
let vengoDe: string | null = null;
/**
 * Ruta (#nuevo o #editar-<id>) del formulario de animal que está en pantalla, o null. Un render que
 * no viene de navegar (datos recargados después de guardar algo) no lo vuelve a armar: borraría lo que
 * el ganadero ya escribió. Pasaba si recargar tardaba (IndexedDB lento) y él ya estaba en el formulario.
 */
let formularioDe: string | null = null;
/** Título de la pestaña o de la app en el selector de apps: el de la pantalla, y el nombre de la app. */
export const tituloDocumento = (h1: string | null | undefined) =>
  !h1 || h1 === "Mi Ganado" ? "Mi Ganado" : h1 + " · Mi Ganado";
// Rutas: "" hato, #pendientes, #cuentas, #categorias, #ajustes (Respaldo), #potreros, #nuevo, #animal-<id>, #editar-<id>.
export function render(keep?: boolean) {
  olvidarIndiceFotos();
  const h = location.hash.slice(1);
  const y = window.scrollY;
  const app = $("#app");
  let tab: Pestana | null = null;
  // Al volver a pintar la misma pantalla, el foco sigue en el botón equivalente (si no, se perdería en body).
  const clave =
    keep && app.contains(document.activeElement) ? claveFoco(document.activeElement) : null;
  if (!db) {
    app.innerHTML = avisoBaseHTML(falloBase ?? "sin-soporte");
    tabs(null);
    return;
  }
  const esFormulario = h === "nuevo" || h.startsWith("editar-");
  if (esFormulario && formularioDe === h && app.querySelector("#fa")) return;
  formularioDe = esFormulario ? h : null;
  if (h === "") {
    app.innerHTML = viewList();
    renderList();
    tab = "hato";
  } else if (h === "pendientes") {
    app.innerHTML = viewPend();
    tab = "pendientes";
  } else if (h === "cuentas") {
    app.innerHTML = viewCuentas();
    tab = "cuentas";
  } else if (h === "categorias") {
    app.innerHTML = viewCategorias();
  } else if (h === "ajustes") {
    app.innerHTML = viewAjustes();
    tab = "ajustes";
    void ajustesExtra();
  } else if (h === "potreros") {
    app.innerHTML = viewPotreros();
  } else if (h === "nuevo") {
    app.innerHTML = viewForm(null);
  } else if (h.startsWith("editar-")) {
    app.innerHTML = viewForm(currentId());
  } else if (h.startsWith("animal-")) {
    app.innerHTML = viewAnimal(currentId());
  } else {
    app.innerHTML = viewList();
    renderList();
    tab = "hato";
  }
  tabs(tab);
  if (clave) enfocar(app.querySelector<HTMLElement>(clave));
  const titulo = tituloPantalla();
  document.title = tituloDocumento(titulo?.textContent);
  // Pantalla nueva: el foco va al título (VoiceOver lo lee) o, al volver a la lista, a la tarjeta del animal.
  if (vengoDe !== null) {
    const de = vengoDe;
    vengoDe = null;
    const tarjeta =
      h === "" && /^(animal|editar)-/.test(de)
        ? app.querySelector<HTMLElement>(
            'a[href="#animal-' +
              de.replace(/^(animal|editar)-/, "").replace(/["\\]/g, "\\$&") +
              '"]',
          )
        : null;
    if (!enfocar(tarjeta)) enfocar(titulo);
  }
  if (keep) window.scrollTo(0, y);
  else if (h === "" && ui.scroll) window.scrollTo(0, ui.scroll);
  else window.scrollTo(0, 0);
  avisarCambio();
}
let lastHash = "";
/** Registra render en el estado y escucha cambios de hash. Guarda el scroll de la lista al salir de ella. */
export function initRouter() {
  onRender(render);
  window.addEventListener("hashchange", () => {
    if (lastHash === "") ui.scroll = window.scrollY;
    vengoDe = lastHash;
    lastHash = location.hash.slice(1);
    if (!/^editar-|^nuevo$/.test(lastHash)) {
      ui.draft = null;
      soltarBorrador();
    }
    // Botón atrás o gesto de volver con una hoja o el visor abiertos: no dejarlos sobre otra pantalla.
    // Siguen las de progreso (el trabajo no se corta) y los avisos de error (no son de esta pantalla).
    cerrarHojas(false);
    cerrarVisor();
    formularioDe = null; // llegar al formulario navegando siempre lo arma de nuevo
    render();
  });
}
/** Primer render al arrancar. */
export function startRouter() {
  lastHash = location.hash.slice(1);
  render();
}
