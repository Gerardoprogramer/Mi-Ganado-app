import type { Animal, Evento, Foto, FotoCompleta, FotoProcesada, Recordatorio, RespaldoV1 } from "../model/types";
import { enTransaccion } from "../db/idb";
import { fmt } from "../lib/dates";
import { $, esc, closestFrom } from "../lib/dom";
import { procesarFoto } from "../photos/process";
import { olvidarMiniaturas } from "../photos/urls";
import { S, loadAll, requestRender } from "../state";
import { sheet, closeSheet, confirmBox, fondo } from "../ui/sheet";
import { toast, avisarFallo } from "../ui/toast";
import { faltaEspacio } from "../db/errores";
import { ArchivoDemasiadoGrande, MAX_ARCHIVO, RespaldoInvalido, validarRespaldo } from "./validar";

const TABLAS_RESPALDO=["animals","photos","full","events","reminders"] as const;

/** data URL ("data:image/jpeg;base64,...") a Blob. */
function d2b(u:string){const b=u.slice(u.indexOf(",")+1),bin=atob(b),n=bin.length,a=new Uint8Array(n);for(let i=0;i<n;i++)a[i]=bin.charCodeAt(i);return a}
/** ¿Empieza como un JPEG (FF D8 FF)? */
export const esJPEG=(a:Uint8Array)=>a.length>3&&a[0]===0xff&&a[1]===0xd8&&a[2]===0xff;
/**
 * Bytes de una foto del respaldo a Blob. Rechaza lo que no sea JPEG y fuerza el tipo image/jpeg,
 * sin importar lo que diga la data URL: así un blob: nunca se abre como HTML.
 */
export function fotoDeRespaldo(u:string){const a=d2b(u);if(!esJPEG(a))throw new RespaldoInvalido("la foto no es un JPEG");return new Blob([a],{type:"image/jpeg"})}
/**
 * Cómo se procesa cada foto del respaldo: se vuelve a codificar con canvas (1400 px, JPEG 0.78)
 * para que no quede nada del archivo original (metadatos, datos escondidos) y se hace la miniatura.
 */
export type ProcesarFoto=(full:Blob)=>Promise<FotoProcesada>;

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
/** Filas listas para guardar, ya decodificadas y con miniatura. */
export interface FilasRespaldo{animals:Animal[];events:Evento[];reminders:Recordatorio[];photos:Foto[];full:FotoCompleta[]}
/** Decodifica, revisa y vuelve a codificar las fotos y genera las miniaturas en memoria, sin tocar la base. Lanza si alguna foto falla. */
export async function prepararRespaldo(data:RespaldoV1,procesar:ProcesarFoto=procesarFoto):Promise<FilasRespaldo>{
  const photos:Foto[]=[],full:FotoCompleta[]=[];
  for(const p of data.photos){const pf=await procesar(fotoDeRespaldo(p.data)),blob=pf.full,thumb=pf.thumb;
    photos.push({id:p.id,animalId:p.animalId,fecha:p.fecha,nota:p.nota||"",thumb,creado:p.creado||Date.now()});full.push({id:p.id,blob})}
  return{animals:data.animals,events:data.events,reminders:data.reminders,photos,full};
}
/**
 * Guarda las filas en una sola transacción: si algo falla (incluido quedarse sin espacio), no cambia nada.
 * modo "rep" vacía antes las tablas (menos meta); "mez" combina: put por id, así que un id repetido se sobrescribe.
 */
export function escribirRespaldo(f:FilasRespaldo,modo:string){
  return enTransaccion([...TABLAS_RESPALDO],w=>{
    if(modo==="rep")for(const n of TABLAS_RESPALDO)w.clear(n);
    for(const a of f.animals)w.put("animals",a);
    for(const e of f.events)w.put("events",e);
    for(const r of f.reminders)w.put("reminders",r);
    for(const p of f.photos)w.put("photos",p);
    for(const x of f.full)w.put("full",x);
  });
}
/** Restaura un respaldo ya validado: primero lo prepara todo en memoria y después lo escribe de una vez. */
export async function aplicarRespaldo(data:RespaldoV1,modo:string,procesar:ProcesarFoto=procesarFoto){
  await escribirRespaldo(await prepararRespaldo(data,procesar),modo);
}
/**
 * Cuánto ocupará más o menos el respaldo ya guardado: las fotos (base64 a bytes, más un 15 % por
 * las miniaturas y la base) y el resto de los datos. Al reemplazar también se cuenta todo: mientras
 * se guarda, lo viejo y lo nuevo conviven hasta que termina la transacción.
 */
