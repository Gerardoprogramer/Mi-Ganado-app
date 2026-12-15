import type { RespaldoV1 } from "../model/types";
import { put, clear } from "../db/idb";
import { fmt } from "../lib/dates";
import { $, esc, closestFrom } from "../lib/dom";
import { drawBlob } from "../photos/process";
import { loadAll, requestRender } from "../state";
import { sheet, closeSheet, fondo } from "../ui/sheet";
import { toast } from "../ui/toast";
import { ArchivoDemasiadoGrande, MAX_ARCHIVO, RespaldoInvalido, validarRespaldo } from "./validar";

/** data URL ("data:image/jpeg;base64,...") a Blob. */
function d2b(u:string){const [h,b]=u.split(","),m=/data:([^;]+)/.exec(h)![1],bin=atob(b),n=bin.length,a=new Uint8Array(n);for(let i=0;i<n;i++)a[i]=bin.charCodeAt(i);return new Blob([a],{type:m})}
/** Miniatura de 360 px a partir de la foto completa. */
const hacerMiniatura=async(full:Blob)=>drawBlob(await createImageBitmap(full),360,.7);

/** Lee el texto de un archivo de respaldo. Lanza error si no es JSON o no pasa `validarRespaldo`. */
export function leerRespaldo(text:string):RespaldoV1{
  let data:unknown;
  try{data=JSON.parse(text)}catch(e){throw new RespaldoInvalido("el archivo no es JSON")}
  return validarRespaldo(data);
}
/** Revisa el tamaño del archivo antes de leerlo (no se carga en memoria si es demasiado grande) y lo valida. */
export async function leerArchivoRespaldo(file:Pick<Blob,"size"|"text">):Promise<RespaldoV1>{
  if(file.size>MAX_ARCHIVO)throw new ArchivoDemasiadoGrande("archivo de "+file.size+" bytes");
  return leerRespaldo(await file.text());
}
/**
 * Escribe un respaldo en la base. modo "rep" vacía antes las tablas (menos meta);
 * "mez" combina: put por id, así que un id repetido se sobrescribe.
 */
export async function aplicarRespaldo(data:RespaldoV1,modo:string,miniatura:(full:Blob)=>Promise<Blob>=hacerMiniatura){
  if(modo==="rep")for(const n of["animals","photos","full","events","reminders"] as const)await clear(n);
  for(const a of data.animals)await put("animals",a);
  for(const e of data.events||[])await put("events",e);
  for(const r of data.reminders||[])await put("reminders",r);
  for(const p of data.photos||[]){const full=d2b(p.data),thumb=await miniatura(full);
    await put("photos",{id:p.id,animalId:p.animalId,fecha:p.fecha,nota:p.nota||"",thumb,creado:p.creado||Date.now()});await put("full",{id:p.id,blob:full})}
}
/** HTML de la hoja que pregunta cómo restaurar. Todo dato del archivo pasa por esc(). */
export function hojaRestaurarHTML(data:RespaldoV1){
  const f=String(data.fecha||"").slice(0,10),cuando=/^\d{4}-\d{2}-\d{2}$/.test(f)?" Respaldo del "+fmt(f)+".":"";
  return'<h3>Restaurar respaldo</h3><p style="margin-top:-6px;color:var(--mut)">'+esc(Number(data.animals.length))+" animales y "+esc(Number(data.photos.length))+" fotos."+esc(cuando)+'</p><div class="btns" style="flex-direction:column"><button class="btn primary" data-x="rep">Reemplazar todo lo que hay ahora</button><button class="btn" data-x="mez">Combinar con lo que ya tengo</button><button class="btn" data-x="no">Cancelar</button></div>';
}
export async function restaurar(file:File){
  let data:RespaldoV1;
  try{data=await leerArchivoRespaldo(file)}catch(e){console.warn("Respaldo rechazado:",e);
    toast(e instanceof ArchivoDemasiadoGrande?"El archivo es demasiado grande ("+Math.round(file.size/1048576)+" MB). No se cambió nada.":"Ese archivo no es un respaldo válido de Mi Ganado. No se cambió nada.");return}
  const modo=await new Promise<string>(res=>{
    const s=sheet(hojaRestaurarHTML(data));
    const o=fondo(s);s.addEventListener("click",e=>{const b=closestFrom(e,"[data-x]");if(b){closeSheet(o);res(b.dataset.x!)}});o.addEventListener("click",e=>{if(e.target===o)res("no")});});
  if(modo==="no")return;
  toast("Restaurando… esto puede tardar");
  try{
    await aplicarRespaldo(data,modo);
    await loadAll();toast("Respaldo restaurado");requestRender(true);
  }catch(e){toast("No se pudo restaurar el respaldo")}
}
export function initRestoreInput(){
  $("#inRestore").addEventListener("change",e=>{const i=e.target as HTMLInputElement;const f=i.files![0];i.value="";if(f)restaurar(f)});
}
