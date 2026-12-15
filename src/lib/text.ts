/** Minúsculas y sin tildes, para buscar. */
export const norm=(s:string|null|undefined)=>String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
/** Identificador único: base36 del tiempo + aleatorio. */
export const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
