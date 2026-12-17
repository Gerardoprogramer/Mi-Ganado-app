/** Minúsculas y sin tildes, para buscar. */
export const norm=(s:string|null|undefined)=>String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
/** Identificador único: base36 del tiempo + aleatorio. */
export const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
/**
 * Arete para comparar si se repite: sin espacios y en minúsculas. Los ceros a la izquierda se
 * conservan: «012» y «12» son aretes distintos.
 */
export const claveArete=(s:string)=>s.replace(/\s+/g,"").toLowerCase();
/** "1 foto", "0 fotos", "3 fotos". */
export const plural=(n:number,uno:string,varios:string)=>n+" "+(n===1?uno:varios);
