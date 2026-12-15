import { put, clear } from "../db/idb.js";
import { fmt } from "../lib/dates.js";
import { $, esc } from "../lib/dom.js";
import { drawBlob } from "../photos/process.js";
import { loadAll, requestRender } from "../state.js";
import { sheet, closeSheet } from "../ui/sheet.js";
import { toast } from "../ui/toast.js";

function d2b(u){const [h,b]=u.split(","),m=/data:([^;]+)/.exec(h)[1],bin=atob(b),n=bin.length,a=new Uint8Array(n);for(let i=0;i<n;i++)a[i]=bin.charCodeAt(i);return new Blob([a],{type:m})}
export async function restaurar(file){
  let data;
  try{data=JSON.parse(await file.text());if(data.app!=="mi-ganado")throw 0}catch(e){toast("Ese archivo no es un respaldo de Mi Ganado");return}
  const modo=await new Promise(res=>{
    const s=sheet('<h3>Restaurar respaldo</h3><p style="margin-top:-6px;color:var(--mut)">'+data.animals.length+" animales y "+data.photos.length+' fotos. Respaldo del '+esc(fmt((data.fecha||"").slice(0,10)))+'.</p><div class="btns" style="flex-direction:column"><button class="btn primary" data-x="rep">Reemplazar todo lo que hay ahora</button><button class="btn" data-x="mez">Combinar con lo que ya tengo</button><button class="btn" data-x="no">Cancelar</button></div>');
    const o=s.parentNode;s.addEventListener("click",e=>{const b=e.target.closest("[data-x]");if(b){closeSheet(o);res(b.dataset.x)}});o.addEventListener("click",e=>{if(e.target===o)res("no")});});
  if(modo==="no")return;
  toast("Restaurando… esto puede tardar");
  try{
    if(modo==="rep")for(const n of["animals","photos","full","events","reminders"])await clear(n);
    for(const a of data.animals)await put("animals",a);
    for(const e of data.events||[])await put("events",e);
    for(const r of data.reminders||[])await put("reminders",r);
    for(const p of data.photos||[]){const full=d2b(p.data),b=await createImageBitmap(full),thumb=await drawBlob(b,360,.7);
      await put("photos",{id:p.id,animalId:p.animalId,fecha:p.fecha,nota:p.nota||"",thumb,creado:p.creado||Date.now()});await put("full",{id:p.id,blob:full})}
    await loadAll();toast("Respaldo restaurado");requestRender(true);
  }catch(e){toast("No se pudo restaurar el respaldo")}
}
export function initRestoreInput(){
  $("#inRestore").addEventListener("change",e=>{const f=e.target.files[0];e.target.value="";if(f)restaurar(f)});
}
