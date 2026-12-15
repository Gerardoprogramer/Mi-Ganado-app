import type { DatosV2, FotoMeta } from "../model/types";
import { getOne, put } from "../db/idb";
import { today } from "../lib/dates";
import { $ } from "../lib/dom";
import { S } from "../state";
import { toast } from "../ui/toast";
import { crearZip, type EntradaNueva } from "./zip";

/** Nombre del archivo de respaldo: mi-ganado-respaldo-AAAA-MM-DD.zip (fecha local). */
export const nombreRespaldo=(hoy=today())=>"mi-ganado-respaldo-"+hoy+".zip";

/**
 * Respaldo v2: un ZIP sin compresión con datos.json (animales, registros, recordatorios y los datos
 * de cada foto) y la foto completa de cada una en fotos/<id>.jpg. Las fotos no se copian a memoria:
 * se leen de a una solo para calcular su CRC y el archivo final las referencia.
 * Si a una foto le falta la completa, va la miniatura: mejor chica que perdida.
 */
export async function buildBackup(ahora=new Date(),alAvanzar?:(hechas:number,total:number)=>void){
  const photos:FotoMeta[]=[],fotos:EntradaNueva[]=[];
  for(const p of S.photos){
    const f=await getOne("full",p.id),b=f?f.blob:p.thumb;if(!b)continue;
    photos.push({id:p.id,animalId:p.animalId,fecha:p.fecha,nota:p.nota,creado:p.creado});
    fotos.push({nombre:"fotos/"+p.id+".jpg",datos:b});
  }
  const datos:DatosV2={app:"mi-ganado",version:2,fecha:ahora.toISOString(),animals:S.animals,events:S.events,reminders:S.reminders,photos};
  const zip=await crearZip([{nombre:"datos.json",datos:new TextEncoder().encode(JSON.stringify(datos))},...fotos],ahora,
    alAvanzar&&((h,t)=>alAvanzar(Math.max(0,h-1),t-1)));
  return new File([zip],nombreRespaldo(),{type:"application/zip"});
}
export async function markBackup(){S.lastBackup=new Date().toISOString();
  // El archivo ya salió: si no se puede anotar la fecha (sin espacio), no es para fallar el respaldo.
  try{await put("meta",{k:"lastBackup",v:S.lastBackup})}catch(e){console.warn("No se pudo anotar la fecha del respaldo:",e)}const l=$("#lastbk");if(l)l.textContent="Último respaldo: hoy."}
export function descargar(f:File){const u=URL.createObjectURL(f),a=document.createElement("a");a.href=u;a.download=f.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)}
/**
 * Entrega el archivo: la hoja de compartir del celular (en iPhone, «Guardar en Archivos») o, si no
 * se puede, una descarga. Anota la fecha del respaldo. Devuelve false si el usuario canceló.
 */
export async function entregarRespaldo(f:File){
  try{if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:"Respaldo Mi Ganado"});await markBackup();toast("Respaldo guardado");return true}}
  catch(x){if(x&&(x as Error).name==="AbortError")return false}
  descargar(f);await markBackup();toast("Respaldo descargado");return true;
}
