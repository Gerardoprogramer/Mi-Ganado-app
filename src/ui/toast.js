import { $ } from "../lib/dom.js";

let toastT;
/** Mensaje corto abajo de la pantalla, 2,8 s. */
export function toast(msg){const t=$("#toast");t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,2800)}
