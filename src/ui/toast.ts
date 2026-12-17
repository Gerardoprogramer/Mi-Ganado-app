import { esc } from "../lib/dom";
import { mensajeFallo } from "../db/errores";
import { sheet, closeSheet, fondo, seguirAlCambiar } from "./sheet";

let toastT: ReturnType<typeof setTimeout> | undefined,
  vozT: ReturnType<typeof setTimeout> | undefined;
/**
 * Lee `msg` con VoiceOver por la región #avisos (role="status"), que siempre está en la página:
 * una región que aparece y desaparece (como el mensaje visible) no siempre se anuncia.
 * Se vacía antes, para que el mismo mensaje dos veces seguidas («Guardado») se vuelva a leer.
 */
export function anunciar(msg: string) {
  const v = document.querySelector<HTMLElement>("#avisos");
  if (!v) return;
  v.textContent = "";
  clearTimeout(vozT);
  vozT = setTimeout(() => {
    v.textContent = msg;
  }, 60);
}
/** Mensaje corto abajo de la pantalla, 2,8 s (o `ms`), y leído por VoiceOver. Solo para avisos que no hay que releer. */
export function toast(msg: string, ms = 2800) {
  const t = document.querySelector<HTMLElement>("#toast");
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), ms);
  anunciar(msg);
}
/** Quita el mensaje si sigue a la vista. */
export function ocultarToast() {
  clearTimeout(toastT);
  const t = document.querySelector<HTMLElement>("#toast");
  if (t) t.hidden = true;
}

/** "No se pudo guardar. No se cambió nada." → título "No se pudo guardar." y el resto como texto. */
export function partirMensaje(msg: string): [string, string] {
  const i = msg.indexOf(". ");
  return i < 0 ? [msg, ""] : [msg.slice(0, i + 1), msg.slice(i + 2)];
}
/** HTML de la hoja de error. */
export function hojaErrorHTML(msg: string) {
  const [t, r] = partirMensaje(msg);
  return (
    "<h3>" +
    esc(t) +
    "</h3>" +
    (r ? '<p class="hoja-sub">' + esc(r) + "</p>" : "") +
    '<div class="btns"><button type="button" class="btn primary" data-x="ok">Entendido</button></div>'
  );
}
/**
 * Un error que hay que leer con calma: hoja que no se va sola, con «Entendido».
 * Como toda hoja, VoiceOver la lee al abrirse y el foco vuelve al cerrar.
 */
export function avisoError(msg: string) {
  ocultarToast();
  const s = sheet(hojaErrorHTML(msg)),
    o = fondo(s);
  // Suele salir justo antes de cambiar de pantalla (eliminar, borrar todo, guardar animal): no se cierra con ella.
  seguirAlCambiar(o);
  s.addEventListener("click", (e) => {
    if ((e.target as Element).closest('[data-x="ok"]')) closeSheet(o);
  });
  return s;
}
/** Anota el error en la consola y avisa al usuario con una hoja: si es falta de espacio lo dice claro, si no muestra `base`. */
export function avisarFallo(e: unknown, base: string) {
  console.warn(base, e);
  avisoError(mensajeFallo(e, base));
}
/** Mensaje para un error que ninguna acción previó. */
export const FALLO_INESPERADO = "Algo no salió bien. Vuelve a intentar.";
/**
 * Listener que espera algo (async). Cada acción atrapa sus propios errores; si alguno se escapa,
 * el usuario ve la hoja de error en vez de un toque que no hace nada (antes solo salía en la consola).
 */
export function escuchar<K extends keyof HTMLElementEventMap>(
  el: EventTarget,
  tipo: K,
  fn: (e: HTMLElementEventMap[K]) => Promise<void>,
) {
  el.addEventListener(tipo, (e) => {
    fn(e as HTMLElementEventMap[K]).catch((x: unknown) => {
      avisarFallo(x, FALLO_INESPERADO);
    });
  });
}
