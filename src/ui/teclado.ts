// Teclado en pantalla y hojas inferiores (registro, recordatorio).
//
// Android (Chrome 108+): el viewport lleva interactive-widget=resizes-content, así que con el teclado
// abierto la página se achica y la hoja queda encima del teclado sin hacer nada más.
//
// iPhone: el teclado no achica la página; tapa la parte de abajo, que es donde está la hoja. Con
// visualViewport se sabe qué parte se ve, y la hoja se pone justo ahí (clase "teclado" en <html> y
// las variables --vv-arriba y --vv-alto). Si los números no tienen sentido, no se toca nada.
//
// Plan B (sin ajuste, o si no se cumple lo de arriba): la hoja mide como mucho el 92 % de la pantalla
// y se desplaza por dentro, así que siempre se puede llegar al campo y al botón Guardar.
//
// Además, mientras se escribe se esconden las pestañas, el botón + y el aviso de versión, para que no
// queden flotando sobre los campos (clase "escribiendo" en <body>).

import { alCambiar } from "../lib/ocupado";

/** Si el ajuste con visualViewport da problemas en algún iPhone, poner false deja solo el plan B. */
export const AJUSTE_TECLADO = true;
/** Menos de esto no es un teclado (barras del navegador que aparecen y desaparecen). */
export const MIN_TECLADO = 120;

/** Parte visible de la pantalla para la hoja, o null si no hay teclado o los datos no son confiables. */
export function zonaVisible(
  altoVentana: number,
  vv: { height: number; offsetTop: number } | null,
): { arriba: number; alto: number } | null {
  if (!vv || !(altoVentana > 0)) return null;
  const { height: h, offsetTop: t } = vv;
  if (!Number.isFinite(h) || !Number.isFinite(t)) return null;
  if (altoVentana - h < MIN_TECLADO || h < 150 || t < 0 || t + h > altoVentana + 2) return null;
  return { arriba: Math.round(t), alto: Math.round(h) };
}

/** Un campo donde se escribe (abre el teclado o la rueda de opciones de iOS). */
export function escribe(
  el: { tagName?: string; type?: string; isContentEditable?: boolean } | null,
): boolean {
  if (!el || !el.tagName) return false;
  const t = el.tagName.toUpperCase();
  if (t === "TEXTAREA" || t === "SELECT") return true;
  if (t === "INPUT")
    return !/^(button|submit|reset|checkbox|radio|file|range|color|image|hidden)$/i.test(
      el.type || "text",
    );
  return !!el.isContentEditable;
}

export function initTeclado() {
  const raiz = document.documentElement,
    vv = window.visualViewport;
  let escribiendo = false;
  const aplicar = () => {
    const z =
      AJUSTE_TECLADO && escribiendo
        ? zonaVisible(
            window.innerHeight,
            vv ? { height: vv.height, offsetTop: vv.offsetTop } : null,
          )
        : null;
    if (z) {
      raiz.style.setProperty("--vv-arriba", z.arriba + "px");
      raiz.style.setProperty("--vv-alto", z.alto + "px");
      raiz.classList.add("teclado");
      // Llevar el campo a la vista dentro de la hoja, ya con el tamaño nuevo. Otra vez un poco después,
      // por si el teclado todavía se estaba abriendo.
      const a = document.activeElement as HTMLElement | null;
      if (a && a.closest(".sheet")) {
        const llevar = () => {
          if (document.activeElement === a) a.scrollIntoView({ block: "nearest" });
        };
        llevar();
        setTimeout(llevar, 60);
      }
    } else if (raiz.classList.contains("teclado")) {
      raiz.classList.remove("teclado");
      raiz.style.removeProperty("--vv-arriba");
      raiz.style.removeProperty("--vv-alto");
    }
  };
  let t: ReturnType<typeof setTimeout> | undefined;
  document.addEventListener("focusin", (e) => {
    if (!escribe(e.target as HTMLElement)) return;
    clearTimeout(t);
    escribiendo = true;
    document.body.classList.add("escribiendo");
    aplicar();
  });
  // Al pasar de un campo a otro hay un focusout y enseguida un focusin: esperar un poco.
  document.addEventListener("focusout", () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (escribe(document.activeElement)) return;
      escribiendo = false;
      document.body.classList.remove("escribiendo");
      aplicar();
    }, 120);
  });
  if (vv) {
    vv.addEventListener("resize", aplicar);
    vv.addEventListener("scroll", aplicar);
  }
  // Al cerrar una hoja con el campo enfocado, algunos navegadores no avisan focusout.
  alCambiar(() => {
    if (escribiendo && !escribe(document.activeElement)) {
      escribiendo = false;
      document.body.classList.remove("escribiendo");
      aplicar();
    }
  });
}
