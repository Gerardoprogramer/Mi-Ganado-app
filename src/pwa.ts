// Service worker y versiones nuevas de la app.
//
// La versión nueva se descarga sola y queda esperando. La app avisa «Hay una versión nueva» con el
// botón Actualizar (ui/version.ts), y solo al tocarlo se activa y la página se recarga. Nunca se
// recarga sola: podría cortar un respaldo o perder lo que se estaba escribiendo. Si el usuario no la
// toca, entra igual la próxima vez que se abra la app desde cero.
//
// iPhone: la app instalada suele volver de segundo plano sin recargar, así que el navegador casi no
// revisa si hay versión nueva. Por eso se revisa también al volver a la app, como mucho cada hora.
// Con mala señal la revisión queda colgada en segundo plano y no traba nada.
import { montarAvisoVersion } from "./ui/version";

/** Caché del service worker escrito a mano (antes de Vite). Workbox no la conoce, así que se borra aquí. */
const CACHE_VIEJA = "mi-ganado-v1";
/** Marca de que en este celular ya corre una versión con el aviso (la lee public/sw-transicion.js). */
export const CACHE_AJUSTES = "mi-ganado-ajustes";
export async function marcarAvisoVersion(scope: string, c: Pick<CacheStorage, "open"> = caches) {
  const cache = await c.open(CACHE_AJUSTES);
  await cache.put(new URL("aviso-version", scope).href, new Response("1"));
}
/** Cada cuánto, como mucho, se revisa si hay versión nueva al volver a la app. */
export const CADA_REVISION = 60 * 60 * 1000;

/** Lo que se usa de navigator.serviceWorker (en las pruebas, uno falso). */
export interface ContenedorSW extends EventTarget {
  readonly controller: ServiceWorker | null;
}
/** Lo que se usa del registro del service worker. */
export interface RegistroSW extends EventTarget {
  readonly waiting: ServiceWorker | null;
  readonly installing: ServiceWorker | null;
  update(): Promise<unknown>;
}
export interface Actualizador {
  /** Hay una versión nueva descargada y esperando (y esta página ya usaba una versión anterior). */
  hayNueva(): boolean;
  /** Pide al servidor si hay versión nueva. Como mucho una vez cada `CADA_REVISION`, salvo `forzar`. */
  revisar(forzar?: boolean): void;
  /** Solo al tocar Actualizar: activa la versión nueva y recarga cuando ya manda. */
  actualizar(): void;
}

export function crearActualizador(o: {
  sw: ContenedorSW;
  reg: RegistroSW;
  ahora: () => number;
  recargar: () => void;
  alHayNueva: () => void;
}): Actualizador {
  let pedida = false,
    ultima = o.ahora();
  // En la primera instalación no hay controller: eso no es una versión nueva.
  const hayNueva = () => !!o.reg.waiting && !!o.sw.controller;
  const mirar = () => {
    if (hayNueva()) o.alHayNueva();
  };
  o.reg.addEventListener("updatefound", () => {
    const w = o.reg.installing;
    if (!w) return;
    w.addEventListener("statechange", () => {
      if (w.state === "installed") mirar();
    });
  });
  // Solo se recarga si el usuario lo pidió. Si otra ventana activó la versión, esta sigue como está.
  o.sw.addEventListener("controllerchange", () => {
    if (pedida) o.recargar();
  });
  mirar();
  return {
    hayNueva,
    revisar(forzar = false) {
      const t = o.ahora();
      if (!forzar && t - ultima < CADA_REVISION) return;
      ultima = t;
      // Sin señal la revisión falla: se vuelve a intentar la próxima vez que se abra la app.
      try {
        o.reg.update().catch(() => {});
      } catch {
        /* igual que arriba */
      }
    },
    actualizar() {
      pedida = true;
      const w = o.reg.waiting;
      if (w) w.postMessage({ type: "SKIP_WAITING" });
      else o.recargar(); // ya se activó desde otra ventana
    },
  };
}

/** Registra el service worker generado por vite-plugin-pwa (solo por http/https) y arma el aviso. */
export function registerSW(): void {
  try {
    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      const sw = navigator.serviceWorker;
      sw.register("sw.js")
        .then((reg) => {
          let refrescar = () => {};
          const a = crearActualizador({
            sw,
            reg,
            ahora: () => Date.now(),
            recargar: () => location.reload(),
            alHayNueva: () => refrescar(),
          });
          refrescar = montarAvisoVersion(a);
          refrescar();
          // Sin la marca, la próxima versión entra sola (sw-transicion.js): no se pierde nada.
          if ("caches" in window) marcarAvisoVersion(reg.scope).catch(() => {});
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") a.revisar();
          });
        })
        .catch((e) => console.warn("No se pudo registrar el service worker:", e));
    }
  } catch (e) {
    console.warn("No se pudo registrar el service worker:", e);
  }
  // Limpieza de la caché vieja: si falla, se intenta otra vez en la próxima apertura.
  try {
    if ("caches" in window) caches.delete(CACHE_VIEJA).catch(() => {});
  } catch {
    /* igual que arriba */
  }
}

/**
 * Si la app ya abre sin internet: un service worker activo controla esta página (Workbox solo lo
 * activa cuando terminó de guardar todos los archivos de la app). null si el navegador no tiene
 * service worker.
 */
export async function listaSinInternet(
  nav: {
    serviceWorker?: Pick<ServiceWorkerContainer, "controller" | "getRegistration">;
  } = navigator,
): Promise<boolean | null> {
  const sw = nav.serviceWorker;
  if (!sw) return null;
  try {
    const reg = await sw.getRegistration();
    return !!(reg && reg.active && sw.controller);
  } catch {
    return false;
  }
}
