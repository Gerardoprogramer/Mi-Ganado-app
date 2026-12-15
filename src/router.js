import { $ } from "./lib/dom.js";
import { db } from "./db/idb.js";
import { ui, onRender } from "./state.js";
import { currentId } from "./nav.js";
import { tabs } from "./views/tabs.js";
import { viewList, renderList } from "./views/list.js";
import { viewPend } from "./views/pendientes.js";
import { viewAjustes, ajustesExtra } from "./views/ajustes.js";
import { viewForm } from "./views/form.js";
import { viewAnimal } from "./views/animal.js";

// Rutas: "" hato, #pendientes, #ajustes (Respaldo), #nuevo, #animal-<id>, #editar-<id>.
export function render(keep){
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
/** Registra render en el estado y escucha cambios de hash. Guarda el scroll de la lista al salir de ella. */
export function initRouter(){
  onRender(render);
  window.addEventListener("hashchange",()=>{
    if(lastHash==="")ui.scroll=window.scrollY;
    lastHash=location.hash.slice(1);
    if(!/^editar-|^nuevo$/.test(lastHash))ui.draft=null;
    render();
  });
}
/** Primer render al arrancar. */
export function startRouter(){lastHash=location.hash.slice(1);render()}
