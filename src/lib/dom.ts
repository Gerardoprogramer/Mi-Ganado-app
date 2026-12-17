/** Atajo de querySelector. Supone que el elemento existe, como el código original. */
export const $ = <T extends HTMLElement = HTMLElement>(s: string, el: ParentNode = document) =>
  el.querySelector(s) as T;
/** Escapa texto para meterlo en HTML. Todo texto del usuario pasa por aquí. */
export const esc = (s: string | number | null | undefined) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      (
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }) as Record<
          string,
          string
        >
      )[c],
  );
/** `closest(s)` desde el elemento donde ocurrió el evento. */
export const closestFrom = (e: Event, s: string) => (e.target as Element).closest<HTMLElement>(s);
/** Valores de un formulario. Ninguno de los formularios tiene campos de archivo, así que todos son texto. */
export const leerForm = (f: HTMLFormElement) =>
  Object.fromEntries(new FormData(f)) as Record<string, string>;
