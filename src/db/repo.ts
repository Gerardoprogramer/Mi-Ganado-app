import { del, clear } from "./idb";
import { S } from "../state";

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