export function bytesRespaldo(data:RespaldoV1){
  let fotos=0;for(const p of data.photos)fotos+=p.data.length*0.75;
  const resto=JSON.stringify([data.animals,data.events,data.reminders]).length*2;
  return Math.ceil(fotos*1.15+resto);
}
/** Lo que ya hay en el celular, tabla por tabla (como `S`). */
type Actual={[K in "animals"|"events"|"reminders"|"photos"]:{id:string}[]};
/** Cuántas filas del archivo tienen un id que ya existe en el celular: al combinar, esas se sobrescriben. */
export function contarReemplazos(data:RespaldoV1,actual:Actual){
  let n=0;
  for(const t of ["animals","events","reminders","photos"] as const){const ids=new Set(actual[t].map(x=>x.id));for(const x of data[t])if(ids.has(x.id))n++}
  return n;
}
/** HTML de la hoja que pregunta cómo restaurar. Todo dato del archivo pasa por esc(). */
export function hojaRestaurarHTML(data:RespaldoV1){
  const f=String(data.fecha||"").slice(0,10),cuando=/^\d{4}-\d{2}-\d{2}$/.test(f)?" Respaldo del "+fmt(f)+".":"";
  return'<h3>Restaurar respaldo</h3><p class="hoja-sub">'+esc(Number(data.animals.length))+" animales y "+esc(Number(data.photos.length))+" fotos."+esc(cuando)+'</p><div class="btns col"><button class="btn primary" data-x="rep">Reemplazar todo lo que hay ahora</button><button class="btn" data-x="mez">Combinar con lo que ya tengo</button><button class="btn" data-x="no">Cancelar</button></div>';
}
export async function restaurar(file:File){
  let data:RespaldoV1;
  try{data=await leerArchivoRespaldo(file)}catch(e){console.warn("Respaldo rechazado:",e);
    toast(e instanceof ArchivoDemasiadoGrande?"El archivo es demasiado grande ("+Math.round(file.size/1048576)+" MB). No se cambió nada.":"Ese archivo no es un respaldo válido de Mi Ganado. No se cambió nada.");return}
  const modo=await new Promise<string>(res=>{
    const s=sheet(hojaRestaurarHTML(data));
    const o=fondo(s);s.addEventListener("click",e=>{const b=closestFrom(e,"[data-x]");if(b){closeSheet(o);res(b.dataset.x!)}});o.addEventListener("click",e=>{if(e.target===o)res("no")});});
  if(modo==="no")return;
  if(modo==="mez"){const n=contarReemplazos(data,S);
    if(n&&!await confirmBox((n===1?"Se va a reemplazar 1 registro":"Se van a reemplazar "+n+" registros")+" de este celular con los del archivo. ¿Combinar de todos modos?","Combinar"))return}
  const falta=await faltaEspacio(bytesRespaldo(data));
  if(falta){toast("No hay espacio suficiente en el celular para este respaldo: faltan unos "+Math.max(1,Math.ceil(falta/1048576))+" MB. Libera espacio (fotos, videos o apps que no uses) y vuelve a intentar. No se cambió nada.",8000);return}
  toast("Restaurando… esto puede tardar");
  try{
    await aplicarRespaldo(data,modo);
    olvidarMiniaturas();await loadAll();toast("Respaldo restaurado");requestRender(true);
  }catch(e){avisarFallo(e,"No se pudo restaurar el respaldo. No se cambió nada.")}
}
export function initRestoreInput(){
  $("#inRestore").addEventListener("change",e=>{const i=e.target as HTMLInputElement;const f=i.files![0];i.value="";if(f)restaurar(f)});
}
