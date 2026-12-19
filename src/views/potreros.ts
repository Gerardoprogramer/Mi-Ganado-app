// Pantalla Potreros (#potreros): la lista de potreros con cuántos animales tiene cada uno, si es
// propio o alquilado, y los archivados aparte. Tocar uno abre su pantalla (#potrero-<id>): nombre,
// alquiler, unir con otro, archivar o borrar.
import { esc } from "../lib/dom";
import { norm, plural } from "../lib/text";
import { ordenarPotreros } from "../model/potreros";
import { S } from "../state";
import type { Potrero } from "../model/types";
import { descripcionPotrero } from "./potrero";

/** Cuántos animales en finca, animales en total y registros apuntan a cada potrero. */
export function usosPotreros() {
  const u = new Map<string, { finca: number; animales: number; registros: number }>();
  const de = (id: string) => {
    let x = u.get(id);
    if (!x) u.set(id, (x = { finca: 0, animales: 0, registros: 0 }));
    return x;
  };
  for (const a of S.animals)
    if (a.potreroId) {
      const x = de(a.potreroId);
      x.animales++;
      if (a.estado === "finca") x.finca++;
    }
  for (const e of S.events) if (e.potreroId) de(e.potreroId).registros++;
  return (id: string) => u.get(id) ?? { finca: 0, animales: 0, registros: 0 };
}

/** Grupos de potreros que solo cambian en mayúsculas o tildes («La Loma» y «la loma»): parecen el mismo. */
export function parecidos(ps: Potrero[]) {
  const g = new Map<string, Potrero[]>();
  for (const p of ordenarPotreros(ps)) {
    const k = norm(p.nombre);
    g.set(k, [...(g.get(k) ?? []), p]);
  }
  return [...g.values()].filter((l) => l.length > 1);
}

const filaPotrero = (p: Potrero, finca: number) =>
  '<button type="button" class="row" data-act="go" data-v="potrero-' +
  esc(p.id) +
  '"><span class="grow"><span class="tp">' +
  esc(p.nombre) +
  '</span><span class="dt">' +
  plural(finca, "animal en finca", "animales en finca") +
  '</span><span class="dt">' +
  descripcionPotrero(p) +
  "</span></span></button>";

export function viewPotreros() {
  const todos = ordenarPotreros(S.potreros),
    ps = todos.filter((p) => !p.archivado),
    archivados = todos.filter((p) => p.archivado),
    uso = usosPotreros(),
    rep = parecidos(ps);
  return (
    '<header class="top"><button class="back" data-act="go" data-v="" aria-label="Volver">‹</button><div class="grow"><h1>Potreros</h1><div class="sub">' +
    plural(ps.length, "potrero", "potreros") +
    (archivados.length ? " · " + plural(archivados.length, "archivado", "archivados") : "") +
    "</div></div></header>" +
    (rep.length
      ? '<div class="banner"><span>' +
        rep
          .map(
            (l) =>
              "Parecen el mismo potrero: " +
              l.map((p) => "«" + esc(p.nombre) + "»").join(" y ") +
              ".",
          )
          .join(" ") +
        " Toca uno y usa «Unir con otro potrero».</span></div>"
      : "") +
    (ps.length
      ? '<div class="card lista-potreros">' +
        ps.map((p) => filaPotrero(p, uso(p.id).finca)).join("") +
        "</div>"
      : '<div class="empty"><h2>Todavía no hay potreros</h2><p>Agrégalos aquí o escríbelos en la ficha de cada animal.</p></div>') +
    '<div class="card panel"><p>Si le cambias el nombre a un potrero, cambia en todos sus animales y registros. Tócalo para decir si es alquilado.</p>' +
    '<button type="button" class="btn primary block" data-act="pot-nuevo">Agregar potrero</button></div>' +
    (archivados.length
      ? '<h2 class="grp">Archivados</h2><div class="card lista-potreros">' +
        archivados.map((p) => filaPotrero(p, uso(p.id).finca)).join("") +
        "</div>"
      : "")
  );
}
