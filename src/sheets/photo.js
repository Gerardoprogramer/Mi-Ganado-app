import { $ } from "../lib/dom.js";
import { IC } from "../ui/icons.js";
import { sheet, closeSheet } from "../ui/sheet.js";

export function photoSheet(){
  const s=sheet('<h3>Agregar foto</h3><div class="btns"><button class="btn primary" data-x="cam">'+IC.foto.replace("<svg",'<svg width="22" height="22"')+' Tomar foto</button><button class="btn" data-x="gal">Galería</button></div>');
  const o=s.parentNode;
  s.addEventListener("click",x=>{const b=x.target.closest("[data-x]");if(!b)return;closeSheet(o);$(b.dataset.x==="cam"?"#inCam":"#inGal").click()});
}

