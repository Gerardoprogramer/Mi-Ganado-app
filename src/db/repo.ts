import { del, clear, put } from "./idb";
import { S } from "../state";
import { byId } from "../model/queries";

const CAMBIO_POTRERO="Cambio de potrero";

/** Borra un animal con sus fotos (miniatura y completa), registros y recordatorios. */
export async function borrarAnimal(aid:string){
  for(const p of S.photos.filter(p=>p.animalId===aid)){await del("photos",p.id);await del("full",p.id)}
  for(const x of S.events.filter(x=>x.animalId===aid))await del("events",x.id);
  for(const x of S.reminders.filter(x=>x.animalId===aid))await del("reminders",x.id);
  await del("animals",aid);
}
/** Vacía todas las tablas, incluida `meta`. */
export async function borrarTodo(){
  for(const n of["animals","photos","full","events","reminders","meta"] as const)await clear(n);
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
