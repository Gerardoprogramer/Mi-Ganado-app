import { $ } from "../lib/dom.js";
import { uid } from "../lib/text.js";
import { today, ymd } from "../lib/dates.js";
import { put, getAll } from "../db/idb.js";
import { S, ui, requestRender } from "../state.js";
import { byId } from "../model/queries.js";
import { toast } from "../ui/toast.js";
import { procesarFoto } from "./process.js";

/** Guarda miniatura en `photos` y foto completa en `full` con el mismo id. */
export async function guardarFoto(animalId,pf,fecha,nota){
  const id=uid();
  await put("photos",{id,animalId,fecha,nota:nota||"",thumb:pf.thumb,creado:Date.now()});
  await put("full",{id,blob:pf.full});
  return id;
}
/** Recibe fotos de la cámara o la galería según `ui.target` (borrador de animal nuevo o animal existente). */
async function recibirFotos(files,camara){
  const t=ui.target;if(!t||!files.length)return;
  toast("Guardando foto…");
  try{
    if(t.type==="draft"){
      for(const f of files){ui.draft.photos.push({...(await procesarFoto(f)),fecha:today()})}
      const box=$("#draftph");if(box)box.innerHTML=ui.draft.photos.map(p=>'<img alt="" src="'+URL.createObjectURL(p.thumb)+'">').join("");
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
  $("#inCam").addEventListener("change",e=>{const f=[...e.target.files];e.target.value="";recibirFotos(f,true)});
  $("#inGal").addEventListener("change",e=>{const f=[...e.target.files];e.target.value="";recibirFotos(f,false)});
}
