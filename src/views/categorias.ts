// Pantalla Categorías (#categorias, desde Cuentas): las categorías propias de gastos y de ingresos.
// Se agregan, se renombran y se archivan (no salen para elegir, pero sus movimientos se siguen
// viendo con su nombre). Solo se borra una que ningún movimiento usa. Las fijas no se cambian.
import { esc } from "../lib/dom";
import { plural } from "../lib/text";
import { S } from "../state";
import type { Categoria, TipoMovimiento } from "../model/types";

/** Cuántos movimientos usan cada categoría. */
export function usosCategorias() {
  const u = new Map<string, number>();
  for (const m of S.movimientos) u.set(m.categoriaId, (u.get(m.categoriaId) ?? 0) + 1);
  return (id: string) => u.get(id) ?? 0;
}
const ordenar = (cs: Categoria[]) =>
  [...cs].sort((a, b) => a.nombre.localeCompare(b.nombre, "es") || a.creado - b.creado);

function grupoHTML(tit: string, cs: Categoria[], uso: (id: string) => number) {
  if (!cs.length) return "";
  return (
    '<h2 class="grp">' +
    tit +
    '</h2><div class="card lista-categorias">' +
    ordenar(cs)
      .map(
        (c) =>
          '<button type="button" class="row' +
          (c.archivada ? " archivada" : "") +
          '" data-act="cat-abrir" data-id="' +
          esc(c.id) +
          '"><span class="grow"><span class="tp">' +
          esc(c.nombre) +
          '</span><span class="dt">' +
          (c.archivada ? "Archivada · " : "") +
          plural(uso(c.id), "movimiento", "movimientos") +
          "</span></span></button>",
      )
      .join("") +
    "</div>"
  );
}

export function viewCategorias() {
  const uso = usosCategorias(),
    activas = (t: TipoMovimiento) => S.categorias.filter((c) => c.tipo === t && !c.archivada);
  return (
    '<header class="top"><button class="back" data-act="go" data-v="cuentas" aria-label="Volver">‹</button><div class="grow"><h1>Categorías</h1><div class="sub">' +
    plural(S.categorias.length, "categoría tuya", "categorías tuyas") +
    "</div></div></header>" +
    (S.categorias.length
      ? grupoHTML("Gastos", activas("gasto"), uso) +
        grupoHTML("Ingresos", activas("ingreso"), uso) +
        grupoHTML(
          "Archivadas",
          S.categorias.filter((c) => c.archivada),
          uso,
        )
      : '<div class="empty"><h2>Todavía no tienes categorías propias</h2><p>Las que vienen con la app sirven para casi todo. Si te falta una, agrégala aquí.</p></div>') +
    '<div class="card panel"><p>Las categorías que vienen con la app no se cambian. Una categoría tuya que ya usaste no se puede borrar, pero sí archivar: deja de salir al anotar y sus movimientos se siguen viendo.</p>' +
    '<button type="button" class="btn primary block" data-act="cat-nueva">Agregar categoría</button></div>'
  );
}
