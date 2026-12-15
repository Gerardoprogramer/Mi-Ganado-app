import "./styles/base.css";
import "./styles/app.css";
import { buildBackup, markBackup, descargar } from "./backup/export.js";
import { initRestoreInput } from "./backup/restore.js";
import { db, put, del, clear, setDB, openDB } from "./db/idb.js";
import { today, addMonths } from "./lib/dates.js";
import { $ } from "./lib/dom.js";
import { uid } from "./lib/text.js";
import { byId } from "./model/queries.js";
import { guardarFoto, initPhotoInputs } from "./photos/intake.js";
import { eventSheet } from "./sheets/event.js";
import { photoSheet } from "./sheets/photo.js";
import { remSheet } from "./sheets/reminder.js";
import { S, ui, loadAll, onRender, requestRender } from "./state.js";
import { openLightbox } from "./ui/lightbox.js";
import { confirmBox } from "./ui/sheet.js";
import { toast } from "./ui/toast.js";
import { viewAjustes, ajustesExtra } from "./views/ajustes.js";
import { viewAnimal } from "./views/animal.js";
import { viewForm } from "./views/form.js";
import { viewList, renderList } from "./views/list.js";
import { viewPend } from "./views/pendientes.js";
import { tabs } from "./views/tabs.js";

initPhotoInputs();
initRestoreInput();
/* ===== acciones ===== */
const go=h=>{location.hash=h};
document.addEventListener("click",async e=>{
  const t=e.target.closest("[data-act]");if(!t||t.closest(".overlay")||t.closest(".lb"))return;
  const act=t.dataset.act,id=t.dataset.id;const aid=currentId();
  switch(act){
    case"go":go(t.dataset.v);break;
    case"estado":ui.estado=t.dataset.v;render();break;
    case"photo-sheet":ui.target={type:"animal",id:aid};photoSheet();break;
    case"draft-cam":ui.target={type:"draft"};$("#inCam").click();break;
    case"draft-gal":ui.target={type:"draft"};$("#inGal").click();break;
    case"open-photo":openLightbox(aid,id);break;
    case"ev-new":eventSheet(aid);break;
    case"ev-edit":eventSheet(aid,S.events.find(x=>x.id===id));break;
    case"rem-new":remSheet(aid);break;
    case"rem-edit":remSheet(aid,S.reminders.find(x=>x.id===id));break;
    case"rem-toggle":{e.stopPropagation();const r=S.reminders.find(x=>x.id===id);r.hecho=!r.hecho;r.hechoFecha=r.hecho?today():null;await put("reminders",r);toast(r.hecho?"Hecho":"Pendiente otra vez");requestRender(true);break}
    case"del-animal":if(await confirmBox("¿Eliminar este animal con todas sus fotos y registros?","Eliminar",true)){
      for(const p of S.photos.filter(p=>p.animalId===aid)){await del("photos",p.id);await del("full",p.id)}
      for(const x of S.events.filter(x=>x.animalId===aid))await del("events",x.id);
      for(const x of S.reminders.filter(x=>x.animalId===aid))await del("reminders",x.id);
      await del("animals",aid);await loadAll();toast("Animal eliminado");go("")}break;
    case"bk-prepare":{const out=$("#bkout");out.innerHTML='<p>Preparando…</p>';
      try{ui.bk=await buildBackup();const mb=(ui.bk.size/1048576).toFixed(1);
        out.innerHTML='<p class="ok" style="margin:10px 0 4px">✓ Respaldo listo ('+mb+' MB)</p><button class="btn primary block" data-act="bk-share">Guardar / compartir archivo</button><button class="btn block" data-act="bk-dl">Descargar</button><p style="font-size:13px">En iPhone elige «Guardar en Archivos». En Android se guarda en Descargas.</p>'}
      catch(x){out.innerHTML='<p style="color:var(--bad)">No se pudo preparar el respaldo.</p>'}break}
    case"bk-share":{const f=ui.bk;if(!f)break;
      try{if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:"Respaldo Mi Ganado"});await markBackup();toast("Respaldo guardado")}else{descargar(f);await markBackup();toast("Respaldo descargado")}}
      catch(x){if(x&&x.name==="AbortError")break;descargar(f);await markBackup();toast("Respaldo descargado")}break}
    case"bk-dl":if(ui.bk){descargar(ui.bk);await markBackup();toast("Respaldo descargado")}break;
    case"restore":$("#inRestore").click();break;
    case"persist":try{const ok=await navigator.storage.persist();toast(ok?"Datos protegidos":"El navegador no lo permitió");ajustesExtra()}catch(x){}break;
    case"wipe":if(await confirmBox("¿Borrar TODOS los datos de este celular?","Borrar todo",true)&&await confirmBox("Esta acción no se puede deshacer. ¿Seguro?","Sí, borrar todo",true)){
      for(const n of["animals","photos","full","events","reminders","meta"])await clear(n);S.lastBackup=null;await loadAll();toast("Datos borrados");go("")}break;
  }
});
document.addEventListener("input",e=>{if(e.target.id==="q"){ui.q=e.target.value;renderList()}});
document.addEventListener("change",e=>{
  if(e.target.id==="fpot"){ui.potrero=e.target.value;e.target.classList.toggle("on",!!ui.potrero);renderList()}
  if(e.target.id==="f-est"){$("#salida").hidden=e.target.value==="finca";if(e.target.value!=="finca"&&!$("#f-ef").value)$("#f-ef").value=today()}
});
document.addEventListener("submit",async e=>{
  if(e.target.id!=="fa")return;e.preventDefault();
  const d=Object.fromEntries(new FormData(e.target)),id=currentId(),old=id?byId(id):null;
  const arete=d.arete.trim(),nombre=d.nombre.trim();
  if(!arete&&!nombre&&!d.areteOficial.trim()){toast("Escribe al menos el arete o el nombre");return}
  if(arete&&S.animals.some(a=>a.arete===arete&&a.id!==id&&a.estado==="finca")&&!await confirmBox("Ya tienes otro animal en finca con el arete "+arete+". ¿Guardar de todos modos?","Guardar"))return;
  let nac=d.nacimiento;if(!nac&&d.meses!==""&&+d.meses>=0)nac=addMonths(today(),-Math.round(+d.meses));
  const a=Object.assign(old||{id:uid(),creado:Date.now(),portadaId:null},{arete,nombre,areteOficial:d.areteOficial.trim(),sexo:d.sexo,raza:d.raza.trim(),nacimiento:nac||"",madre:d.madre.trim(),padre:d.padre.trim(),potrero:d.potrero.trim(),estado:d.estado,estadoFecha:d.estado==="finca"?"":d.estadoFecha,estadoNota:d.estado==="finca"?"":d.estadoNota.trim(),notas:d.notas.trim()});
  await put("animals",a);
  if(!old&&ui.draft){for(const p of ui.draft.photos){const pid=await guardarFoto(a.id,p,p.fecha);if(!a.portadaId)a.portadaId=pid}await put("animals",a)}
  ui.draft=null;await loadAll();toast("Guardado");go("animal-"+a.id);
});

