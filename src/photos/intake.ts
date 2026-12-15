import { $, esc } from "../lib/dom";
import { uid } from "../lib/text";
import { today, ymd } from "../lib/dates";
import { put, getAll } from "../db/idb";
import { S, ui, requestRender } from "../state";
import { byId } from "../model/queries";
import { toast } from "../ui/toast";
import { procesarFoto } from "./process";
import type { FotoProcesada } from "../model/types";

/** Guarda miniatura en `photos` y foto completa en `full` con el mismo id. */
export async function guardarFoto(animalId:string,pf:FotoProcesada,fecha:string,nota?:string){
  const id=uid();
  await put("photos",{id,animalId,fecha,nota:nota||"",thumb:pf.thumb,creado:Date.now()});
  await put("full",{id,blob:pf.full});
  return id;
}
/** Recibe fotos de la cámara o la galería según `ui.target` (borrador de animal nuevo o animal existente). */
async function recibirFotos(files:File[],camara:boolean){
  const t=ui.target;if(!t||!files.length)return;
  toast("Guardando foto…");
  try{
    if(t.type==="draft"){
      for(const f of files){ui.draft!.photos.push({...(await procesarFoto(f)),fecha:today()})}
      const box=$("#draftph");if(box)box.innerHTML=ui.draft!.photos.map(p=>'<img alt="" src="'+esc(URL.createObjectURL(p.thumb))+'">').join("");
      toast(files.length>1?"Fotos agregadas":"Foto agregada");return;
    }
    const a=byId(t.id);if(!a)return;
    for(const f of files){
      const pf=await procesarFoto(f);
      const fecha=camara||!f.lastModified?today():ymd(new Date(f.lastModified));
      const id=await guardarFoto(a.id,pf,fecha);
      if(!a.portadaId){a.portadaId=id;await put("animals",a)}
    }
    S.photos=await getAll("photos");toast("Foto guardada");requestRender(true);
  }catch(e){toast("No se pudo guardar la foto")}
}
export function initPhotoInputs(){
  $<HTMLInputElement>("#inCam").addEventListener("change",e=>{const i=e.target as HTMLInputElement;const f=[...i.files!];i.value="";recibirFotos(f,true)});
  $<HTMLInputElement>("#inGal").addEventListener("change",e=>{const i=e.target as HTMLInputElement;const f=[...i.files!];i.value="";recibirFotos(f,false)});
}
