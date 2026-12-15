import type { Foto } from "../model/types";

// Object URLs de las miniaturas, uno por foto.
const urlCache=new Map<string,string>();
export const thumbURL=(p:Foto|null|undefined)=>{if(!p||!p.thumb)return"";if(!urlCache.has(p.id))urlCache.set(p.id,URL.createObjectURL(p.thumb));return urlCache.get(p.id)!};
