import { $, esc, closestFrom } from "../lib/dom";
import { avisarCambio } from "../lib/ocupado";

const sheets:HTMLElement[]=[];
/**
 * Abre una hoja inferior con `html` y devuelve su elemento `.sheet`. El fondo es `s.parentNode`.
 * `fija`: tocar fuera no la cierra (para hojas de progreso que no se deben cortar).
 */
export function sheet(html:string,fija=false){
  const o=document.createElement("div");o.className="overlay";
  o.innerHTML='<div class="sheet">'+html+"</div>";
  if(!fija)o.addEventListener("click",e=>{if(e.target===o)closeSheet(o)});
  document.body.appendChild(o);sheets.push(o);avisarCambio();return $(".sheet",o);
}
export function closeSheet(o?:HTMLElement){o=o||sheets[sheets.length-1];if(!o)return;o.remove();const i=sheets.indexOf(o);if(i>=0)sheets.splice(i,1);avisarCambio()}
/** Fondo de una hoja abierta con `sheet()`. */
export const fondo=(s:HTMLElement)=>s.parentNode as HTMLElement;
/** Pregunta Sí/Cancelar. Resuelve true si confirma. */
export function confirmBox(msg:string,ok="Sí",danger=false){return new Promise<boolean>(res=>{
  const s=sheet('<h3>'+esc(msg)+'</h3><div class="btns"><button class="btn" data-x="n">Cancelar</button><button class="btn '+(danger?"danger":"primary")+'" data-x="y">'+esc(ok)+"</button></div>");
  const o=fondo(s);
  s.addEventListener("click",e=>{const x=closestFrom(e,"[data-x]");if(!x)return;closeSheet(o);res(x.dataset.x==="y")});
  o.addEventListener("click",e=>{if(e.target===o)res(false)});
});}
