async function toBmp(file){
  try{return await createImageBitmap(file,{imageOrientation:"from-image"})}catch(e){}
  return new Promise((res,rej)=>{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>{res(i)};i.onerror=()=>rej(new Error("imagen"));i.src=u});
}
/** Redimensiona a `max` px en el lado mayor y devuelve un JPEG. */
export function drawBlob(src,max,q){
  const w0=src.width||src.naturalWidth,h0=src.height||src.naturalHeight,k=Math.min(1,max/Math.max(w0,h0));
  const c=document.createElement("canvas");c.width=Math.max(1,Math.round(w0*k));c.height=Math.max(1,Math.round(h0*k));
  c.getContext("2d").drawImage(src,0,0,c.width,c.height);
  return new Promise(r=>c.toBlob(r,"image/jpeg",q));
}
/** Foto completa (1400 px) y miniatura (360 px). */
export async function procesarFoto(file){const b=await toBmp(file);return{full:await drawBlob(b,1400,.78),thumb:await drawBlob(b,360,.7)}}
