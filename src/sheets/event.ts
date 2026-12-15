import { today, addDays } from "../lib/dates";
import { $, esc, closestFrom, leerForm } from "../lib/dom";
import { uid } from "../lib/text";
import { TIPOS } from "../model/constants";
import { borrarRegistro, guardarRegistro } from "../db/repo";
import { S, loadAll, requestRender } from "../state";
import { sheet, closeSheet, confirmBox, fondo } from "../ui/sheet";
import { toast } from "../ui/toast";
import type { Evento } from "../model/types";

type DatosRegistro=Pick<Evento,"tipo"|"fecha"|"detalle"|"peso"|"potrero">;
/** HTML de la hoja de registro. `editando` muestra Borrar en vez de Cancelar y quita "repetir". */
export function eventSheetHTML(e:DatosRegistro,pots:string[],editando:boolean){
  return'<h3>'+(editando?"Editar registro":"Nuevo registro")+'</h3><form autocomplete="off">'+
  '<div class="fld"><label for="e-tipo">Tipo</label><select id="e-tipo" name="tipo">'+TIPOS.map(t=>'<option '+(e.tipo===t?"selected":"")+">"+esc(t)+"</option>").join("")+"</select></div>"+
  '<div class="fld"><label for="e-fecha">Fecha</label><input id="e-fecha" type="date" name="fecha" value="'+esc(e.fecha)+'" required></div>'+
  '<div class="fld" id="e-pesow" hidden><label for="e-peso">Peso (kg)</label><input id="e-peso" name="peso" type="number" inputmode="decimal" step="0.1" value="'+esc(e.peso)+'"></div>'+
  '<div class="fld" id="e-potw" hidden><label for="e-pot">Nuevo potrero</label><input id="e-pot" name="potrero" list="e-pots" value="'+esc(e.potrero)+'"><datalist id="e-pots">'+pots.map(p=>'<option value="'+esc(p)+'">').join("")+"</datalist></div>"+
  '<div class="fld"><label for="e-det">Detalle</label><textarea id="e-det" name="detalle" placeholder="Producto, dosis, observaciones…">'+esc(e.detalle)+"</textarea></div>"+
  (editando?"":'<div class="fld"><label for="e-rep">Recordarme repetir en (días)</label><input id="e-rep" name="rep" type="number" inputmode="numeric" min="1" placeholder="Opcional. Ej. 30"><small>Crea un recordatorio automático en Pendientes.</small></div>')+
  '<div class="btns">'+(editando?'<button type="button" class="btn danger" data-x="del">Borrar</button>':'<button type="button" class="btn" data-x="cancel">Cancelar</button>')+'<button class="btn primary" type="submit">Guardar</button></div></form>';
}
/** Hoja para crear (sin `ev`) o editar un registro del historial. */
export function eventSheet(animalId:string|null,ev?:Evento){
  const e=ev||{tipo:"Vacuna",fecha:today(),detalle:"",peso:"",potrero:""};
  const pots=[...new Set(S.animals.map(x=>x.potrero).filter(Boolean))];
  const s=sheet(eventSheetHTML(e,pots,!!ev));
  const o=fondo(s),f=$<HTMLFormElement>("form",s),sel=$<HTMLSelectElement>("#e-tipo",s);
  const upd=()=>{$("#e-pesow",s).hidden=sel.value!=="Peso";$("#e-potw",s).hidden=sel.value!=="Cambio de potrero"};upd();sel.addEventListener("change",upd);
  s.addEventListener("click",async x=>{const b=closestFrom(x,"[data-x]");if(!b)return;
    if(b.dataset.x==="cancel")closeSheet(o);
    if(b.dataset.x==="del"&&await confirmBox("¿Borrar este registro?","Borrar",true)){
      try{await borrarRegistro(ev!)}catch(e){console.warn("No se pudo borrar el registro:",e);toast("No se pudo borrar. No se cambió nada.");return}
      await loadAll();closeSheet(o);requestRender(true)}});
  f.addEventListener("submit",async x=>{x.preventDefault();const d=leerForm(f);
    const rec:Evento={id:ev?ev.id:uid(),animalId:animalId!,tipo:d.tipo,fecha:d.fecha,detalle:d.detalle.trim(),peso:d.tipo==="Peso"?d.peso:"",potrero:d.tipo==="Cambio de potrero"?d.potrero.trim():"",creado:ev?ev.creado:Date.now()};
    const n=parseInt(d.rep,10);
    const rem=!ev&&n>0?{id:uid(),animalId:animalId!,fecha:addDays(d.fecha,n),texto:rec.tipo+(rec.detalle?": "+rec.detalle.slice(0,40):"")+" (repetir)",hecho:false,creado:Date.now()}:null;
    // Registro, recordatorio y potrero del animal (sigue al cambio de potrero más reciente) en una sola transacción.
    try{await guardarRegistro(rec,rem,ev?.tipo)}catch(e){console.warn("No se pudo guardar el registro:",e);toast("No se pudo guardar. No se cambió nada: vuelve a intentar.");return}
    await loadAll();closeSheet(o);toast("Guardado");requestRender(true)});
}
