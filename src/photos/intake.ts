import { borradorURL } from "./urls";
import { $, esc } from "../lib/dom";
import { today, ymd } from "../lib/dates";
import { agregarFotos, type FotoNueva } from "../db/repo";
import { ui, loadAll, requestRender } from "../state";
import { byId } from "../model/queries";
import { toast, avisarFallo } from "../ui/toast";
import { procesarFoto } from "./process";

/** Recibe fotos de la cámara o la galería según `ui.target` (borrador de animal nuevo o animal existente). */
async function recibirFotos(files:File[],camara:boolean){
  const t=ui.target;if(!t||!files.length)return;
  toast("Guardando foto…");
  try{
    if(t.type==="draft"){
      for(const f of files){ui.draft!.photos.push({...(await procesarFoto(f)),fecha:today()})}
      const box=$("#draftph");if(box)box.innerHTML=ui.draft!.photos.map(p=>'<img alt="" src="'+esc(borradorURL(p.thumb))+'">').join("");
      toast(files.length>1?"Fotos agregadas":"Foto agregada");return;
    }
    const a=byId(t.id);if(!a)return;
    // Primero se procesan todas; después se guardan (con la portada) en una sola transacción.
    const fotos:FotoNueva[]=[];
    for(const f of files)fotos.push({...(await procesarFoto(f)),fecha:camara||!f.lastModified?today():ymd(new Date(f.lastModified))});
    await agregarFotos(a,fotos);
    await loadAll();toast(files.length>1?"Fotos guardadas":"Foto guardada");requestRender(true);
  }catch(e){avisarFallo(e,"No se pudo guardar la foto. No se cambió nada: vuelve a intentar.")}
}
export function initPhotoInputs(){
  $<HTMLInputElement>("#inCam").addEventListener("change",e=>{const i=e.target as HTMLInputElement;const f=[...i.files!];i.value="";recibirFotos(f,true)});
  $<HTMLInputElement>("#inGal").addEventListener("change",e=>{const i=e.target as HTMLInputElement;const f=[...i.files!];i.value="";recibirFotos(f,false)});
}
