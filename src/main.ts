import "./styles/base.css";
import "./styles/app.css";
import { db, setDB, openDB, alCerrarPorVersion, setFalloBase, NoSeAbrio } from "./db/idb";
import { loadAll, requestRender } from "./state";
import { $ } from "./lib/dom";
import { tabs } from "./views/tabs";
import { avisoBaseHTML } from "./views/aviso";
import { initPhotoInputs } from "./photos/intake";
import { initRestoreInput } from "./backup/restore";
import { initActions } from "./actions";
import { initRouter, startRouter } from "./router";
import { registerSW } from "./pwa";

initPhotoInputs();
initRestoreInput();
initActions();
initRouter();

(async()=>{
  // Si otra ventana actualiza la base, esta cierra su conexión: quitar hojas abiertas y mostrar el aviso.
  alCerrarPorVersion(()=>{document.querySelectorAll(".overlay,.lb").forEach(x=>x.remove());document.body.classList.remove("noscroll");requestRender()});
  try{
    setDB(await openDB(()=>{$("#app").innerHTML=avisoBaseHTML("bloqueada");tabs(null)}));
    await loadAll();
  }catch(e){console.warn("No se pudo abrir la base:",e);db?.close();setDB(null);setFalloBase(e instanceof NoSeAbrio?e.motivo:"error")}
  startRouter();
  try{if(db&&navigator.storage&&navigator.storage.persist)navigator.storage.persist()}catch(e){}
  registerSW();
})();
