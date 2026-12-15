import { DB_NAME, DB_VERSION, upgrade } from "./schema.js";

/** Conexión abierta, o null si el navegador no permite guardar datos. */
export let db=null;
export const setDB=d=>{db=d};

export function openDB(){return new Promise((res,rej)=>{
  if(!window.indexedDB)return rej(new Error("sin indexedDB"));
  const r=indexedDB.open(DB_NAME,DB_VERSION);
  r.onupgradeneeded=e=>upgrade(r.result,e.oldVersion);
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);r.onblocked=()=>rej(new Error("bloqueada"));});}
const rq=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const store=(n,m="readonly")=>db.transaction(n,m).objectStore(n);
export const getAll=n=>rq(store(n).getAll());
export const getOne=(n,k)=>rq(store(n).get(k));
export const put=(n,v)=>rq(store(n,"readwrite").put(v));
export const del=(n,k)=>rq(store(n,"readwrite").delete(k));
export const clear=n=>rq(store(n,"readwrite").clear());
