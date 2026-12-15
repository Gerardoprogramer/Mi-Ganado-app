/** Registra el service worker (solo por http/https). */
export function registerSW():void{
  try{if("serviceWorker"in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register("sw.js").catch(()=>{})}catch(e){}
}
