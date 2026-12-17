// Ventanas modales (hojas inferiores y visor de fotos) para teclado y lector de pantalla (VoiceOver):
// role="dialog" con aria-modal y nombre, el resto de la página inerte, el foco adentro y atrapado,
// Escape para cerrar y, al cerrar, el foco de vuelta a lo que la abrió.

const ENFOCABLES =
  'button:not([disabled]),a[href],input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
/** Elementos de `caja` a los que llega el foco con Tab (sin los escondidos). */
export const enfocables = (caja: ParentNode) =>
  [...caja.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((e) => !e.closest("[hidden],[inert]"));

/** Lo que identifica a un botón aunque la pantalla se vuelva a pintar (mismo data-act, data-id y data-v). */
const comillas = (v: string) => '"' + v.replace(/["\\]/g, "\\$&") + '"';
export function claveFoco(el: Element | null) {
  if (!(el instanceof HTMLElement) || !el.dataset.act) return null;
  return (
    "[data-act=" +
    comillas(el.dataset.act) +
    "]" +
    (el.dataset.id ? "[data-id=" + comillas(el.dataset.id) + "]" : "") +
    (el.dataset.v !== undefined ? "[data-v=" + comillas(el.dataset.v) + "]" : "")
  );
}
/** Pone el foco en `el` sin mover la pantalla. */
export const enfocar = (el: HTMLElement | null | undefined) => {
  if (!el) return false;
  el.focus({ preventScroll: true });
  return document.activeElement === el;
};
/** Título de la pantalla (#app h1), enfocable solo por código. */
export function tituloPantalla() {
  const h = document.querySelector<HTMLElement>("#app h1");
  if (h && !h.hasAttribute("tabindex")) h.tabIndex = -1;
  return h;
}

// Safari no enfoca un botón al tocarlo: se guarda lo último que se tocó para devolverle el foco.
let ultimoToque: HTMLElement | null = null;
if (typeof document !== "undefined")
  document.addEventListener(
    "click",
    (e) => {
      const t = (e.target as Element | null)?.closest?.<HTMLElement>(
        "button,a[href],summary,[data-act],[data-lb]",
      );
      if (t) ultimoToque = t;
    },
    true,
  );

let n = 0;
/** Nombra la ventana con su primer título (h2/h3), también si el contenido cambia después (hoja de progreso). */
function nombrar(caja: HTMLElement) {
  const poner = () => {
    const h = caja.querySelector<HTMLElement>("h2,h3");
    if (!h) {
      caja.removeAttribute("aria-labelledby");
      return;
    }
    if (!h.id) h.id = "ventana-titulo-" + ++n;
    if (caja.getAttribute("aria-labelledby") !== h.id) caja.setAttribute("aria-labelledby", h.id);
  };
  poner();
  if (typeof MutationObserver !== "undefined")
    new MutationObserver(poner).observe(caja, { childList: true, subtree: true });
}

/** Fuera de las ventanas no se vuelven inertes: los avisos que se leen solos. */
const SIEMPRE_VIVOS = new Set(["toast", "avisos"]);

export interface OpcionesVentana {
  /** Nombre si la ventana no tiene título visible (por ejemplo, el visor). */
  etiqueta?: string;
  /** Escape: qué hacer (si falta, Escape no hace nada: hojas de progreso). */
  alEscape?: () => void;
  /** Dónde poner el foco al abrir (si falta: el título, o lo primero que se pueda tocar). */
  foco?: HTMLElement | null;
}
/**
 * Convierte `capa` (lo que se agregó a body) en ventana modal; `caja` es la parte con el contenido.
 * Devuelve `cerrar()`, que suelta todo y devuelve el foco. No quita `capa`: eso lo hace quien la abrió.
 */
export function abrirVentana(capa: HTMLElement, caja: HTMLElement, o: OpcionesVentana = {}) {
  const act = document.activeElement as HTMLElement | null;
  const origen = act && act !== document.body && !capa.contains(act) ? act : ultimoToque,
    clave = claveFoco(origen);
  caja.setAttribute("role", "dialog");
  caja.setAttribute("aria-modal", "true");
  if (o.etiqueta) caja.setAttribute("aria-label", o.etiqueta);
  else nombrar(caja);
  // Todo lo demás de la página queda inerte: ni el foco ni VoiceOver salen de la ventana.
  const inertes = [...document.body.children].filter(
    (e) =>
      e !== capa && !SIEMPRE_VIVOS.has(e.id) && e.tagName !== "SCRIPT" && !e.hasAttribute("inert"),
  );
  inertes.forEach((e) => e.setAttribute("inert", ""));
  const tecla = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      if (o.alEscape) {
        e.preventDefault();
        e.stopPropagation();
        o.alEscape();
      }
      return;
    }
    if (e.key !== "Tab") return;
    const L = enfocables(caja);
    if (!L.length) {
      e.preventDefault();
      return;
    }
    const primero = L[0],
      ultimo = L[L.length - 1],
      act = document.activeElement as HTMLElement;
    if (e.shiftKey && (act === primero || !caja.contains(act))) {
      e.preventDefault();
      enfocar(ultimo);
    } else if (!e.shiftKey && (act === ultimo || !caja.contains(act))) {
      e.preventDefault();
      enfocar(primero);
    }
  };
  capa.addEventListener("keydown", tecla);
  // Foco inicial: el título (VoiceOver lo lee) y no un campo, para no abrir el teclado solo.
  const titulo = () => {
    const h = caja.querySelector<HTMLElement>("h2,h3");
    if (h && !h.hasAttribute("tabindex")) h.tabIndex = -1;
    return h;
  };
  if (!enfocar(o.foco) && !enfocar(titulo()) && !enfocar(enfocables(caja)[0])) {
    caja.tabIndex = -1;
    enfocar(caja);
  }
  let abierta = true;
  return function cerrar() {
    if (!abierta) return;
    abierta = false;
    capa.removeEventListener("keydown", tecla);
    inertes.forEach((e) => e.removeAttribute("inert"));
    // De vuelta a lo que abrió la ventana; si la pantalla se volvió a pintar, a su equivalente; si ya no está, al título.
    if (origen && origen.isConnected && !origen.closest("[inert]")) enfocar(origen);
    else if (!(clave && enfocar(document.querySelector<HTMLElement>(clave))))
      enfocar(tituloPantalla());
  };
}
