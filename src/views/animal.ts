import { fmt, edad } from "../lib/dates";
import { esc } from "../lib/dom";
import { SEXO } from "../model/constants";
import { byId, photosOf, coverOf, nombreA } from "../model/queries";
import { thumbURL } from "../photos/urls";
import { S } from "../state";
import { IC, ph_svg } from "../ui/icons";
import { remRow } from "./common";

export function viewAnimal(id:string|null){
  const a=byId(id);if(!a)return'<header class="top"><button class="back" data-act="go" data-v="">‹</button><h1>No encontrado</h1></header>';
  const ph=photosOf(id),c=coverOf(a);
  const evs=S.events.filter(e=>e.animalId===id).sort((x,y)=>y.fecha.localeCompare(x.fecha)||y.creado-x.creado);
  const rems=S.reminders.filter(r=>r.animalId===id);
  const pend=rems.filter(r=>!r.hecho).sort((x,y)=>x.fecha.localeCompare(y.fecha)),hechos=rems.filter(r=>r.hecho).sort((x,y)=>y.fecha.localeCompare(x.fecha));
  const peso=evs.find(e=>e.tipo==="Peso"&&e.peso);
  const dd=[["Arete oficial",a.areteOficial],["Nombre",a.nombre],["Sexo",SEXO[a.sexo]],["Raza",a.raza],["Nacimiento",a.nacimiento?fmt(a.nacimiento)+" ("+edad(a.nacimiento)+")":""],["Madre",a.madre],["Padre",a.padre],["Potrero",a.potrero],["Último peso",peso?peso.peso+" kg ("+fmt(peso.fecha)+")":""],
    ["Estado",a.estado==="finca"?"":(a.estado==="vendido"?"Vendido":"Muerto")+(a.estadoFecha?" el "+fmt(a.estadoFecha):"")],["Detalle salida",a.estadoNota],["Notas",a.notas]].filter(x=>x[1]) as [string,string][];
  return'<header class="top"><button class="back" data-act="go" data-v="" aria-label="Volver">‹</button><div class="grow"><h1>'+esc(nombreA(a))+'</h1><div class="sub">'+esc([a.nombre&&a.arete?a.nombre:"",SEXO[a.sexo],edad(a.nacimiento)].filter(Boolean).join(" · "))+"</div></div></header>"+
  '<div class="hero" '+(c?'data-act="open-photo" data-id="'+esc(c.id)+'"':'data-act="photo-sheet"')+">"+(c?'<img alt="Foto de '+esc(nombreA(a))+'" src="'+esc(thumbURL(c))+'" id="heroimg"><div class="over"><b>'+esc(nombreA(a))+"</b><span>"+esc(fmt(c.fecha)+(a.nacimiento?" · "+edad(a.nacimiento,c.fecha):""))+"</span></div>":'<div style="text-align:center">'+ph_svg+"<div>Toca para agregar la primera foto</div></div>")+"</div>"+
  (a.estado!=="finca"?'<div class="pills"><span class="pill st">'+(a.estado==="vendido"?"Vendido":"Muerto")+"</span></div>":"")+
  '<div class="acts" style="margin-top:12px"><button data-act="photo-sheet">'+IC.foto+'Foto</button><button data-act="ev-new">'+IC.reg+'Registrar</button><button data-act="rem-new">'+IC.rec+'Recordar</button><button data-act="go" data-v="editar-'+esc(a.id)+'">'+IC.edit+"Editar</button></div>"+
  (pend.length?'<div class="sec"><h2>Pendientes</h2></div><div class="card">'+pend.map(r=>remRow(r)).join("")+"</div>":"")+
  '<div class="sec"><h2>Datos</h2></div><dl class="card dl">'+(dd.length?dd.map(([k,v])=>"<dt>"+esc(k)+"</dt><dd>"+esc(v)+"</dd>").join(""):'<dt style="grid-column:1/-1">Sin datos todavía</dt>')+"</dl>"+
  '<div class="sec"><h2>Fotos</h2><small>'+ph.length+(ph.length===1?" foto":" fotos")+"</small></div>"+
  (ph.length?'<div class="grid">'+[...ph].reverse().map(p=>'<button data-act="open-photo" data-id="'+esc(p.id)+'"><img alt="" loading="lazy" src="'+esc(thumbURL(p))+'"><span>'+esc(fmt(p.fecha))+"</span></button>").join("")+"</div>":'<div class="card panel" style="margin:0"><p style="margin:0">Aún no hay fotos. Toma una hoy y otra más adelante para ver cómo crece.</p></div>')+
  '<div class="sec"><h2>Historial</h2><small>'+evs.length+" registros</small></div>"+
  (evs.length?'<div class="card">'+evs.map(e=>'<div class="row" data-act="ev-edit" data-id="'+esc(e.id)+'"><div class="grow"><div class="tp">'+esc(e.tipo)+'</div><div class="dt">'+esc(fmt(e.fecha))+"</div>"+(e.detalle?'<div class="tx">'+esc(e.detalle)+"</div>":"")+
    (e.peso?'<span class="tag">'+esc(e.peso)+" kg</span>":"")+(e.potrero?'<span class="tag">→ '+esc(e.potrero)+"</span>":"")+"</div></div>").join("")+"</div>":'<div class="card panel" style="margin:0"><p style="margin:0">Aquí queda el historial de vacunas, pesos, cambios de potrero y notas.</p></div>')+
  (hechos.length?'<details style="margin-top:14px"><summary style="cursor:pointer;color:var(--mut)">Recordatorios cumplidos ('+hechos.length+')</summary><div class="card" style="margin-top:8px">'+hechos.map(r=>remRow(r)).join("")+"</div></details>":"")+
  '<div style="margin:26px 0 8px"><button class="btn danger block" data-act="del-animal">Eliminar este animal</button></div>';
}
