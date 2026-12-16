import { soltarBorrador } from "./photos/urls";
import { $ } from "./lib/dom";
import { db, falloBase } from "./db/idb";
import { avisoBaseHTML } from "./views/aviso";
import { ui, onRender } from "./state";
import { currentId } from "./nav";
import { tabs } from "./views/tabs";
import { viewList, renderList } from "./views/list";
import { viewPend } from "./views/pendientes";
import { viewAjustes, ajustesExtra } from "./views/ajustes";
import { viewForm } from "./views/form";
import { viewAnimal } from "./views/animal";
import { avisarCambio } from "./lib/ocupado";
import { claveFoco, enfocar } from "./ui/ventana";

// Rutas: "" hato, #pendientes, #ajustes (Respaldo), #nuevo, #animal-<id>, #editar-<id>.
export function render(keep?:boolean){
  const h=location.hash.slice(1);const y=window.scrollY;
  const app=$("#app");let tab:"hato"|"pendientes"|"ajustes"|null=null;
  // Al volver a pintar la misma pantalla, el foco sigue en el botón equivalente (si no, se perdería en body).
  const clave=keep&&app.contains(document.activeElement)?claveFoco(document.activeElement):null;
  if(!db){app.innerHTML=avisoBaseHTML(falloBase??"sin-soporte");tabs(null);return}
  if(h===""){app.innerHTML=viewList();renderList();tab="hato"}
  else if(h==="pendientes"){app.innerHTML=viewPend();tab="pendientes"}
  else if(h==="ajustes"){app.innerHTML=viewAjustes();tab="ajustes";ajustesExtra()}
  else if(h==="nuevo"){app.innerHTML=viewForm(null)}
  else if(/^editar-/.test(h)){app.innerHTML=viewForm(currentId())}
  else if(/^animal-/.test(h)){app.innerHTML=viewAnimal(currentId())}
  else{app.innerHTML=viewList();renderList();tab="hato"}
  tabs(tab);
  if(clave)enfocar(app.querySelector<HTMLElement>(clave));
  if(keep)window.scrollTo(0,y);else if(h===""&&ui.scroll)window.scrollTo(0,ui.scroll);else window.scrollTo(0,0);
  avisarCambio();
}
let lastHash="";
/** Registra render en el estado y escucha cambios de hash. Guarda el scroll de la lista al salir de ella. */
export function initRouter(){
  onRender(render);
  window.addEventListener("hashchange",()=>{
    if(lastHash==="")ui.scroll=window.scrollY;
    lastHash=location.hash.slice(1);
    if(!/^editar-|^nuevo$/.test(lastHash)){ui.draft=null;soltarBorrador()}
    render();
  });
}
/** Primer render al arrancar. */
export function startRouter(){lastHash=location.hash.slice(1);render()}
