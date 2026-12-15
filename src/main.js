import "./styles/base.css";
import "./styles/app.css";

/* ===== utilidades ===== */
const $=(s,el=document)=>el.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const pad=n=>String(n).padStart(2,"0");
const ymd=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const today=()=>ymd(new Date());
const parse=s=>{const [y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d)};
const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return ymd(d)};
const addMonths=(s,n)=>{const d=parse(s);d.setMonth(d.getMonth()+n);return ymd(d)};
const fmt=s=>s?parse(s).toLocaleDateString("es-CR",{day:"numeric",month:"short",year:"numeric"}):"";
const daysDiff=(a,b)=>Math.round((parse(a)-parse(b))/864e5);
function edad(nac,ref){
  if(!nac)return"";const r=ref?parse(ref):new Date(),b=parse(nac);
  let m=(r.getFullYear()-b.getFullYear())*12+(r.getMonth()-b.getMonth());
  if(r.getDate()<b.getDate())m--;
  if(m<0)return"";
  if(m<1){const d=Math.max(0,Math.floor((r-b)/864e5));return d+(d===1?" día":" días")}
  if(m<24)return m+(m===1?" mes":" meses");
  const a=Math.floor(m/12),x=m%12;return a+" años"+(x?" y "+x+" m":"");
}
const SEXO={H:"Hembra",M:"Macho"};
const TIPOS=["Vacuna","Inyección / medicina","Desparasitación","Cambio de potrero","Peso","Tratamiento","Servicio / monta","Parto","Nota"];
const RAZAS=["Brahman","Holstein","Jersey","Pardo Suizo","Guernsey","Angus","Brangus","Simmental","Gyr","Girolando","Cruzado / criollo"];

/* ===== base de datos (IndexedDB) ===== */
let db=null;
const S={animals:[],photos:[],events:[],reminders:[],lastBackup:null};
const ui={q:"",estado:"finca",potrero:"",scroll:0,draft:null,target:null,bk:null};
function openDB(){return new Promise((res,rej)=>{
  if(!window.indexedDB)return rej(new Error("sin indexedDB"));
  const r=indexedDB.open("mi-ganado",1);
  r.onupgradeneeded=()=>{const d=r.result;
    d.createObjectStore("animals",{keyPath:"id"});
    d.createObjectStore("photos",{keyPath:"id"}).createIndex("animalId","animalId");
    d.createObjectStore("full",{keyPath:"id"});
    d.createObjectStore("events",{keyPath:"id"}).createIndex("animalId","animalId");
    d.createObjectStore("reminders",{keyPath:"id"}).createIndex("animalId","animalId");
    d.createObjectStore("meta",{keyPath:"k"});};
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);r.onblocked=()=>rej(new Error("bloqueada"));});}
const rq=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const store=(n,m="readonly")=>db.transaction(n,m).objectStore(n);
const getAll=n=>rq(store(n).getAll());
const getOne=(n,k)=>rq(store(n).get(k));
const put=(n,v)=>rq(store(n,"readwrite").put(v));
const del=(n,k)=>rq(store(n,"readwrite").delete(k));
const clear=n=>rq(store(n,"readwrite").clear());
async function loadAll(){
  S.animals=await getAll("animals");S.photos=await getAll("photos");
  S.events=await getAll("events");S.reminders=await getAll("reminders");
  const m=await getOne("meta","lastBackup");S.lastBackup=m?m.v:null;
}
const byId=id=>S.animals.find(a=>a.id===id);
const photosOf=id=>S.photos.filter(p=>p.animalId===id).sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.creado-b.creado);
const coverOf=a=>{const ph=photosOf(a.id);return ph.find(p=>p.id===a.portadaId)||ph[ph.length-1]||null};
const urlCache=new Map();
const thumbURL=p=>{if(!p||!p.thumb)return"";if(!urlCache.has(p.id))urlCache.set(p.id,URL.createObjectURL(p.thumb));return urlCache.get(p.id)};
const ph_svg='<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';

/* ===== avisos y ventanas ===== */
let toastT;
function toast(msg){const t=$("#toast");t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,2800)}
const sheets=[];
function sheet(html){
  const o=document.createElement("div");o.className="overlay";
  o.innerHTML='<div class="sheet">'+html+"</div>";
  o.addEventListener("click",e=>{if(e.target===o)closeSheet(o)});
  document.body.appendChild(o);sheets.push(o);return $(".sheet",o);
}
function closeSheet(o){o=o||sheets[sheets.length-1];if(!o)return;o.remove();const i=sheets.indexOf(o);if(i>=0)sheets.splice(i,1)}
function confirmBox(msg,ok="Sí",danger=false){return new Promise(res=>{
  const s=sheet('<h3>'+esc(msg)+'</h3><div class="btns"><button class="btn" data-x="n">Cancelar</button><button class="btn '+(danger?"danger":"primary")+'" data-x="y">'+esc(ok)+"</button></div>");
  const o=s.parentNode;
  s.addEventListener("click",e=>{const x=e.target.closest("[data-x]");if(!x)return;closeSheet(o);res(x.dataset.x==="y")});
  o.addEventListener("click",e=>{if(e.target===o)res(false)});
});}

/* ===== fotos ===== */
async function toBmp(file){
  try{return await createImageBitmap(file,{imageOrientation:"from-image"})}catch(e){}
  return new Promise((res,rej)=>{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>{res(i)};i.onerror=()=>rej(new Error("imagen"));i.src=u});
}
function drawBlob(src,max,q){
  const w0=src.width||src.naturalWidth,h0=src.height||src.naturalHeight,k=Math.min(1,max/Math.max(w0,h0));
  const c=document.createElement("canvas");c.width=Math.max(1,Math.round(w0*k));c.height=Math.max(1,Math.round(h0*k));
  c.getContext("2d").drawImage(src,0,0,c.width,c.height);
  return new Promise(r=>c.toBlob(r,"image/jpeg",q));
}
async function procesarFoto(file){const b=await toBmp(file);return{full:await drawBlob(b,1400,.78),thumb:await drawBlob(b,360,.7)}}
async function guardarFoto(animalId,pf,fecha,nota){
  const id=uid();
  await put("photos",{id,animalId,fecha,nota:nota||"",thumb:pf.thumb,creado:Date.now()});
  await put("full",{id,blob:pf.full});
  return id;
}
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
    S.photos=await getAll("photos");toast("Foto guardada");render(true);
  }catch(e){toast("No se pudo guardar la foto")}
}
$("#inCam").addEventListener("change",e=>{const f=[...e.target.files];e.target.value="";recibirFotos(f,true)});
$("#inGal").addEventListener("change",e=>{const f=[...e.target.files];e.target.value="";recibirFotos(f,false)});

