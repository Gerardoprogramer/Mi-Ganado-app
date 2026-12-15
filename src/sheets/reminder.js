import { put, del } from "../db/idb.js";
import { today, addDays, addMonths } from "../lib/dates.js";
import { $, esc } from "../lib/dom.js";
import { uid } from "../lib/text.js";
import { S, loadAll, requestRender } from "../state.js";
import { sheet, closeSheet, confirmBox } from "../ui/sheet.js";
import { toast } from "../ui/toast.js";

export function remSheet(animalId,r){
  const e=r||{fecha:addDays(today(),30),texto:""};
  const s=sheet('<h3>'+(r?"Editar recordatorio":"Nuevo recordatorio")+'</h3><form autocomplete="off">'+
  '<div class="fld"><label for="r-tx">¿Qué hay que hacer?</label><input id="r-tx" name="texto" value="'+esc(e.texto)+'" placeholder="Ej. Vacuna contra aftosa" required></div>'+
  '<div class="fld"><label for="r-f">Fecha</label><input id="r-f" type="date" name="fecha" value="'+e.fecha+'" required><div class="quick"><button type="button" data-q="d:7">1 semana</button><button type="button" data-q="d:15">15 días</button><button type="button" data-q="m:1">1 mes</button><button type="button" data-q="m:3">3 meses</button><button type="button" data-q="m:6">6 meses</button></div></div>'+
  '<div class="btns">'+(r?'<button type="button" class="btn danger" data-x="del">Borrar</button>':'<button type="button" class="btn" data-x="cancel">Cancelar</button>')+'<button class="btn primary" type="submit">Guardar</button></div></form>');
  const o=s.parentNode,f=$("form",s);
  s.addEventListener("click",async x=>{
    const q=x.target.closest("[data-q]");if(q){const [k,n]=q.dataset.q.split(":");$("#r-f",s).value=k==="d"?addDays(today(),+n):addMonths(today(),+n);return}
    const b=x.target.closest("[data-x]");if(!b)return;
    if(b.dataset.x==="cancel")closeSheet(o);
    if(b.dataset.x==="del"&&await confirmBox("¿Borrar este recordatorio?","Borrar",true)){await del("reminders",r.id);S.reminders=S.reminders.filter(z=>z.id!==r.id);closeSheet(o);requestRender(true)}});
  f.addEventListener("submit",async x=>{x.preventDefault();const d=Object.fromEntries(new FormData(f));
    await put("reminders",{id:r?r.id:uid(),animalId,fecha:d.fecha,texto:d.texto.trim(),hecho:r?r.hecho:false,hechoFecha:r?r.hechoFecha:null,creado:r?r.creado:Date.now()});
    await loadAll();closeSheet(o);toast("Guardado");requestRender(true)});
}
