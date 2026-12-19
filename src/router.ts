import { soltarBorrador } from "./photos/urls";
import { $ } from "./lib/dom";
import { db, falloBase } from "./db/idb";
import { avisoBaseHTML } from "./views/aviso";
import { S, ui, onRender } from "./state";
import { currentId } from "./nav";
import { tabs, type Pestana } from "./views/tabs";
import { viewList, renderList } from "./views/list";
import { viewPend } from "./views/pendientes";
import { viewAjustes, ajustesExtra } from "./views/ajustes";
import { viewForm } from "./views/form";
import { viewAnimal } from "./views/animal";
import { viewPotreros } from "./views/potreros";
import { viewPotrero } from "./views/potrero";
import { viewCuentas } from "./views/cuentas";
import { viewCategorias } from "./views/categorias";
import { viewReportes } from "./views/reportes";
import { noSePuedeVenderHTML, viewVenta, viewVerVenta } from "./views/venta";
import { borradorConDatos, borradorVenta } from "./model/ventas";
import { borradorLote, borradorLoteConDatos, enFincaDe } from "./model/lote";
import { potreroNoEstaHTML, viewRegistrar } from "./views/registrar";
import { volverRegistrar } from "./acciones-registrar";
import { byId } from "./model/queries";
import { today } from "./lib/dates";
import { confirmBox } from "./ui/sheet";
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
/** ¿Es la pantalla de armar una venta (#venta o #venta-<animalId>)? */
export const esRutaVenta = (h: string) => h === "venta" || h.startsWith("venta-");
/** Ruta en la que empezó la venta que se está armando, y a dónde vuelve «‹» desde el paso 1. */
let ventaDesde: string | null = null,
  ventaVolver = "cuentas";
/** Pantalla de la venta: arma el borrador al entrar (con el animal de #venta-<id>, si se puede vender). */
function pantallaVenta(h: string) {
  if (ventaDesde !== h || !ui.venta) {
    if (h.startsWith("venta-")) {
      const a = byId(h.slice(6));
      if (!a || a.estado !== "finca") return noSePuedeVenderHTML(a);
      ui.venta = borradorVenta(today(), [a.id]);
    } else ui.venta = borradorVenta(today());
    ventaDesde = h;
  }
  return viewVenta(ui.venta, ventaVolver);
}
/** ¿Es la pantalla de «Registrar a varios» (#registrar o #registrar-<potreroId>)? */
export const esRutaRegistrar = (h: string) => h === "registrar" || h.startsWith("registrar-");
/** Ruta en la que empezó el registro en grupo que se está armando, y a dónde vuelve «‹» desde el paso 1. */
let registrarDesde: string | null = null,
  registrarVolver = "";
/** Pantalla de «Registrar a varios»: arma el borrador al entrar (con los animales del potrero de #registrar-<id>). */
function pantallaRegistrar(h: string) {
  if (registrarDesde !== h || !ui.registrar) {
    if (h.startsWith("registrar-")) {
      const id = h.slice(10);
      if (!S.potreros.some((p) => p.id === id)) return potreroNoEstaHTML();
      ui.registrar = borradorLote(today(), enFincaDe(id, S.animals), id);
    } else ui.registrar = borradorLote(today());
    registrarDesde = h;
  }
  return viewRegistrar(ui.registrar, registrarVolver);
}
// Rutas: "" hato, #pendientes, #cuentas, #categorias, #reportes, #ajustes (Respaldo), #potreros, #potrero-<id>, #nuevo, #animal-<id>, #editar-<id>,
// #venta y #venta-<animalId> (armar una venta), #ver-venta-<id> (una venta guardada),
// #registrar y #registrar-<potreroId> (registrar a varios).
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
  } else if (h === "reportes") {
    app.innerHTML = viewReportes();
  } else if (h === "ajustes") {
    app.innerHTML = viewAjustes();
    tab = "ajustes";
    void ajustesExtra();
  } else if (h === "potreros") {
    app.innerHTML = viewPotreros();
  } else if (h.startsWith("potrero-")) {
    app.innerHTML = viewPotrero(h.slice(8));
  } else if (esRutaVenta(h)) {
    app.innerHTML = pantallaVenta(h);
  } else if (esRutaRegistrar(h)) {
    app.innerHTML = pantallaRegistrar(h);
  } else if (h.startsWith("ver-venta-")) {
    app.innerHTML = viewVerVenta(h.slice(10));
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
    const nuevo = location.hash.slice(1);
    if (esRutaVenta(lastHash) && !esRutaVenta(nuevo)) {
      // Salir de una venta a medias: se pregunta antes. Mientras, la pantalla sigue en la venta.
      if (borradorConDatos(ui.venta)) {
        history.replaceState(null, "", "#" + lastHash);
        void confirmBox("¿Salir sin guardar la venta?", "Salir", true).then((ok) => {
          if (!ok) return;
          ui.venta = null;
          location.hash = nuevo;
        });
        return;
      }
      ui.venta = null;
    }
    if (esRutaRegistrar(lastHash) && !esRutaRegistrar(nuevo)) {
      // Salir de un registro en grupo a medias: igual que la venta.
      if (borradorLoteConDatos(ui.registrar)) {
        history.replaceState(null, "", "#" + lastHash);
        void confirmBox("¿Salir sin guardar los registros?", "Salir", true).then((ok) => {
          if (!ok) return;
          ui.registrar = null;
          location.hash = nuevo;
        });
        return;
      }
      ui.registrar = null;
    }
    if (esRutaRegistrar(nuevo) && !esRutaRegistrar(lastHash)) {
      registrarVolver = lastHash;
      volverRegistrar(lastHash);
      if (nuevo !== registrarDesde) ui.registrar = null;
    }
    if (esRutaVenta(nuevo) && !esRutaVenta(lastHash)) {
      ventaVolver = lastHash;
      if (nuevo !== ventaDesde) ui.venta = null;
    }
    if (nuevo.startsWith("ver-venta-") && !lastHash.startsWith("ver-venta-"))
      ui.verVentaVolver = lastHash === "reportes" ? "reportes" : "cuentas";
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
