import type { FotoRespaldo, RespaldoV1 } from "../model/types";
import { getOne, put } from "../db/idb";
import { today } from "../lib/dates";
import { $ } from "../lib/dom";
import { S } from "../state";

const b2d=(b:Blob)=>new Promise<string>((r,j)=>{const f=new FileReader();f.onload=()=>r(f.result as string);f.onerror=()=>j(f.error);f.readAsDataURL(b)});
export async function buildBackup(){
  const photos:FotoRespaldo[]=[];
  // Si a una foto le falta la completa, va la miniatura: mejor chica que perdida.
  for(const p of S.photos){const f=await getOne("full",p.id),b=f?f.blob:p.thumb;if(b)photos.push({id:p.id,animalId:p.animalId,fecha:p.fecha,nota:p.nota,creado:p.creado,data:await b2d(b)})}
  const data:RespaldoV1={app:"mi-ganado",version:1,fecha:new Date().toISOString(),animals:S.animals,events:S.events,reminders:S.reminders,photos};
  return new File([JSON.stringify(data)],"mi-ganado-respaldo-"+today()+".json",{type:"application/json"});
}
export async function markBackup(){S.lastBackup=new Date().toISOString();
  // El archivo ya salió: si no se puede anotar la fecha (sin espacio), no es para fallar el respaldo.
  try{await put("meta",{k:"lastBackup",v:S.lastBackup})}catch(e){console.warn("No se pudo anotar la fecha del respaldo:",e)}const l=$("#lastbk");if(l)l.textContent="Último respaldo: hoy."}
export function descargar(f:File){const u=URL.createObjectURL(f),a=document.createElement("a");a.href=u;a.download=f.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)}
