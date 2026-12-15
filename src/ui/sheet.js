import { $, esc } from "../lib/dom.js";

const sheets=[];
/** Abre una hoja inferior con `html` y devuelve su elemento `.sheet`. */
export function sheet(html){
  const o=document.createElement("div");o.className="overlay";
  o.innerHTML='<div class="sheet">'+html+"</div>";
  o.addEventListener("click",e=>{if(e.target===o)closeSheet(o)});
  document.body.appendChild(o);sheets.push(o);return $(".sheet",o);
}
export function closeSheet(o){o=o||sheets[sheets.length-1];if(!o)return;o.remove();const i=sheets.indexOf(o);if(i>=0)sheets.splice(i,1)}
/** Pregunta Sí/Cancelar. Resuelve true si confirma. */
export function confirmBox(msg,ok="Sí",danger=false){return new Promise(res=>{
  const s=sheet('<h3>'+esc(msg)+'</h3><div class="btns"><button class="btn" data-x="n">Cancelar</button><button class="btn '+(danger?"danger":"primary")+'" data-x="y">'+esc(ok)+"</button></div>");
  const o=s.parentNode;
  s.addEventListener("click",e=>{const x=e.target.closest("[data-x]");if(!x)return;closeSheet(o);res(x.dataset.x==="y")});
  o.addEventListener("click",e=>{if(e.target===o)res(false)});
});}
