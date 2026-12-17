// Tamaño de letra del sistema. Toda la letra de la app está en rem; en iPhone, con html.letra-sistema,
// 1 rem pasa a ser el tamaño de Ajustes → Pantalla y brillo → Tamaño del texto (font:-apple-system-body,
// 17 px de fábrica, de 14 a 53 px). En Android y en computadora, rem sigue el tamaño del navegador.
//
// Plan B: si en algún iPhone eso rompe la pantalla, poner LETRA_SISTEMA = false. Queda solo rem:
// 16 px, con el zoom y el tamaño de letra del navegador.
export const LETRA_SISTEMA = true;

/** Pone html.letra-sistema si está activo y el navegador entiende -apple-system-body (Safari). */
export function initLetra(
  doc: Document = document,
  soporta = (p: string, v: string) =>
    typeof CSS !== "undefined" && !!CSS.supports && CSS.supports(p, v),
  activo = LETRA_SISTEMA,
) {
  const si = activo && soporta("font", "-apple-system-body");
  doc.documentElement.classList.toggle("letra-sistema", si);
  return si;
}
