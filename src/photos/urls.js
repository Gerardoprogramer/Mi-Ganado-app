// Object URLs de las miniaturas, uno por foto.
const urlCache=new Map();
export const thumbURL=p=>{if(!p||!p.thumb)return"";if(!urlCache.has(p.id))urlCache.set(p.id,URL.createObjectURL(p.thumb));return urlCache.get(p.id)};
