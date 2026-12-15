import { S } from "../state";
import { today } from "../lib/dates";
import type { Animal } from "./types";

export const byId=(id:string|null)=>S.animals.find(a=>a.id===id);
export const photosOf=(id:string|null)=>S.photos.filter(p=>p.animalId===id).sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.creado-b.creado);
export const coverOf=(a:Animal)=>{const ph=photosOf(a.id);return ph.find(p=>p.id===a.portadaId)||ph[ph.length-1]||null};
export const nombreA=(a:Animal)=>a.arete?"Arete "+a.arete:(a.nombre||"Sin identificar");
/** Recordatorios sin hacer de animales en finca, por fecha. */
export const pendientes=()=>S.reminders.filter(r=>!r.hecho&&byId(r.animalId)&&byId(r.animalId)!.estado==="finca").sort((a,b)=>a.fecha.localeCompare(b.fecha));
export const urgentes=()=>pendientes().filter(r=>r.fecha<=today()).length;
