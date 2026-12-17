// En qué se está usando la app. En iOS, Safari y la app instalada en la pantalla de inicio
// guardan los datos por separado, y en una pestaña de Safari se pueden borrar solos.

export interface Entorno {
  ua: string;
  toques: number;
  standalone: boolean;
}

export function entornoActual(): Entorno {
  const n = navigator as Navigator & { standalone?: boolean };
  return {
    ua: n.userAgent,
    toques: n.maxTouchPoints || 0,
    standalone: matchMedia("(display-mode: standalone)").matches || !!n.standalone,
  };
}
/** iPhone o iPad (el iPad nuevo dice "Macintosh" pero tiene pantalla táctil). */
export const esIOS = (e: Entorno) =>
  /iPhone|iPad|iPod/.test(e.ua) || (/Macintosh/.test(e.ua) && e.toques > 1);
/** En una pestaña del navegador de iOS (no instalada): los datos se pueden borrar solos. */
export const enPestanaIOS = (e: Entorno) => esIOS(e) && !e.standalone;
/** Instalada en la pantalla de inicio de iOS: borrar el ícono borra los datos. */
export const instaladaIOS = (e: Entorno) => esIOS(e) && e.standalone;
