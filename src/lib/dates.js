// Las fechas de negocio son texto "YYYY-MM-DD" en hora local.
export const pad=n=>String(n).padStart(2,"0");
export const ymd=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
export const today=()=>ymd(new Date());
export const parse=s=>{const [y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d)};
export const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return ymd(d)};
export const addMonths=(s,n)=>{const d=parse(s);d.setMonth(d.getMonth()+n);return ymd(d)};
export const fmt=s=>s?parse(s).toLocaleDateString("es-CR",{day:"numeric",month:"short",year:"numeric"}):"";
export const daysDiff=(a,b)=>Math.round((parse(a)-parse(b))/864e5);
/** Edad legible a partir del nacimiento, a hoy o a la fecha `ref`. */
export function edad(nac,ref){
  if(!nac)return"";const r=ref?parse(ref):new Date(),b=parse(nac);
  let m=(r.getFullYear()-b.getFullYear())*12+(r.getMonth()-b.getMonth());
  if(r.getDate()<b.getDate())m--;
  if(m<0)return"";
  if(m<1){const d=Math.max(0,Math.floor((r-b)/864e5));return d+(d===1?" día":" días")}
  if(m<24)return m+(m===1?" mes":" meses");
  const a=Math.floor(m/12),x=m%12;return a+" años"+(x?" y "+x+" m":"");
}
