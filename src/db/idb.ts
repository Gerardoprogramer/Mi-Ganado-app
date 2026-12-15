import { DB_NAME, DB_VERSION, upgrade } from "./schema";
import type { Tabla, Tablas } from "../model/types";

/** Conexión abierta, o null si el navegador no permite guardar datos. */
export let db:IDBDatabase|null=null;
export const setDB=(d:IDBDatabase|null)=>{db=d};

export function openDB(){return new Promise<IDBDatabase>((res,rej)=>{
  if(!window.indexedDB)return rej(new Error("sin indexedDB"));
  const r=indexedDB.open(DB_NAME,DB_VERSION);
  r.onupgradeneeded=e=>upgrade(r.result,e.oldVersion);
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);r.onblocked=()=>rej(new Error("bloqueada"));});}
const rq=<T>(r:IDBRequest)=>new Promise<T>((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const store=(n:Tabla,m:IDBTransactionMode="readonly")=>db!.transaction(n,m).objectStore(n);
export const getAll=<T extends Tabla>(n:T)=>rq<Tablas[T][]>(store(n).getAll());
export const getOne=<T extends Tabla>(n:T,k:IDBValidKey)=>rq<Tablas[T]|undefined>(store(n).get(k));
export const put=<T extends Tabla>(n:T,v:Tablas[T])=>rq<IDBValidKey>(store(n,"readwrite").put(v));
export const del=(n:Tabla,k:IDBValidKey)=>rq<undefined>(store(n,"readwrite").delete(k));
export const clear=(n:Tabla)=>rq<undefined>(store(n,"readwrite").clear());

/** Escrituras dentro de `enTransaccion`. No devuelven nada: el resultado es el de toda la transacción. */
export interface Escritura {
  put<T extends Tabla>(n:T,v:Tablas[T]):void;
  del(n:Tabla,k:IDBValidKey):void;
  clear(n:Tabla):void;
}
/**
 * Hace todas las escrituras de `fn` en una sola transacción readwrite: o se guardan todas o ninguna.
 * `fn` tiene que ser síncrona (una transacción de IndexedDB se cierra sola al esperar otra cosa):
 * prepara antes todo lo que requiera `await`.
 */
export function enTransaccion(tablas:Tabla[],fn:(w:Escritura)=>void){return new Promise<void>((res,rej)=>{
  const tx=db!.transaction(tablas,"readwrite");
  tx.oncomplete=()=>res();
  tx.onabort=()=>rej(tx.error??new Error("transacción cancelada"));
  try{fn({put:(n,v)=>{tx.objectStore(n).put(v)},del:(n,k)=>{tx.objectStore(n).delete(k)},clear:n=>{tx.objectStore(n).clear()}})}
  catch(e){rej(e);tx.abort()}
});}