/* ===== router ===== */
const currentId=()=>{const m=location.hash.slice(1).match(/^(?:animal|editar)-(.+)$/);return m?m[1]:null};
function render(keep){
  const h=location.hash.slice(1);const y=window.scrollY;
  const app=$("#app");let tab=null;
  if(!db){app.innerHTML='<div class="empty"><h2>No se pueden guardar datos</h2><p>Este navegador no permite el almacenamiento. Abre la página en Safari o Chrome normal (no en modo privado).</p></div>';tabs(null);return}
  if(h===""){app.innerHTML=viewList();renderList();tab="hato"}
  else if(h==="pendientes"){app.innerHTML=viewPend();tab="pendientes"}
  else if(h==="ajustes"){app.innerHTML=viewAjustes();tab="ajustes";ajustesExtra()}
  else if(h==="nuevo"){app.innerHTML=viewForm(null)}
  else if(/^editar-/.test(h)){app.innerHTML=viewForm(currentId())}
  else if(/^animal-/.test(h)){app.innerHTML=viewAnimal(currentId())}
  else{app.innerHTML=viewList();renderList();tab="hato"}
  tabs(tab);
  if(keep)window.scrollTo(0,y);else if(h===""&&ui.scroll)window.scrollTo(0,ui.scroll);else window.scrollTo(0,0);
}
let lastHash="";
window.addEventListener("hashchange",()=>{
  if(lastHash==="")ui.scroll=window.scrollY;
  lastHash=location.hash.slice(1);
  if(!/^editar-|^nuevo$/.test(lastHash))ui.draft=null;
  render();
});

/* ===== arranque ===== */
onRender(render);
(async()=>{
  try{setDB(await openDB());await loadAll()}catch(e){setDB(null)}
  lastHash=location.hash.slice(1);render();
  try{if(db&&navigator.storage&&navigator.storage.persist)navigator.storage.persist()}catch(e){}
  try{if("serviceWorker"in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register("sw.js").catch(()=>{})}catch(e){}
})();
