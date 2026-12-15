import { S } from "../state.js";
import { today } from "../lib/dates.js";

export const byId=id=>S.animals.find(a=>a.id===id);
export const photosOf=id=>S.photos.filter(p=>p.animalId===id).sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.creado-b.creado);
export const coverOf=a=>{const ph=photosOf(a.id);return ph.find(p=>p.id===a.portadaId)||ph[ph.length-1]||null};
export const nombreA=a=>a.arete?"Arete "+a.arete:(a.nombre||"Sin identificar");
/** Recordatorios sin hacer de animales en finca, por fecha. */
export const pendientes=()=>S.reminders.filter(r=>!r.hecho&&byId(r.animalId)&&byId(r.animalId).estado==="finca").sort((a,b)=>a.fecha.localeCompare(b.fecha));
export const urgentes=()=>pendientes().filter(r=>r.fecha<=today()).length;
