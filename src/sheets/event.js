import { put, del } from "../db/idb.js";
import { today, addDays } from "../lib/dates.js";
import { $, esc } from "../lib/dom.js";
import { uid } from "../lib/text.js";
import { TIPOS } from "../model/constants.js";
import { byId } from "../model/queries.js";
import { S, loadAll, requestRender } from "../state.js";
import { sheet, closeSheet, confirmBox } from "../ui/sheet.js";
import { toast } from "../ui/toast.js";

export function eventSheet(animalId,ev){
  const e=ev||{tipo:"Vacuna",fecha:today(),detalle:"",peso:"",potrero:""};
  const pots=[...new Set(S.animals.map(x=>x.potrero).filter(Boolean))];
  const s=sheet('<h3>'+(ev?"Editar registro":"Nuevo registro")+'</h3><form autocomplete="off">'+
  '<div class="fld"><label for="e-tipo">Tipo</label><select id="e-tipo" name="tipo">'+TIPOS.map(t=>'<option '+(e.tipo===t?"selected":"")+">"+t+"</option>").join("")+"</select></div>"+
  '<div class="fld"><label for="e-fecha">Fecha</label><input id="e-fecha" type="date" name="fecha" value="'+e.fecha+'" required></div>'+
  '<div class="fld" id="e-pesow" hidden><label for="e-peso">Peso (kg)</label><input id="e-peso" name="peso" type="number" inputmode="decimal" step="0.1" value="'+esc(e.peso)+'"></div>'+
  '<div class="fld" id="e-potw" hidden><label for="e-pot">Nuevo potrero</label><input id="e-pot" name="potrero" list="e-pots" value="'+esc(e.potrero)+'"><datalist id="e-pots">'+pots.map(p=>'<option value="'+esc(p)+'">').join("")+"</datalist></div>"+
  '<div class="fld"><label for="e-det">Detalle</label><textarea id="e-det" name="detalle" placeholder="Producto, dosis, observaciones…">'+esc(e.detalle)+"</textarea></div>"+
  (ev?"":'<div class="fld"><label for="e-rep">Recordarme repetir en (días)</label><input id="e-rep" name="rep" type="number" inputmode="numeric" min="1" placeholder="Opcional. Ej. 30"><small>Crea un recordatorio automático en Pendientes.</small></div>')+
  '<div class="btns">'+(ev?'<button type="button" class="btn danger" data-x="del">Borrar</button>':'<button type="button" class="btn" data-x="cancel">Cancelar</button>')+'<button class="btn primary" type="submit">Guardar</button></div></form>');
  const o=s.parentNode,f=$("form",s),sel=$("#e-tipo",s);
  const upd=()=>{$("#e-pesow",s).hidden=sel.value!=="Peso";$("#e-potw",s).hidden=sel.value!=="Cambio de potrero"};upd();sel.addEventListener("change",upd);
  s.addEventListener("click",async x=>{const b=x.target.closest("[data-x]");if(!b)return;
    if(b.dataset.x==="cancel")closeSheet(o);
    if(b.dataset.x==="del"&&await confirmBox("¿Borrar este registro?","Borrar",true)){await del("events",ev.id);S.events=S.events.filter(z=>z.id!==ev.id);closeSheet(o);requestRender(true)}});
  f.addEventListener("submit",async x=>{x.preventDefault();const d=Object.fromEntries(new FormData(f));
    const rec={id:ev?ev.id:uid(),animalId,tipo:d.tipo,fecha:d.fecha,detalle:d.detalle.trim(),peso:d.tipo==="Peso"?d.peso:"",potrero:d.tipo==="Cambio de potrero"?d.potrero.trim():"",creado:ev?ev.creado:Date.now()};
    await put("events",rec);
    const a=byId(animalId);
    if(rec.potrero&&!ev){a.potrero=rec.potrero;await put("animals",a)}
    const n=parseInt(d.rep,10);
    if(!ev&&n>0){await put("reminders",{id:uid(),animalId,fecha:addDays(d.fecha,n),texto:rec.tipo+(rec.detalle?": "+rec.detalle.slice(0,40):"")+" (repetir)",hecho:false,creado:Date.now()})}
    await loadAll();closeSheet(o);toast("Guardado");requestRender(true)});
}
