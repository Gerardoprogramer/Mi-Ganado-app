// ¿Este navegador guarda fotos (Blob) en IndexedDB? Ninguna fuente oficial da desde qué versión de
// Safari se puede, y donde no se puede la escritura no siempre falla: en el WebKit de Playwright para
// Windows la transacción queda colgada para siempre, sin error. Sin esta prueba, «Guardando foto…» o
// una restauración se quedarían esperando sin decir nada.
//
// Se prueba en una base aparte: si la escritura se cuelga, no traba las tablas de `mi-ganado`.

/** Base de la prueba. Se borra al terminar. */
export const BASE_PRUEBA = "mi-ganado-prueba-fotos";
/** Cuánto esperar la prueba antes de darla por fallida. */
export const ESPERA_PRUEBA_MS = 5000;

/** Mensaje cuando el navegador no puede guardar fotos. */
export const SIN_FOTOS =
  "Este celular no puede guardar fotos en Mi Ganado. Actualiza el sistema del celular, o abre la app en Safari (iPhone) o Chrome (Android). Los animales y los registros sí se guardan.";

/** Guarda un Blob de 1 byte, lo vuelve a leer y compara. false si falla o si tarda más de `ms`. */
export function probarBlobs(idb: IDBFactory | undefined, ms = ESPERA_PRUEBA_MS): Promise<boolean> {
  return new Promise<boolean>((res) => {
    let listo = false;
    let base: IDBDatabase | null = null;
    const fin = (ok: boolean) => {
      if (listo) return;
      listo = true;
      clearTimeout(reloj);
      try {
        base?.close();
        idb?.deleteDatabase(BASE_PRUEBA);
      } catch {
        /* la base de prueba queda; se reintenta borrar en la próxima apertura */
      }
      res(ok);
    };
    const reloj = setTimeout(() => fin(false), ms);
    try {
      if (!idb) return fin(false);
      const r = idb.open(BASE_PRUEBA, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("b");
      r.onerror = () => fin(false);
      r.onblocked = () => fin(false);
      r.onsuccess = () => {
        base = r.result;
        try {
          const tx = base.transaction("b", "readwrite");
          tx.objectStore("b").put(new Blob([new Uint8Array([7])], { type: "image/jpeg" }), 1);
          tx.onabort = tx.onerror = () => fin(false);
          tx.oncomplete = () => {
            const lee = base!.transaction("b").objectStore("b").get(1);
            lee.onerror = () => fin(false);
            lee.onsuccess = () => {
              const v: unknown = lee.result;
              fin(v instanceof Blob && v.size === 1);
            };
          };
        } catch {
          fin(false); // DataCloneError: el navegador no acepta Blob
        }
      };
    } catch {
      fin(false);
    }
  });
}

type Probar = () => Promise<boolean>;
let probar: Probar = () => probarBlobs(typeof indexedDB === "undefined" ? undefined : indexedDB);
let resultado: Promise<boolean> | null = null;
/**
 * ¿Se pueden guardar fotos? La prueba corre la primera vez que se va a guardar una foto o restaurar
 * un respaldo con fotos, no al abrir la app. Si dice que no, se repite una vez antes de bloquear: un
 * celular lento puede pasarse del tope sin que falte nada. El resultado vale para toda la sesión, y
 * dos llamadas a la vez esperan la misma prueba.
 */
export function guardaFotos(): Promise<boolean> {
  resultado ??= (async () => (await probar()) || (await probar()))();
  return resultado;
}
/** Para las pruebas: cambia cómo se prueba y olvida el resultado anterior. */
export function usarPrueba(p: Probar) {
  probar = p;
  resultado = null;
}
