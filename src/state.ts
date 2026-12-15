import { getAll, getOne } from "./db/idb";
import { podarMiniaturas } from "./photos/urls";
import type { Animal, Evento, Foto, FotoProcesada, Recordatorio } from "./model/types";

/** Copia en memoria de la base. */
export const S={
  animals:[] as Animal[],
  photos:[] as Foto[],
  events:[] as Evento[],
  reminders:[] as Recordatorio[],
  /** Fecha ISO del último respaldo, o null. */
  lastBackup:null as string|null,
};

/** Fotos tomadas en el formulario de animal nuevo, antes de guardarlo. */
export interface Borrador { forId:string|null; photos:(FotoProcesada&{fecha:string})[] }
/** A dónde van las fotos de la cámara o la galería. */
export type DestinoFoto={type:"draft"}|{type:"animal";id:string|null};

/** Estado de la interfaz. */
export const ui={
  q:"",
  estado:"finca" as "finca"|"vendido"|"muerto"|"todos",
  potrero:"",
  /** Scroll de la lista al salir de ella. */
  scroll:0,
  draft:null as Borrador|null,
  target:null as DestinoFoto|null,
  /** Respaldo preparado y listo para compartir o descargar. */
  bk:null as File|null,
};

export async function loadAll(){
  S.animals=await getAll("animals");S.photos=await getAll("photos");
  S.events=await getAll("events");S.reminders=await getAll("reminders");
  const m=await getOne("meta","lastBackup");S.lastBackup=m&&m.k==="lastBackup"?m.v:null;
  podarMiniaturas(new Set(S.photos.map(p=>p.id)));
}

// El router registra su render aquí; así los demás módulos no lo importan.
let renderFn:(keep?:boolean)=>void=()=>{};
export const onRender=(fn:(keep?:boolean)=>void)=>{renderFn=fn};
/** Vuelve a pintar la pantalla actual. `keep` = conservar el scroll. */
export const requestRender=(keep?:boolean)=>renderFn(keep);
