import type { Foto } from "../model/types";

// Object URLs de las miniaturas, uno por foto. Cada uno retiene su imagen en memoria hasta que se
// libera con URL.revokeObjectURL: por eso se sueltan los de fotos que ya no existen.
const urlCache = new Map<string, string>();
export const thumbURL = (p: Foto | null | undefined) => {
  if (!p || !p.thumb) return "";
  if (!urlCache.has(p.id)) urlCache.set(p.id, URL.createObjectURL(p.thumb));
  return urlCache.get(p.id)!;
};
/** Libera las miniaturas de fotos que ya no están (borradas, o de un animal eliminado). */
export function podarMiniaturas(vivas: Set<string>) {
  for (const [id, u] of urlCache)
    if (!vivas.has(id)) {
      URL.revokeObjectURL(u);
      urlCache.delete(id);
    }
}
/** Libera todas: después de restaurar, una foto puede tener el mismo id con otra miniatura. */
export function olvidarMiniaturas() {
  for (const u of urlCache.values()) URL.revokeObjectURL(u);
  urlCache.clear();
}
/** Cuántas miniaturas hay en memoria (para pruebas). */
export const miniaturasEnMemoria = () => urlCache.size;

// Miniaturas del borrador de un animal nuevo (aún no guardadas): una URL por foto, no una por render.
const borrador = new Map<Blob, string>();
export const borradorURL = (b: Blob) => {
  let u = borrador.get(b);
  if (!u) {
    u = URL.createObjectURL(b);
    borrador.set(b, u);
  }
  return u;
};
/** Libera las miniaturas del borrador cuando se guarda o se descarta. */
export function soltarBorrador() {
  for (const u of borrador.values()) URL.revokeObjectURL(u);
  borrador.clear();
}
