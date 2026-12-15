/** Registra el service worker (solo por http/https). */
export function registerSW(){
  try{if("serviceWorker"in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register("sw.js").catch(()=>{})}catch(e){}
}
