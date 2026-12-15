import "./styles/base.css";
import "./styles/app.css";
import { db, setDB, openDB } from "./db/idb";
import { loadAll } from "./state";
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
  try{setDB(await openDB());await loadAll()}catch(e){setDB(null)}
  startRouter();
  try{if(db&&navigator.storage&&navigator.storage.persist)navigator.storage.persist()}catch(e){}
  registerSW();
})();
