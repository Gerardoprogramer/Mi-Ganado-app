import { today, daysDiff } from "../lib/dates";
import { $ } from "../lib/dom";
import { S } from "../state";

export function viewAjustes(){
  const standalone=matchMedia("(display-mode: standalone)").matches||(navigator as Navigator&{standalone?:boolean}).standalone;
  const d=S.lastBackup?daysDiff(today(),S.lastBackup.slice(0,10)):null;
  return'<header class="top"><div class="grow"><h1>Respaldo</h1><div class="sub">Tu información vive en este celular</div></div></header>'+
  '<section class="card panel"><h2>Guardar respaldo</h2><p id="lastbk">'+(d===null?"Todavía no has hecho ningún respaldo.":"Último respaldo: "+(d===0?"hoy":d===1?"ayer":"hace "+d+" días")+".")+" Crea un archivo con todos tus animales y fotos para guardarlo en Archivos, iCloud o Drive.</p>"+
  '<button class="btn primary block" data-act="bk-prepare">Preparar respaldo</button><div id="bkout"></div></section>'+
  '<section class="card panel"><h2>Restaurar</h2><p>Carga un archivo de respaldo para recuperar tu información, por ejemplo si cambias de celular.</p><button class="btn block" data-act="restore">Elegir archivo de respaldo</button></section>'+
  (standalone?"":'<section class="card panel"><h2>Instalar como app</h2><ol><li>Abre esta página en <b>Safari</b> (iPhone) o <b>Chrome</b> (Android).</li><li>iPhone: botón Compartir → <b>Agregar a pantalla de inicio</b>. Android: menú ⋮ → <b>Instalar app</b>.</li><li>Usa siempre el ícono instalado: los datos de Safari y los de la app instalada son aparte, así que instala primero y registra después.</li></ol></section>')+
  '<section class="card panel"><h2>Almacenamiento</h2><p id="stor">Calculando…</p><div id="persist"></div></section>'+
  '<section class="card panel"><h2>Borrar todo</h2><p>Elimina todos los animales, fotos y registros de este celular. Haz un respaldo antes.</p><button class="btn danger block" data-act="wipe">Borrar todos los datos</button></section>';
}
export async function ajustesExtra(){
  try{
    const e=await navigator.storage.estimate();const mb=(n:number)=>(n/1048576).toFixed(1)+" MB";
    $("#stor").textContent=S.animals.length+" animales, "+S.photos.length+" fotos. Espacio usado: "+mb(e.usage||0)+".";
  }catch(x){const s=$("#stor");if(s)s.textContent=S.animals.length+" animales, "+S.photos.length+" fotos."}
  try{
    const p=await navigator.storage.persisted();const el=$("#persist");if(!el)return;
    el.innerHTML=p?'<span class="ok">✓ El celular protege estos datos de borrado automático.</span>':'<p style="margin:0 0 4px">El navegador podría borrar los datos si se queda sin espacio. Instalar la app y hacer respaldos lo evita.</p><button class="btn block" data-act="persist">Pedir protección de datos</button>';
  }catch(x){}
}

