import { $, closestFrom } from "../lib/dom";
import { IC } from "../ui/icons";
import { sheet, closeSheet, fondo } from "../ui/sheet";

/** Hoja "Agregar foto": cámara o galería. El destino ya está en `ui.target`. */
export function photoSheet(){
  const s=sheet('<h3>Agregar foto</h3><div class="btns"><button class="btn primary" data-x="cam">'+IC.foto.replace("<svg",'<svg width="22" height="22"')+' Tomar foto</button><button class="btn" data-x="gal">Galería</button></div>');
  const o=fondo(s);
  s.addEventListener("click",x=>{const b=closestFrom(x,"[data-x]");if(!b)return;closeSheet(o);$(b.dataset.x==="cam"?"#inCam":"#inGal").click()});
}
