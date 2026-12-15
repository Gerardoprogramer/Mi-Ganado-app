/** Caché del service worker escrito a mano (antes de Vite). Workbox no la conoce, así que se borra aquí. */
const CACHE_VIEJA="mi-ganado-v1";

/** Registra el service worker generado por vite-plugin-pwa (solo por http/https). */
export function registerSW():void{
  try{if("serviceWorker"in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register("sw.js").catch(()=>{})}catch(e){}
  try{if("caches"in window)caches.delete(CACHE_VIEJA).catch(()=>{})}catch(e){}
}
