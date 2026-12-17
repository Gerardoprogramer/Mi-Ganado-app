/** Minúsculas y sin tildes, para buscar. */
export const norm = (s: string | null | undefined) =>
  (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
/** Identificador único: base36 del tiempo + aleatorio. */
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
/**
 * Arete para comparar si se repite: sin espacios y en minúsculas. Los ceros a la izquierda se
 * conservan: «012» y «12» son aretes distintos.
 */
export const claveArete = (s: string) => s.replace(/\s+/g, "").toLowerCase();
/** "1 foto", "0 fotos", "3 fotos". */
export const plural = (n: number, uno: string, varios: string) =>
  n + " " + (n === 1 ? uno : varios);
/**
 * Los primeros `max` caracteres de `s` (en unidades UTF-16, como `length`), sin partir ninguno: un
 * emoji ocupa dos o más, y 👨‍👩‍👧 o 🇨🇷 son varios unidos. Si el último no cabe entero, queda fuera.
 */
export function cortar(s: string, max: number) {
  if (s.length <= max) return s;
  const partes =
    typeof Intl !== "undefined" && "Segmenter" in Intl
      ? Array.from(
          new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s),
          (x) => x.segment,
        )
      : Array.from(s); // sin Segmenter: por código Unicode (no parte un emoji suelto)
  let r = "";
  for (const p of partes) {
    if (r.length + p.length > max) break;
    r += p;
  }
  return r;
}
