import "./styles/base.css";
import "./styles/app.css";
import { db, setDB, openDB } from "./db/idb.js";
import { loadAll } from "./state.js";
import { initPhotoInputs } from "./photos/intake.js";
import { initRestoreInput } from "./backup/restore.js";
import { initActions } from "./actions.js";
import { initRouter, startRouter } from "./router.js";
import { registerSW } from "./pwa.js";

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
