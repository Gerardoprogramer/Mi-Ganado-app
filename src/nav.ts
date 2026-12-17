/** Navega cambiando el hash. "" = lista del hato. */
export const go = (h: string) => {
  location.hash = h;
};
/** Id del animal en #animal-<id> o #editar-<id>, o null. */
export const currentId = () => {
  const m = location.hash.slice(1).match(/^(?:animal|editar)-(.+)$/);
  return m ? m[1] : null;
};
