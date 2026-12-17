/** Mensaje cuando el celular se queda sin espacio para guardar. */
export const SIN_ESPACIO =
  "No hay espacio libre en el celular. No se cambió nada. Libera espacio (fotos, videos o apps que no uses) y vuelve a intentar.";

/** ¿El error es porque no queda espacio para guardar? (QuotaExceededError, o su nombre viejo en Firefox) */
export function esSinEspacio(e: unknown) {
  if (!e || typeof e !== "object") return false;
  const x = e as { name?: unknown; code?: unknown };
  return (
    x.name === "QuotaExceededError" || x.name === "NS_ERROR_DOM_QUOTA_REACHED" || x.code === 22
  );
}
/** Texto para el usuario: el de falta de espacio si es eso, si no `base`. */
export const mensajeFallo = (e: unknown, base: string) => (esSinEspacio(e) ? SIN_ESPACIO : base);

type Estimar = () => Promise<{ quota?: number; usage?: number }>;
const estimarNavegador: Estimar | null =
  typeof navigator !== "undefined" && navigator.storage && navigator.storage.estimate
    ? () => navigator.storage.estimate()
    : null;
/**
 * Cuántos bytes faltan para poder guardar `necesario`, según navigator.storage.estimate().
 * Devuelve 0 si alcanza o si el navegador no lo dice (entonces se intenta y, si falla, no cambia nada).
 */
export async function faltaEspacio(necesario: number, estimar: Estimar | null = estimarNavegador) {
  if (!estimar) return 0;
  try {
    const { quota, usage } = await estimar();
    if (!quota) return 0;
    const libre = quota - (usage || 0);
    return necesario > libre ? Math.ceil(necesario - libre) : 0;
  } catch {
    return 0;
  }
}
