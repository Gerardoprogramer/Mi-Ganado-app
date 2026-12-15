import { getAll, getOne } from "./db/idb.js";

/** Copia en memoria de la base. */
export const S={animals:[],photos:[],events:[],reminders:[],lastBackup:null};
/** Estado de la interfaz: búsqueda, filtros, scroll, borrador de animal nuevo, destino de fotos, respaldo preparado. */
export const ui={q:"",estado:"finca",potrero:"",scroll:0,draft:null,target:null,bk:null};

export async function loadAll(){
  S.animals=await getAll("animals");S.photos=await getAll("photos");
  S.events=await getAll("events");S.reminders=await getAll("reminders");
  const m=await getOne("meta","lastBackup");S.lastBackup=m?m.v:null;
}

// El router registra su render aquí; así los demás módulos no lo importan.
let renderFn=()=>{};
export const onRender=fn=>{renderFn=fn};
/** Vuelve a pintar la pantalla actual. `keep` = conservar el scroll. */
export const requestRender=keep=>renderFn(keep);
