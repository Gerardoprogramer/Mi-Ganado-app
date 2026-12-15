/** Atajo de querySelector. */
export const $=(s,el=document)=>el.querySelector(s);
/** Escapa texto para meterlo en HTML. Todo texto del usuario pasa por aquí. */
export const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