/* ===== iconos ===== */
const IC={
  hato:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7c0 2 1 3 3 3M20 7c0 2-1 3-3 3"/><path d="M7 10c0-3 2-4 5-4s5 1 5 4v5c0 3-2 5-5 5s-5-2-5-5z"/><circle cx="10" cy="13" r=".8" fill="currentColor"/><circle cx="14" cy="13" r=".8" fill="currentColor"/></svg>',
  pend:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4M9 15l2 2 4-4"/></svg>',
  ajus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 20h14"/></svg>',
  foto:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  reg:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h11l3 3v13H5z"/><path d="M8 11h8M8 15h8"/></svg>',
  rec:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4z"/><path d="M10 21h4"/></svg>',
  edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>'
};

/* ===== pendientes ===== */
const pendientes=()=>S.reminders.filter(r=>!r.hecho&&byId(r.animalId)&&byId(r.animalId).estado==="finca").sort((a,b)=>a.fecha.localeCompare(b.fecha));
const urgentes=()=>pendientes().filter(r=>r.fecha<=today()).length;
function fechaTag(f){const d=daysDiff(f,today());
  if(d<0)return'<span class="late">Vencido hace '+(-d)+(d===-1?" día":" días")+"</span>";
  if(d===0)return'<span class="today">Hoy</span>';
  if(d===1)return"Mañana";return fmt(f)}

