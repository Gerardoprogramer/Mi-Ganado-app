import type { Recordatorio } from "../model/types";
import { today, fmt, daysDiff } from "../lib/dates";
import { esc } from "../lib/dom";
import { byId, nombreA } from "../model/queries";

export function fechaTag(f:string){const d=daysDiff(f,today());
  if(d<0)return'<span class="late">Vencido hace '+(-d)+(d===-1?" día":" días")+"</span>";
  if(d===0)return'<span class="today">Hoy</span>';
  if(d===1)return"Mañana";return esc(fmt(f))}

export function remRow(r:Recordatorio,showAnimal?:boolean){
  const a=byId(r.animalId);
  return'<div class="row" data-act="'+(showAnimal?"go":"rem-edit")+'" data-v="animal-'+esc(r.animalId)+'" data-id="'+esc(r.id)+'">'+
  '<button class="check '+(r.hecho?"done":"")+'" data-act="rem-toggle" data-id="'+esc(r.id)+'" aria-label="Marcar">'+(r.hecho?"✓":"")+"</button>"+
  '<div class="grow">'+(showAnimal&&a?'<div class="tp">'+esc(nombreA(a))+(a.nombre&&a.arete?" · "+esc(a.nombre):"")+"</div>":"")+'<div class="'+(showAnimal?"tx":"tp")+'">'+esc(r.texto)+'</div><div class="dt">'+(r.hecho?"Hecho "+esc(fmt(r.hechoFecha||r.fecha)):fechaTag(r.fecha))+"</div></div></div>";
}
