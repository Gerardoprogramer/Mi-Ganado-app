import { put, enTransaccion } from "./idb";
import { S } from "../state";
import { byId } from "../model/queries";
import { uid } from "../lib/text";
import type { Animal, Foto, FotoCompleta, FotoProcesada } from "../model/types";

/** Foto ya procesada (completa y miniatura), lista para guardar. */
export type FotoNueva=FotoProcesada&{fecha:string;nota?:string};
/** Filas de `photos` y `full` (mismo id) para fotos nuevas de un animal. */
export function filasFotos(animalId:string,fotos:FotoNueva[]){
  return fotos.map(f=>{const id=uid();
    return{foto:{id,animalId,fecha:f.fecha,nota:f.nota||"",thumb:f.thumb,creado:Date.now()} as Foto,full:{id,blob:f.full} as FotoCompleta}});
}
/**
 * Guarda un animal (nuevo o editado) con sus fotos nuevas en una sola transacción:
 * si algo falla, no queda ni el animal ni ninguna foto, y se puede volver a intentar sin duplicar.
 * Si no tiene portada, la primera foto nueva pasa a serlo. Devuelve el animal tal como quedó guardado.
 */
export async function guardarAnimal(a:Animal,fotos:FotoNueva[]=[]){
  const filas=filasFotos(a.id,fotos);
  const guardado:Animal={...a,portadaId:a.portadaId??filas[0]?.foto.id??null};
  await enTransaccion(["animals","photos","full"],w=>{
    w.put("animals",guardado);
    for(const f of filas){w.put("photos",f.foto);w.put("full",f.full)}
  });
  return guardado;
}

const CAMBIO_POTRERO="Cambio de potrero";

/** Borra un animal con sus fotos (miniatura y completa), registros y recordatorios, en una sola transacción. */
export function borrarAnimal(aid:string){
  const fotos=S.photos.filter(p=>p.animalId===aid),evs=S.events.filter(x=>x.animalId===aid),rems=S.reminders.filter(x=>x.animalId===aid);
  return enTransaccion(["photos","full","events","reminders","animals"],w=>{
    for(const p of fotos){w.del("photos",p.id);w.del("full",p.id)}
    for(const x of evs)w.del("events",x.id);
    for(const x of rems)w.del("reminders",x.id);
    w.del("animals",aid);
  });
}
/** Vacía todas las tablas, incluida `meta`, en una sola transacción. */
export function borrarTodo(){
  return enTransaccion(["animals","photos","full","events","reminders","meta"],w=>{for(const n of["animals","photos","full","events","reminders","meta"] as const)w.clear(n)});
}
/** ¿El registro (antes o después de editarlo) es un cambio de potrero? */
export const esCambioPotrero=(...tipos:(string|undefined)[])=>tipos.includes(CAMBIO_POTRERO);
/**
 * Pone en el animal el potrero del "Cambio de potrero" más reciente de su historial
 * (por fecha y, si empatan, por hora de creación). Usa `S.events`, así que hay que llamarla
 * con S ya actualizado. Si no queda ningún cambio, deja el potrero como está:
 * el valor anterior a los cambios no se guarda en ningún lado.
 */
export async function sincronizarPotrero(animalId:string){
  const a=byId(animalId);if(!a)return;
  const ultimo=S.events.filter(e=>e.animalId===animalId&&e.tipo===CAMBIO_POTRERO&&e.potrero)
    .sort((x,y)=>y.fecha.localeCompare(x.fecha)||y.creado-x.creado)[0];
  if(ultimo&&a.potrero!==ultimo.potrero){a.potrero=ultimo.potrero;await put("animals",a)}
}