/* ===== vistas ===== */
const nombreA=a=>a.arete?"Arete "+a.arete:(a.nombre||"Sin identificar");
function tabs(active){
  const n=urgentes();
  const t=$("#tabs");t.hidden=!active;if(!active)return;
  t.innerHTML=[["","hato","Mi hato"],["pendientes","pend","Pendientes"],["ajustes","ajus","Respaldo"]].map(([h,i,l])=>
    '<a href="#'+h+'" class="'+(active===(h||"hato")?"on":"")+'">'+IC[i]+l+(h==="pendientes"&&n?'<span class="dot">'+n+"</span>":"")+"</a>").join("");
}
function nag(){
  if(!S.animals.length)return"";
  const d=S.lastBackup?daysDiff(today(),S.lastBackup.slice(0,10)):null;
  if(d!==null&&d<=14)return"";
  return'<div class="banner"><span>'+(d===null?"Todavía no has hecho un respaldo.":"Hace "+d+" días que no haces un respaldo.")+'</span><button data-act="go" data-v="ajustes">Respaldar</button></div>';
}
function viewList(){
  const potreros=[...new Set(S.animals.map(a=>a.potrero).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es",{numeric:true}));
  return'<header class="top"><div class="grow"><h1>Mi Ganado</h1><div class="sub" id="contador"></div></div></header>'+nag()+
  '<div class="searchbar"><input id="q" type="search" inputmode="search" placeholder="Buscar arete, nombre, potrero…" autocomplete="off" value="'+esc(ui.q)+'"></div>'+
  '<div class="chips">'+[["finca","En finca"],["vendido","Vendidos"],["muerto","Muertos"],["todos","Todos"]].map(([v,l])=>
    '<button class="chip '+(ui.estado===v?"on":"")+'" data-act="estado" data-v="'+v+'">'+l+"</button>").join("")+
  (potreros.length?'<select class="chip '+(ui.potrero?"on":"")+'" id="fpot" aria-label="Potrero"><option value="">Todos los potreros</option>'+potreros.map(p=>'<option '+(ui.potrero===p?"selected":"")+' value="'+esc(p)+'">'+esc(p)+"</option>").join("")+"</select>":"")+
  '</div><div id="lista" class="list"></div><a class="fab" href="#nuevo" aria-label="Agregar animal">+</a>';
}
function renderList(){
  const q=norm(ui.q.trim());
  let L=S.animals.filter(a=>ui.estado==="todos"||a.estado===ui.estado);
  if(ui.potrero)L=L.filter(a=>a.potrero===ui.potrero);
  if(q)L=L.filter(a=>norm([a.arete,a.areteOficial,a.nombre,a.potrero,a.raza,a.madre,a.notas].join(" ")).includes(q));
  L.sort((a,b)=>(a.arete||a.nombre||"~").localeCompare(b.arete||b.nombre||"~","es",{numeric:true}));
  const enF=S.animals.filter(a=>a.estado==="finca");
  $("#contador").textContent=enF.length+(enF.length===1?" animal en finca":" animales en finca")+(L.length!==enF.length||ui.estado!=="finca"?" · mostrando "+L.length:"");
  const el=$("#lista");
  if(!S.animals.length){el.innerHTML='<div class="empty">'+IC.hato.replace("<svg",'<svg width="64" height="64"')+'<h2>Todavía no hay animales</h2><p>Agrega el primero con su foto y el número de arete.</p><a class="btn primary" href="#nuevo">Agregar animal</a></div>';return}
  if(!L.length){el.innerHTML='<div class="empty"><h2>Sin resultados</h2><p>Prueba con otro número o cambia el filtro.</p></div>';return}
  el.innerHTML=L.map(a=>{
    const c=coverOf(a),pn=S.reminders.filter(r=>r.animalId===a.id&&!r.hecho).length,late=S.reminders.some(r=>r.animalId===a.id&&!r.hecho&&r.fecha<=today());
    const m=[SEXO[a.sexo],edad(a.nacimiento),a.potrero].filter(Boolean).join(" · ");
    return'<a class="card animal" href="#animal-'+a.id+'">'+(c?'<img class="thumb" alt="" src="'+thumbURL(c)+'">':'<div class="thumb">'+ph_svg+"</div>")+
    '<div class="info"><div class="t">'+esc(nombreA(a))+"</div>"+(a.nombre&&a.arete?'<div class="n">'+esc(a.nombre)+"</div>":"")+'<div class="m">'+esc(m)+(a.estado!=="finca"?" · "+(a.estado==="vendido"?"Vendido":"Muerto"):"")+"</div></div>"+
    (pn?'<span class="badge '+(late?"red":"")+'">'+pn+"</span>":"")+"</a>";
  }).join("");
}

function viewAnimal(id){
  const a=byId(id);if(!a)return'<header class="top"><button class="back" data-act="go" data-v="">‹</button><h1>No encontrado</h1></header>';
  const ph=photosOf(id),c=coverOf(a);
  const evs=S.events.filter(e=>e.animalId===id).sort((x,y)=>y.fecha.localeCompare(x.fecha)||y.creado-x.creado);
  const rems=S.reminders.filter(r=>r.animalId===id);
  const pend=rems.filter(r=>!r.hecho).sort((x,y)=>x.fecha.localeCompare(y.fecha)),hechos=rems.filter(r=>r.hecho).sort((x,y)=>y.fecha.localeCompare(x.fecha));
  const peso=evs.find(e=>e.tipo==="Peso"&&e.peso);
  const dd=[["Arete oficial",a.areteOficial],["Nombre",a.nombre],["Sexo",SEXO[a.sexo]],["Raza",a.raza],["Nacimiento",a.nacimiento?fmt(a.nacimiento)+" ("+edad(a.nacimiento)+")":""],["Madre",a.madre],["Padre",a.padre],["Potrero",a.potrero],["Último peso",peso?peso.peso+" kg ("+fmt(peso.fecha)+")":""],
    ["Estado",a.estado==="finca"?"":(a.estado==="vendido"?"Vendido":"Muerto")+(a.estadoFecha?" el "+fmt(a.estadoFecha):"")],["Detalle salida",a.estadoNota],["Notas",a.notas]].filter(x=>x[1]);
  return'<header class="top"><button class="back" data-act="go" data-v="" aria-label="Volver">‹</button><div class="grow"><h1>'+esc(nombreA(a))+'</h1><div class="sub">'+esc([a.nombre&&a.arete?a.nombre:"",SEXO[a.sexo],edad(a.nacimiento)].filter(Boolean).join(" · "))+"</div></div></header>"+
  '<div class="hero" '+(c?'data-act="open-photo" data-id="'+c.id+'"':'data-act="photo-sheet"')+">"+(c?'<img alt="Foto de '+esc(nombreA(a))+'" src="'+thumbURL(c)+'" id="heroimg"><div class="over"><b>'+esc(nombreA(a))+"</b><span>"+fmt(c.fecha)+(a.nacimiento?" · "+edad(a.nacimiento,c.fecha):"")+"</span></div>":'<div style="text-align:center">'+ph_svg+"<div>Toca para agregar la primera foto</div></div>")+"</div>"+
  (a.estado!=="finca"?'<div class="pills"><span class="pill st">'+(a.estado==="vendido"?"Vendido":"Muerto")+"</span></div>":"")+
  '<div class="acts" style="margin-top:12px"><button data-act="photo-sheet">'+IC.foto+'Foto</button><button data-act="ev-new">'+IC.reg+'Registrar</button><button data-act="rem-new">'+IC.rec+'Recordar</button><button data-act="go" data-v="editar-'+a.id+'">'+IC.edit+"Editar</button></div>"+
  (pend.length?'<div class="sec"><h2>Pendientes</h2></div><div class="card">'+pend.map(r=>remRow(r)).join("")+"</div>":"")+
  '<div class="sec"><h2>Datos</h2></div><dl class="card dl">'+(dd.length?dd.map(([k,v])=>"<dt>"+k+"</dt><dd>"+esc(v)+"</dd>").join(""):'<dt style="grid-column:1/-1">Sin datos todavía</dt>')+"</dl>"+
  '<div class="sec"><h2>Fotos</h2><small>'+ph.length+(ph.length===1?" foto":" fotos")+"</small></div>"+
  (ph.length?'<div class="grid">'+[...ph].reverse().map(p=>'<button data-act="open-photo" data-id="'+p.id+'"><img alt="" loading="lazy" src="'+thumbURL(p)+'"><span>'+esc(fmt(p.fecha))+"</span></button>").join("")+"</div>":'<div class="card panel" style="margin:0"><p style="margin:0">Aún no hay fotos. Toma una hoy y otra más adelante para ver cómo crece.</p></div>')+
  '<div class="sec"><h2>Historial</h2><small>'+evs.length+" registros</small></div>"+
  (evs.length?'<div class="card">'+evs.map(e=>'<div class="row" data-act="ev-edit" data-id="'+e.id+'"><div class="grow"><div class="tp">'+esc(e.tipo)+'</div><div class="dt">'+fmt(e.fecha)+"</div>"+(e.detalle?'<div class="tx">'+esc(e.detalle)+"</div>":"")+
    (e.peso?'<span class="tag">'+esc(e.peso)+" kg</span>":"")+(e.potrero?'<span class="tag">→ '+esc(e.potrero)+"</span>":"")+"</div></div>").join("")+"</div>":'<div class="card panel" style="margin:0"><p style="margin:0">Aquí queda el historial de vacunas, pesos, cambios de potrero y notas.</p></div>')+
  (hechos.length?'<details style="margin-top:14px"><summary style="cursor:pointer;color:var(--mut)">Recordatorios cumplidos ('+hechos.length+')</summary><div class="card" style="margin-top:8px">'+hechos.map(r=>remRow(r)).join("")+"</div></details>":"")+
  '<div style="margin:26px 0 8px"><button class="btn danger block" data-act="del-animal">Eliminar este animal</button></div>';
}
function remRow(r,showAnimal){
  const a=byId(r.animalId);
  return'<div class="row" data-act="'+(showAnimal?"go":"rem-edit")+'" data-v="animal-'+r.animalId+'" data-id="'+r.id+'">'+
  '<button class="check '+(r.hecho?"done":"")+'" data-act="rem-toggle" data-id="'+r.id+'" aria-label="Marcar">'+(r.hecho?"✓":"")+"</button>"+
  '<div class="grow">'+(showAnimal&&a?'<div class="tp">'+esc(nombreA(a))+(a.nombre&&a.arete?" · "+esc(a.nombre):"")+"</div>":"")+'<div class="'+(showAnimal?"tx":"tp")+'">'+esc(r.texto)+'</div><div class="dt">'+(r.hecho?"Hecho "+fmt(r.hechoFecha||r.fecha):fechaTag(r.fecha))+"</div></div></div>";
}
function viewPend(){
  const L=pendientes(),t=today();
  const g=[["Vencidos",L.filter(r=>r.fecha<t)],["Hoy",L.filter(r=>r.fecha===t)],["Próximos 7 días",L.filter(r=>r.fecha>t&&daysDiff(r.fecha,t)<=7)],["Más adelante",L.filter(r=>daysDiff(r.fecha,t)>7)]];
  return'<header class="top"><div class="grow"><h1>Pendientes</h1><div class="sub">'+L.length+(L.length===1?" recordatorio":" recordatorios")+"</div></div></header>"+
  (L.length?g.filter(x=>x[1].length).map(([n,l])=>'<div class="grp">'+n+'</div><div class="card">'+l.map(r=>remRow(r,true)).join("")+"</div>").join(""):'<div class="empty"><h2>Todo al día</h2><p>Cuando agregues recordatorios (vacunas, desparasitar, mover de potrero) van a salir aquí.</p></div>');
}

function viewForm(id){
  const a=id?byId(id):null;if(id&&!a)return viewAnimal(id);
  if(!ui.draft||ui.draft.forId!==(id||null))ui.draft={forId:id||null,photos:[]};
  const v=a||{estado:"finca",sexo:"H"};
  const pots=[...new Set(S.animals.map(x=>x.potrero).filter(Boolean))];
  return'<header class="top"><button class="back" data-act="go" data-v="'+(a?"animal-"+a.id:"")+'" aria-label="Volver">‹</button><div class="grow"><h1>'+(a?"Editar animal":"Nuevo animal")+"</h1></div></header>"+
  '<form id="fa" autocomplete="off">'+
  (!a?'<div class="fld"><span class="flb">Foto</span><div class="two"><button type="button" class="btn" data-act="draft-cam">'+IC.foto.replace("<svg",'<svg width="22" height="22"')+' Tomar foto</button><button type="button" class="btn" data-act="draft-gal">Galería</button></div><div class="draftph" id="draftph">'+ui.draft.photos.map(p=>'<img alt="" src="'+URL.createObjectURL(p.thumb)+'">').join("")+"</div></div>":"")+
  '<div class="two"><div class="fld"><label for="f-arete">Arete</label><input id="f-arete" name="arete" inputmode="text" value="'+esc(v.arete)+'" placeholder="Ej. 1234"></div><div class="fld"><label for="f-nombre">Nombre</label><input id="f-nombre" name="nombre" value="'+esc(v.nombre)+'" placeholder="Opcional"></div></div>'+
  '<div class="fld"><label for="f-oficial">Arete oficial de trazabilidad</label><input id="f-oficial" name="areteOficial" value="'+esc(v.areteOficial)+'" placeholder="Número del arete oficial"></div>'+
  '<div class="two"><div class="fld"><label for="f-sexo">Sexo</label><select id="f-sexo" name="sexo"><option value="H" '+(v.sexo==="H"?"selected":"")+'>Hembra</option><option value="M" '+(v.sexo==="M"?"selected":"")+">Macho</option></select></div>"+
  '<div class="fld"><label for="f-raza">Raza</label><input id="f-raza" name="raza" list="razas" value="'+esc(v.raza)+'"><datalist id="razas">'+RAZAS.map(r=>'<option value="'+r+'">').join("")+"</datalist></div></div>"+
  '<div class="two"><div class="fld"><label for="f-nac">Fecha de nacimiento</label><input id="f-nac" type="date" name="nacimiento" value="'+esc(v.nacimiento)+'"></div><div class="fld"><label for="f-meses">o edad aprox. (meses)</label><input id="f-meses" type="number" inputmode="numeric" min="0" name="meses" placeholder="Ej. 7"></div></div>'+
  '<div class="two"><div class="fld"><label for="f-madre">Arete de la madre</label><input id="f-madre" name="madre" value="'+esc(v.madre)+'"></div><div class="fld"><label for="f-padre">Padre / toro</label><input id="f-padre" name="padre" value="'+esc(v.padre)+'"></div></div>'+
  '<div class="fld"><label for="f-pot">Potrero actual</label><input id="f-pot" name="potrero" list="pots" value="'+esc(v.potrero)+'" placeholder="Ej. Potrero norte"><datalist id="pots">'+pots.map(p=>'<option value="'+esc(p)+'">').join("")+"</datalist></div>"+
  '<div class="fld"><label for="f-est">Estado</label><select id="f-est" name="estado"><option value="finca" '+(v.estado==="finca"?"selected":"")+'>En finca</option><option value="vendido" '+(v.estado==="vendido"?"selected":"")+'>Vendido</option><option value="muerto" '+(v.estado==="muerto"?"selected":"")+">Muerto</option></select></div>"+
  '<div id="salida" '+(v.estado==="finca"?"hidden":"")+'><div class="two"><div class="fld"><label for="f-ef">Fecha de salida</label><input id="f-ef" type="date" name="estadoFecha" value="'+esc(v.estadoFecha)+'"></div><div class="fld"><label for="f-en">Detalle</label><input id="f-en" name="estadoNota" value="'+esc(v.estadoNota)+'" placeholder="Comprador, precio, causa…"></div></div></div>'+
  '<div class="fld"><label for="f-notas">Notas</label><textarea id="f-notas" name="notas" placeholder="Cualquier cosa que quieras recordar">'+esc(v.notas)+"</textarea></div>"+
  '<button class="btn primary block" type="submit">Guardar</button></form>';
}

function viewAjustes(){
  const standalone=matchMedia("(display-mode: standalone)").matches||navigator.standalone;
  const d=S.lastBackup?daysDiff(today(),S.lastBackup.slice(0,10)):null;
  return'<header class="top"><div class="grow"><h1>Respaldo</h1><div class="sub">Tu información vive en este celular</div></div></header>'+
  '<section class="card panel"><h2>Guardar respaldo</h2><p id="lastbk">'+(d===null?"Todavía no has hecho ningún respaldo.":"Último respaldo: "+(d===0?"hoy":d===1?"ayer":"hace "+d+" días")+".")+" Crea un archivo con todos tus animales y fotos para guardarlo en Archivos, iCloud o Drive.</p>"+
  '<button class="btn primary block" data-act="bk-prepare">Preparar respaldo</button><div id="bkout"></div></section>'+
  '<section class="card panel"><h2>Restaurar</h2><p>Carga un archivo de respaldo para recuperar tu información, por ejemplo si cambias de celular.</p><button class="btn block" data-act="restore">Elegir archivo de respaldo</button></section>'+
  (standalone?"":'<section class="card panel"><h2>Instalar como app</h2><ol><li>Abre esta página en <b>Safari</b> (iPhone) o <b>Chrome</b> (Android).</li><li>iPhone: botón Compartir → <b>Agregar a pantalla de inicio</b>. Android: menú ⋮ → <b>Instalar app</b>.</li><li>Usa siempre el ícono instalado: los datos de Safari y los de la app instalada son aparte, así que instala primero y registra después.</li></ol></section>')+
  '<section class="card panel"><h2>Almacenamiento</h2><p id="stor">Calculando…</p><div id="persist"></div></section>'+
  '<section class="card panel"><h2>Borrar todo</h2><p>Elimina todos los animales, fotos y registros de este celular. Haz un respaldo antes.</p><button class="btn danger block" data-act="wipe">Borrar todos los datos</button></section>';
}
async function ajustesExtra(){
  try{
    const e=await navigator.storage.estimate();const mb=n=>(n/1048576).toFixed(1)+" MB";
    $("#stor").textContent=S.animals.length+" animales, "+S.photos.length+" fotos. Espacio usado: "+mb(e.usage||0)+".";
  }catch(x){const s=$("#stor");if(s)s.textContent=S.animals.length+" animales, "+S.photos.length+" fotos."}
  try{
    const p=await navigator.storage.persisted();const el=$("#persist");if(!el)return;
    el.innerHTML=p?'<span class="ok">✓ El celular protege estos datos de borrado automático.</span>':'<p style="margin:0 0 4px">El navegador podría borrar los datos si se queda sin espacio. Instalar la app y hacer respaldos lo evita.</p><button class="btn block" data-act="persist">Pedir protección de datos</button>';
  }catch(x){}
}

/* ===== formularios en ventana ===== */
function eventSheet(animalId,ev){
  const e=ev||{tipo:"Vacuna",fecha:today(),detalle:"",peso:"",potrero:""};
  const pots=[...new Set(S.animals.map(x=>x.potrero).filter(Boolean))];
  const s=sheet('<h3>'+(ev?"Editar registro":"Nuevo registro")+'</h3><form autocomplete="off">'+
  '<div class="fld"><label for="e-tipo">Tipo</label><select id="e-tipo" name="tipo">'+TIPOS.map(t=>'<option '+(e.tipo===t?"selected":"")+">"+t+"</option>").join("")+"</select></div>"+
  '<div class="fld"><label for="e-fecha">Fecha</label><input id="e-fecha" type="date" name="fecha" value="'+e.fecha+'" required></div>'+
  '<div class="fld" id="e-pesow" hidden><label for="e-peso">Peso (kg)</label><input id="e-peso" name="peso" type="number" inputmode="decimal" step="0.1" value="'+esc(e.peso)+'"></div>'+
  '<div class="fld" id="e-potw" hidden><label for="e-pot">Nuevo potrero</label><input id="e-pot" name="potrero" list="e-pots" value="'+esc(e.potrero)+'"><datalist id="e-pots">'+pots.map(p=>'<option value="'+esc(p)+'">').join("")+"</datalist></div>"+
  '<div class="fld"><label for="e-det">Detalle</label><textarea id="e-det" name="detalle" placeholder="Producto, dosis, observaciones…">'+esc(e.detalle)+"</textarea></div>"+
  (ev?"":'<div class="fld"><label for="e-rep">Recordarme repetir en (días)</label><input id="e-rep" name="rep" type="number" inputmode="numeric" min="1" placeholder="Opcional. Ej. 30"><small>Crea un recordatorio automático en Pendientes.</small></div>')+
  '<div class="btns">'+(ev?'<button type="button" class="btn danger" data-x="del">Borrar</button>':'<button type="button" class="btn" data-x="cancel">Cancelar</button>')+'<button class="btn primary" type="submit">Guardar</button></div></form>');
  const o=s.parentNode,f=$("form",s),sel=$("#e-tipo",s);
  const upd=()=>{$("#e-pesow",s).hidden=sel.value!=="Peso";$("#e-potw",s).hidden=sel.value!=="Cambio de potrero"};upd();sel.addEventListener("change",upd);
  s.addEventListener("click",async x=>{const b=x.target.closest("[data-x]");if(!b)return;
    if(b.dataset.x==="cancel")closeSheet(o);
    if(b.dataset.x==="del"&&await confirmBox("¿Borrar este registro?","Borrar",true)){await del("events",ev.id);S.events=S.events.filter(z=>z.id!==ev.id);closeSheet(o);render(true)}});
  f.addEventListener("submit",async x=>{x.preventDefault();const d=Object.fromEntries(new FormData(f));
    const rec={id:ev?ev.id:uid(),animalId,tipo:d.tipo,fecha:d.fecha,detalle:d.detalle.trim(),peso:d.tipo==="Peso"?d.peso:"",potrero:d.tipo==="Cambio de potrero"?d.potrero.trim():"",creado:ev?ev.creado:Date.now()};
    await put("events",rec);
    const a=byId(animalId);
    if(rec.potrero&&!ev){a.potrero=rec.potrero;await put("animals",a)}
    const n=parseInt(d.rep,10);
    if(!ev&&n>0){await put("reminders",{id:uid(),animalId,fecha:addDays(d.fecha,n),texto:rec.tipo+(rec.detalle?": "+rec.detalle.slice(0,40):"")+" (repetir)",hecho:false,creado:Date.now()})}
    await loadAll();closeSheet(o);toast("Guardado");render(true)});
}
function remSheet(animalId,r){
  const e=r||{fecha:addDays(today(),30),texto:""};
  const s=sheet('<h3>'+(r?"Editar recordatorio":"Nuevo recordatorio")+'</h3><form autocomplete="off">'+
  '<div class="fld"><label for="r-tx">¿Qué hay que hacer?</label><input id="r-tx" name="texto" value="'+esc(e.texto)+'" placeholder="Ej. Vacuna contra aftosa" required></div>'+
  '<div class="fld"><label for="r-f">Fecha</label><input id="r-f" type="date" name="fecha" value="'+e.fecha+'" required><div class="quick"><button type="button" data-q="d:7">1 semana</button><button type="button" data-q="d:15">15 días</button><button type="button" data-q="m:1">1 mes</button><button type="button" data-q="m:3">3 meses</button><button type="button" data-q="m:6">6 meses</button></div></div>'+
  '<div class="btns">'+(r?'<button type="button" class="btn danger" data-x="del">Borrar</button>':'<button type="button" class="btn" data-x="cancel">Cancelar</button>')+'<button class="btn primary" type="submit">Guardar</button></div></form>');
  const o=s.parentNode,f=$("form",s);
  s.addEventListener("click",async x=>{
    const q=x.target.closest("[data-q]");if(q){const [k,n]=q.dataset.q.split(":");$("#r-f",s).value=k==="d"?addDays(today(),+n):addMonths(today(),+n);return}
    const b=x.target.closest("[data-x]");if(!b)return;
    if(b.dataset.x==="cancel")closeSheet(o);
    if(b.dataset.x==="del"&&await confirmBox("¿Borrar este recordatorio?","Borrar",true)){await del("reminders",r.id);S.reminders=S.reminders.filter(z=>z.id!==r.id);closeSheet(o);render(true)}});
  f.addEventListener("submit",async x=>{x.preventDefault();const d=Object.fromEntries(new FormData(f));
    await put("reminders",{id:r?r.id:uid(),animalId,fecha:d.fecha,texto:d.texto.trim(),hecho:r?r.hecho:false,hechoFecha:r?r.hechoFecha:null,creado:r?r.creado:Date.now()});
    await loadAll();closeSheet(o);toast("Guardado");render(true)});
}
function photoSheet(){
  const s=sheet('<h3>Agregar foto</h3><div class="btns"><button class="btn primary" data-x="cam">'+IC.foto.replace("<svg",'<svg width="22" height="22"')+' Tomar foto</button><button class="btn" data-x="gal">Galería</button></div>');
  const o=s.parentNode;
  s.addEventListener("click",x=>{const b=x.target.closest("[data-x]");if(!b)return;closeSheet(o);$(b.dataset.x==="cam"?"#inCam":"#inGal").click()});
}

/* ===== visor de fotos ===== */
async function openLightbox(aid,pid){
  const ph=photosOf(aid);if(!ph.length)return;const a=byId(aid);
  let idx=Math.max(0,ph.findIndex(p=>p.id===pid));
  const fulls=await Promise.all(ph.map(p=>getOne("full",p.id)));
  const urls=fulls.map((f,i)=>f?URL.createObjectURL(f.blob):thumbURL(ph[i]));
  const el=document.createElement("div");el.className="lb";document.body.classList.add("noscroll");
  el.innerHTML='<div class="lb-top"><button data-lb="close">Cerrar</button><span id="lbn"></span></div><div class="lb-track">'+urls.map(u=>'<div class="lb-slide"><img alt="" src="'+u+'"></div>').join("")+'</div><div class="lb-cap" id="lbc"></div><div class="lb-bar"><button data-lb="prev" aria-label="Anterior">‹</button><button data-lb="cover">Portada</button><button data-lb="edit">Editar</button><button class="del" data-lb="del">Borrar</button><button data-lb="next" aria-label="Siguiente">›</button></div>';
  document.body.appendChild(el);
  const tr=$(".lb-track",el);let t;
  const cap=()=>{const p=ph[idx];$("#lbn",el).textContent=(idx+1)+" / "+ph.length;
    $("#lbc",el).innerHTML="<b>"+esc(fmt(p.fecha))+"</b>"+(a.nacimiento&&edad(a.nacimiento,p.fecha)?" · "+esc(edad(a.nacimiento,p.fecha)):"")+(p.nota?"<small>"+esc(p.nota)+"</small>":"")+(a.portadaId===p.id?"<small>Foto de portada</small>":"")};
  const go=i=>{idx=Math.min(ph.length-1,Math.max(0,i));tr.scrollTo({left:idx*tr.clientWidth,behavior:"smooth"});cap()};
  const close=()=>{document.removeEventListener("keydown",key);el.remove();document.body.classList.remove("noscroll");urls.forEach((u,i)=>{if(fulls[i])URL.revokeObjectURL(u)})};
  const key=e=>{if(e.key==="Escape")close();if(e.key==="ArrowLeft")go(idx-1);if(e.key==="ArrowRight")go(idx+1)};
  document.addEventListener("keydown",key);
  tr.addEventListener("scroll",()=>{clearTimeout(t);t=setTimeout(()=>{const i=Math.round(tr.scrollLeft/tr.clientWidth);if(i!==idx){idx=i;cap()}},90)});
  el.addEventListener("click",async e=>{const b=e.target.closest("[data-lb]");if(!b)return;const p=ph[idx];
    switch(b.dataset.lb){
      case"close":close();break;case"prev":go(idx-1);break;case"next":go(idx+1);break;
      case"cover":a.portadaId=p.id;await put("animals",a);toast("Foto de portada lista");cap();render(true);break;
      case"edit":{const s=sheet('<h3>Editar foto</h3><form><div class="fld"><label for="p-f">Fecha de la foto</label><input id="p-f" type="date" name="fecha" value="'+p.fecha+'" required></div><div class="fld"><label for="p-n">Nota</label><input id="p-n" name="nota" value="'+esc(p.nota)+'" placeholder="Opcional"></div><div class="btns"><button type="button" class="btn" data-x="c">Cancelar</button><button class="btn primary">Guardar</button></div></form>');
        const o=s.parentNode;
        s.addEventListener("click",x=>{if(x.target.closest('[data-x="c"]'))closeSheet(o)});
        $("form",s).addEventListener("submit",async x=>{x.preventDefault();const d=Object.fromEntries(new FormData(x.target));
          p.fecha=d.fecha;p.nota=d.nota.trim();await put("photos",p);closeSheet(o);close();render(true);openLightbox(aid,p.id)});break}
      case"del":{if(await confirmBox("¿Borrar esta foto?","Borrar",true)){await del("photos",p.id);await del("full",p.id);if(a.portadaId===p.id){a.portadaId=null;await put("animals",a)}
          S.photos=await getAll("photos");close();render(true);const nx=ph[idx>0?idx-1:1];if(nx)openLightbox(aid,nx.id)}break}
    }});
  cap();requestAnimationFrame(()=>{tr.scrollLeft=idx*tr.clientWidth});
}

/* ===== respaldo ===== */
const b2d=b=>new Promise((r,j)=>{const f=new FileReader();f.onload=()=>r(f.result);f.onerror=()=>j(f.error);f.readAsDataURL(b)});
function d2b(u){const [h,b]=u.split(","),m=/data:([^;]+)/.exec(h)[1],bin=atob(b),n=bin.length,a=new Uint8Array(n);for(let i=0;i<n;i++)a[i]=bin.charCodeAt(i);return new Blob([a],{type:m})}
async function buildBackup(){
  const photos=[];
  for(const p of S.photos){const f=await getOne("full",p.id);if(f)photos.push({id:p.id,animalId:p.animalId,fecha:p.fecha,nota:p.nota,creado:p.creado,data:await b2d(f.blob)})}
  const data={app:"mi-ganado",version:1,fecha:new Date().toISOString(),animals:S.animals,events:S.events,reminders:S.reminders,photos};
  return new File([JSON.stringify(data)],"mi-ganado-respaldo-"+today()+".json",{type:"application/json"});
}
async function markBackup(){S.lastBackup=new Date().toISOString();await put("meta",{k:"lastBackup",v:S.lastBackup});const l=$("#lastbk");if(l)l.textContent="Último respaldo: hoy."}
function descargar(f){const u=URL.createObjectURL(f),a=document.createElement("a");a.href=u;a.download=f.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000)}
async function restaurar(file){
  let data;
  try{data=JSON.parse(await file.text());if(data.app!=="mi-ganado")throw 0}catch(e){toast("Ese archivo no es un respaldo de Mi Ganado");return}
  const modo=await new Promise(res=>{
    const s=sheet('<h3>Restaurar respaldo</h3><p style="margin-top:-6px;color:var(--mut)">'+data.animals.length+" animales y "+data.photos.length+' fotos. Respaldo del '+esc(fmt((data.fecha||"").slice(0,10)))+'.</p><div class="btns" style="flex-direction:column"><button class="btn primary" data-x="rep">Reemplazar todo lo que hay ahora</button><button class="btn" data-x="mez">Combinar con lo que ya tengo</button><button class="btn" data-x="no">Cancelar</button></div>');
    const o=s.parentNode;s.addEventListener("click",e=>{const b=e.target.closest("[data-x]");if(b){closeSheet(o);res(b.dataset.x)}});o.addEventListener("click",e=>{if(e.target===o)res("no")});});
  if(modo==="no")return;
  toast("Restaurando… esto puede tardar");
  try{
    if(modo==="rep")for(const n of["animals","photos","full","events","reminders"])await clear(n);
    for(const a of data.animals)await put("animals",a);
    for(const e of data.events||[])await put("events",e);
    for(const r of data.reminders||[])await put("reminders",r);
    for(const p of data.photos||[]){const full=d2b(p.data),b=await createImageBitmap(full),thumb=await drawBlob(b,360,.7);
      await put("photos",{id:p.id,animalId:p.animalId,fecha:p.fecha,nota:p.nota||"",thumb,creado:p.creado||Date.now()});await put("full",{id:p.id,blob:full})}
    await loadAll();toast("Respaldo restaurado");render(true);
  }catch(e){toast("No se pudo restaurar el respaldo")}
}
$("#inRestore").addEventListener("change",e=>{const f=e.target.files[0];e.target.value="";if(f)restaurar(f)});

/* ===== acciones ===== */
const go=h=>{location.hash=h};
document.addEventListener("click",async e=>{
  const t=e.target.closest("[data-act]");if(!t||t.closest(".overlay")||t.closest(".lb"))return;
  const act=t.dataset.act,id=t.dataset.id;const aid=currentId();
  switch(act){
    case"go":go(t.dataset.v);break;
    case"estado":ui.estado=t.dataset.v;render();break;
    case"photo-sheet":ui.target={type:"animal",id:aid};photoSheet();break;
    case"draft-cam":ui.target={type:"draft"};$("#inCam").click();break;
    case"draft-gal":ui.target={type:"draft"};$("#inGal").click();break;
    case"open-photo":openLightbox(aid,id);break;
    case"ev-new":eventSheet(aid);break;
    case"ev-edit":eventSheet(aid,S.events.find(x=>x.id===id));break;
    case"rem-new":remSheet(aid);break;
    case"rem-edit":remSheet(aid,S.reminders.find(x=>x.id===id));break;
    case"rem-toggle":{e.stopPropagation();const r=S.reminders.find(x=>x.id===id);r.hecho=!r.hecho;r.hechoFecha=r.hecho?today():null;await put("reminders",r);toast(r.hecho?"Hecho":"Pendiente otra vez");render(true);break}
    case"del-animal":if(await confirmBox("¿Eliminar este animal con todas sus fotos y registros?","Eliminar",true)){
      for(const p of S.photos.filter(p=>p.animalId===aid)){await del("photos",p.id);await del("full",p.id)}
      for(const x of S.events.filter(x=>x.animalId===aid))await del("events",x.id);
      for(const x of S.reminders.filter(x=>x.animalId===aid))await del("reminders",x.id);
      await del("animals",aid);await loadAll();toast("Animal eliminado");go("")}break;
    case"bk-prepare":{const out=$("#bkout");out.innerHTML='<p>Preparando…</p>';
      try{ui.bk=await buildBackup();const mb=(ui.bk.size/1048576).toFixed(1);
        out.innerHTML='<p class="ok" style="margin:10px 0 4px">✓ Respaldo listo ('+mb+' MB)</p><button class="btn primary block" data-act="bk-share">Guardar / compartir archivo</button><button class="btn block" data-act="bk-dl">Descargar</button><p style="font-size:13px">En iPhone elige «Guardar en Archivos». En Android se guarda en Descargas.</p>'}
      catch(x){out.innerHTML='<p style="color:var(--bad)">No se pudo preparar el respaldo.</p>'}break}
    case"bk-share":{const f=ui.bk;if(!f)break;
      try{if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:"Respaldo Mi Ganado"});await markBackup();toast("Respaldo guardado")}else{descargar(f);await markBackup();toast("Respaldo descargado")}}
      catch(x){if(x&&x.name==="AbortError")break;descargar(f);await markBackup();toast("Respaldo descargado")}break}
    case"bk-dl":if(ui.bk){descargar(ui.bk);await markBackup();toast("Respaldo descargado")}break;
    case"restore":$("#inRestore").click();break;
    case"persist":try{const ok=await navigator.storage.persist();toast(ok?"Datos protegidos":"El navegador no lo permitió");ajustesExtra()}catch(x){}break;
    case"wipe":if(await confirmBox("¿Borrar TODOS los datos de este celular?","Borrar todo",true)&&await confirmBox("Esta acción no se puede deshacer. ¿Seguro?","Sí, borrar todo",true)){
      for(const n of["animals","photos","full","events","reminders","meta"])await clear(n);S.lastBackup=null;await loadAll();toast("Datos borrados");go("")}break;
  }
});
document.addEventListener("input",e=>{if(e.target.id==="q"){ui.q=e.target.value;renderList()}});
document.addEventListener("change",e=>{
  if(e.target.id==="fpot"){ui.potrero=e.target.value;e.target.classList.toggle("on",!!ui.potrero);renderList()}
  if(e.target.id==="f-est"){$("#salida").hidden=e.target.value==="finca";if(e.target.value!=="finca"&&!$("#f-ef").value)$("#f-ef").value=today()}
});
document.addEventListener("submit",async e=>{
  if(e.target.id!=="fa")return;e.preventDefault();
  const d=Object.fromEntries(new FormData(e.target)),id=currentId(),old=id?byId(id):null;
  const arete=d.arete.trim(),nombre=d.nombre.trim();
  if(!arete&&!nombre&&!d.areteOficial.trim()){toast("Escribe al menos el arete o el nombre");return}
  if(arete&&S.animals.some(a=>a.arete===arete&&a.id!==id&&a.estado==="finca")&&!await confirmBox("Ya tienes otro animal en finca con el arete "+arete+". ¿Guardar de todos modos?","Guardar"))return;
  let nac=d.nacimiento;if(!nac&&d.meses!==""&&+d.meses>=0)nac=addMonths(today(),-Math.round(+d.meses));
  const a=Object.assign(old||{id:uid(),creado:Date.now(),portadaId:null},{arete,nombre,areteOficial:d.areteOficial.trim(),sexo:d.sexo,raza:d.raza.trim(),nacimiento:nac||"",madre:d.madre.trim(),padre:d.padre.trim(),potrero:d.potrero.trim(),estado:d.estado,estadoFecha:d.estado==="finca"?"":d.estadoFecha,estadoNota:d.estado==="finca"?"":d.estadoNota.trim(),notas:d.notas.trim()});
  await put("animals",a);
  if(!old&&ui.draft){for(const p of ui.draft.photos){const pid=await guardarFoto(a.id,p,p.fecha);if(!a.portadaId)a.portadaId=pid}await put("animals",a)}
  ui.draft=null;await loadAll();toast("Guardado");go("animal-"+a.id);
});

