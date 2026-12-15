import { $ } from "../lib/dom.js";
import { urgentes } from "../model/queries.js";
import { IC } from "../ui/icons.js";

export function tabs(active){
  const n=urgentes();
  const t=$("#tabs");t.hidden=!active;if(!active)return;
  t.innerHTML=[["","hato","Mi hato"],["pendientes","pend","Pendientes"],["ajustes","ajus","Respaldo"]].map(([h,i,l])=>
    '<a href="#'+h+'" class="'+(active===(h||"hato")?"on":"")+'">'+IC[i]+l+(h==="pendientes"&&n?'<span class="dot">'+n+"</span>":"")+"</a>").join("");
}
