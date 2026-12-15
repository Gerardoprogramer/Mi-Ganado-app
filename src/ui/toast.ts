import { $ } from "../lib/dom";
import { esSinEspacio, mensajeFallo } from "../db/errores";

let toastT:ReturnType<typeof setTimeout>|undefined;
/** Mensaje corto abajo de la pantalla, 2,8 s (o `ms`). */
export function toast(msg:string,ms=2800){const t=$("#toast");t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,ms)}
/** Quita el mensaje si sigue a la vista. */
export function ocultarToast(){clearTimeout(toastT);const t=$("#toast");t.hidden=true}
/** Anota el error en la consola y avisa al usuario: si es falta de espacio lo dice claro, si no muestra `base`. */
export function avisarFallo(e:unknown,base:string){console.warn(base,e);toast(mensajeFallo(e,base),esSinEspacio(e)?7000:4000)}
