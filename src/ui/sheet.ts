import { $, esc, closestFrom } from "../lib/dom";
import { avisarCambio } from "../lib/ocupado";
import { abrirVentana } from "./ventana";
import { escuchar } from "./toast";

const sheets: HTMLElement[] = [];
/**
 * Hojas que siguen abiertas al cambiar de pantalla: las fijas (progreso: el trabajo sigue) y los
 * avisos de error, que no son de una pantalla y a menudo salen justo antes de cambiar de pantalla.
 */
const siguen = new WeakSet<HTMLElement>();
/** La hoja (su fondo) sigue abierta al cambiar de pantalla. */
export const seguirAlCambiar = (o: HTMLElement) => {
  siguen.add(o);
};
/** Lo que hay que hacer al cerrar cada hoja: soltar la ventana (foco, inerte) y avisar a quien espera. */
const alCerrar = new WeakMap<HTMLElement, (() => void)[]>();
/**
 * Abre una hoja inferior con `html` y devuelve su elemento `.sheet`. El fondo es `s.parentNode`.
 * Es una ventana modal (ui/ventana.ts): el foco entra en ella y vuelve al cerrar.
 * `fija`: tocar fuera o Escape no la cierran (para hojas de progreso que no se deben cortar).
 */
export function sheet(html: string, fija = false) {
  const o = document.createElement("div");
  o.className = "overlay";
  o.innerHTML = '<div class="sheet">' + html + "</div>";
  if (!fija)
    o.addEventListener("click", (e) => {
      if (e.target === o) closeSheet(o);
    });
  document.body.appendChild(o);
  sheets.push(o);
  if (fija) siguen.add(o);
  const s = $(".sheet", o);
  alCerrar.set(o, [abrirVentana(o, s, { alEscape: fija ? undefined : () => closeSheet(o) })]);
  avisarCambio();
  return s;
}
export function closeSheet(o?: HTMLElement) {
  o = o || sheets[sheets.length - 1];
  if (!o) return;
  o.remove();
  const i = sheets.indexOf(o);
  if (i >= 0) sheets.splice(i, 1);
  const fs = alCerrar.get(o) || [];
  alCerrar.delete(o);
  fs.forEach((f) => f());
  avisarCambio();
}
/** Cierra las hojas abiertas, de la de arriba a la de abajo. Con `todas` en false deja las de `seguirAlCambiar`. */
export function cerrarHojas(todas = true) {
  for (const o of [...sheets].reverse()) if (todas || !siguen.has(o)) closeSheet(o);
}
/** Fondo de una hoja abierta con `sheet()`. */
export const fondo = (s: HTMLElement) => s.parentNode as HTMLElement;
/** Agrega algo que hacer cuando la hoja se cierre, de cualquier forma (botón, toque fuera o Escape). */
export const alCerrarHoja = (o: HTMLElement, f: () => void) => {
  alCerrar.get(o)?.push(f);
};
/** Pregunta Sí/Cancelar. Resuelve true si confirma; false con Cancelar, tocando fuera o con Escape. */
export function confirmBox(msg: string, ok = "Sí", danger = false) {
  return new Promise<boolean>((res) => {
    const s = sheet(
      "<h3>" +
        esc(msg) +
        '</h3><div class="btns"><button class="btn" data-x="n">Cancelar</button><button class="btn ' +
        (danger ? "danger" : "primary") +
        '" data-x="y">' +
        esc(ok) +
        "</button></div>",
    );
    const o = fondo(s);
    let r = false;
    alCerrarHoja(o, () => res(r));
    s.addEventListener("click", (e) => {
      const x = closestFrom(e, "[data-x]");
      if (!x) return;
      r = x.dataset.x === "y";
      closeSheet(o);
    });
  });
}
/**
 * Envío del formulario de una hoja, de uno a la vez: mientras `fn` guarda, otro toque en Guardar no
 * hace nada (cada envío arma un id nuevo, así que un doble toque guardaba dos veces).
 */
export function alEnviar(f: HTMLFormElement, fn: () => Promise<void>) {
  let enCurso = false;
  escuchar(f, "submit", async (e) => {
    e.preventDefault();
    if (enCurso) return;
    enCurso = true;
    const b = f.querySelector<HTMLButtonElement>('button:not([type="button"])');
    if (b) b.disabled = true;
    try {
      await fn();
    } finally {
      enCurso = false;
      if (b) b.disabled = false;
    }
  });
}
