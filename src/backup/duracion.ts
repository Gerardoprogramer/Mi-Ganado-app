// Cuánto puede tardar crear o restaurar un respaldo, para avisar antes de empezar si es grande.
// Medido en Chrome de escritorio con 3000 fotos (T3c): restaurar unos 80 ms por foto, crear unos
// 3 ms por foto. En un celular puede ser varias veces más lento: el tope de cada rango lo cubre.

/** Desde este tamaño se avisa antes de empezar. */
export const GRANDE = 300 * 1024 * 1024;
const SEG_POR_FOTO = { restaurar: [0.08, 0.25], crear: [0.003, 0.02] } as const;
/** Peso aproximado de una foto completa, si el navegador no dice cuánto se usa. */
export const BYTES_FOTO = 250 * 1024;

/** "menos de un minuto", "unos 2 minutos" o "de 4 a 13 minutos". */
export function duracionTexto(minS: number, maxS: number) {
  if (maxS <= 60) return "menos de un minuto";
  const a = Math.max(1, Math.round(minS / 60)),
    b = Math.max(2, a, Math.ceil(maxS / 60));
  return a === b ? "unos " + b + " minutos" : "de " + a + " a " + b + " minutos";
}
const mb = (bytes: number) => Math.round(bytes / 1048576);

/** Aviso antes de empezar, o null si el respaldo no es grande. */
export function avisoGrande(tipo: "crear" | "restaurar", bytes: number, fotos: number) {
  if (bytes <= GRANDE) return null;
  const [min, max] = SEG_POR_FOTO[tipo],
    tarda = duracionTexto(fotos * min, fotos * max);
  return tipo === "restaurar"
    ? "Este respaldo es grande: " +
        mb(bytes) +
        " MB y " +
        fotos +
        " fotos. Restaurarlo puede tardar " +
        tarda +
        ". Conecta el cargador y no cierres la app ni bloquees el celular mientras tanto."
    : "Tu respaldo va a ser grande: unos " +
        mb(bytes) +
        " MB y " +
        fotos +
        " fotos. Prepararlo puede tardar " +
        tarda +
        ", y guardarlo en Archivos, iCloud o Drive puede tardar más. No cierres la app ni bloquees el celular mientras tanto.";
}
