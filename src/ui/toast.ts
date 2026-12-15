import { $ } from "../lib/dom";

let toastT:ReturnType<typeof setTimeout>|undefined;
/** Mensaje corto abajo de la pantalla, 2,8 s. */
export function toast(msg:string){const t=$("#toast");t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,2800)}
