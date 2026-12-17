// Trabajos largos en curso (crear un respaldo, restaurar, preparar fotos) y aviso de cambios de
// pantalla (hojas, visor, rutas). Lo usa el aviso de versión nueva para no salir en mal momento.

let trabajos = 0;
const oyentes = new Set<() => void>();

/** Hay un respaldo, una restauración o fotos preparándose. */
export const hayTrabajo = () => trabajos > 0;

/** Algo cambió en pantalla o en los trabajos: los oyentes vuelven a mirar. */
export function avisarCambio() {
  for (const f of oyentes) {
    try {
      f();
    } catch (e) {
      console.warn(e);
    }
  }
}

/** Escucha los cambios. Devuelve cómo dejar de escuchar. */
export function alCambiar(f: () => void) {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
}

/** Marca un trabajo largo. Devuelve cómo terminarlo (llamarlo de más no hace nada). */
export function empezarTrabajo() {
  trabajos++;
  avisarCambio();
  let hecho = false;
  return () => {
    if (hecho) return;
    hecho = true;
    trabajos--;
    avisarCambio();
  };
}

/** Corre `f` marcado como trabajo largo, salga bien o mal. */
export async function conTrabajo<T>(f: () => Promise<T>): Promise<T> {
  const fin = empezarTrabajo();
  try {
    return await f();
  } finally {
    fin();
  }
}