/* ===== router ===== */
const currentId=()=>{const m=location.hash.slice(1).match(/^(?:animal|editar)-(.+)$/);return m?m[1]:null};
function render(keep){
  const h=location.hash.slice(1);const y=window.scrollY;
  const app=$("#app");let tab=null;
  if(!db){app.innerHTML='<div class="empty"><h2>No se pueden guardar datos</h2><p>Este navegador no permite el almacenamiento. Abre la página en Safari o Chrome normal (no en modo privado).</p></div>';tabs(null);return}
  if(h===""){app.innerHTML=viewList();renderList();tab="hato"}
  else if(h==="pendientes"){app.innerHTML=viewPend();tab="pendientes"}
  else if(h==="ajustes"){app.innerHTML=viewAjustes();tab="ajustes";ajustesExtra()}
  else if(h==="nuevo"){app.innerHTML=viewForm(null)}
  else if(/^editar-/.test(h)){app.innerHTML=viewForm(currentId())}
  else if(/^animal-/.test(h)){app.innerHTML=viewAnimal(currentId())}
  else{app.innerHTML=viewList();renderList();tab="hato"}
  tabs(tab);
  if(keep)window.scrollTo(0,y);else if(h===""&&ui.scroll)window.scrollTo(0,ui.scroll);else window.scrollTo(0,0);
}
let lastHash="";
window.addEventListener("hashchange",()=>{
  if(lastHash==="")ui.scroll=window.scrollY;
  lastHash=location.hash.slice(1);
  if(!/^editar-|^nuevo$/.test(lastHash))ui.draft=null;
  render();
});

/* ===== arranque ===== */
(async()=>{
  try{db=await openDB();await loadAll()}catch(e){db=null}
  lastHash=location.hash.slice(1);render();
  try{if(db&&navigator.storage&&navigator.storage.persist)navigator.storage.persist()}catch(e){}
  try{if("serviceWorker"in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register("sw.js").catch(()=>{})}catch(e){}
})();
