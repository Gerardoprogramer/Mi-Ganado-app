import { getOne, put } from "../db/idb.js";
import { today } from "../lib/dates.js";
import { $ } from "../lib/dom.js";
import { S } from "../state.js";

const b2d=b=>new Promise((r,j)=>{const f=new FileReader();f.onload=()=>r(f.result);f.onerror=()=>j(f.error);f.readAsDataURL(b)});
export async function buildBackup(){
  const photos=[];
  for(const p of S.photos){const f=await getOne("full",p.id);if(f)photos.push({id:p.id,animalId:p.animalId,fecha:p.fecha,nota:p.nota,creado:p.creado,data:await b2d(f.blob)})}
  const data={app:"mi-ganado",version:1,fecha:new Date().toISOString(),animals:S.animals,events:S.events,reminders:S.reminders,photos};
  return new File([JSON.stringify(data)],"mi-ganado-respaldo-"+today()+".json",{type:"application/json"});
}
export async function markBackup(){S.lastBackup=new Date().toISOString();await put("meta",{k:"lastBackup",v:S.lastBackup});const l=$("#lastbk");if(l)l.textContent="Último respaldo: hoy."}
export function descargar(f){const u=URL.createObjectURL(f),a=document.createElement("a");a.href=u;a.download=f.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)}
