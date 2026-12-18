// Hojas de la pantalla Categorías: agregar una (nombre y si es de gastos o de ingresos), y la de cada
// categoría propia (renombrar, archivar o volver a usar, y borrar si ningún movimiento la usa).
import { $, esc, closestFrom, leerForm } from "../lib/dom";
import { plural, uid } from "../lib/text";
import { LIMITES } from "../backup/validar";
import { borrarCategoria, CategoriaEnUso, CategoriaRepetida, guardarCategoria } from "../db/repo";
import { S, recargarDatos, requestRender } from "../state";
import { sheet, closeSheet, confirmBox, fondo, alEnviar } from "../ui/sheet";
import { toast, avisarFallo, escuchar } from "../ui/toast";
import { usosCategorias } from "../views/categorias";
import type { Categoria, TipoMovimiento } from "../model/types";
import { CATEGORIA_REPETIDA, FALTA_NOMBRE_CATEGORIA } from "./movimiento";

const campoNombre = (valor: string) =>
  '<div class="fld"><label for="k-nom">Nombre</label><input id="k-nom" name="nombre" maxlength="' +
  LIMITES.categoria.nombre +
  '" value="' +
  esc(valor) +
  '" placeholder="Ej. Combustible" required></div><p class="error-campo" id="k-error" hidden></p>';

function marcarError(s: HTMLElement, msg: string) {
  const p = $("#k-error", s),
    i = $<HTMLInputElement>("#k-nom", s);
  p.textContent = msg;
  p.hidden = !msg;
  if (msg) {
    i.setAttribute("aria-invalid", "true");
    i.setAttribute("aria-describedby", "k-error");
    i.focus();
  } else {
    i.removeAttribute("aria-invalid");
    i.removeAttribute("aria-describedby");
  }
}

/** HTML de «Agregar categoría»: nombre y tipo (gastos o ingresos). */
export const nuevaCategoriaHTML = (tipo: TipoMovimiento = "gasto") =>
  '<h3>Agregar categoría</h3><form autocomplete="off">' +
  campoNombre("") +
  '<fieldset class="cats"><legend>Es para</legend><div class="chips">' +
  (
    [
      ["gasto", "Gastos"],
      ["ingreso", "Ingresos"],
    ] as const
  )
    .map(
      ([v, l]) =>
        '<label class="chip"><input type="radio" name="tipo" value="' +
        v +
        '"' +
        (v === tipo ? " checked" : "") +
        ">" +
        l +
        "</label>",
    )
    .join("") +
  "</div></fieldset>" +
  '<div class="btns"><button type="button" class="btn" data-x="cancel">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div></form>';

/** HTML de la hoja de una categoría propia. `usos`: cuántos movimientos la usan. */
export function categoriaHTML(c: Categoria, usos: number) {
  return (
    "<h3>" +
    esc(c.nombre) +
    '</h3><p class="hoja-sub">' +
    (c.tipo === "gasto" ? "Categoría de gastos" : "Categoría de ingresos") +
    (c.archivada ? ", archivada" : "") +
    ". " +
    plural(usos, "movimiento", "movimientos") +
    '.</p><form autocomplete="off">' +
    campoNombre(c.nombre) +
    '<div class="btns"><button type="button" class="btn" data-x="cancel">Cancelar</button><button class="btn primary" type="submit">Guardar nombre</button></div></form>' +
    '<div class="btns col"><button type="button" class="btn block" data-x="archivar">' +
    (c.archivada ? "Volver a usar esta categoría" : "Archivar (que no salga al anotar)") +
    "</button></div>" +
    '<div class="zona-borrar">' +
    (usos
      ? "<p>No se puede borrar: la usa" +
        (usos === 1 ? " 1 movimiento" : "n " + usos + " movimientos") +
        ". Puedes archivarla.</p>"
      : '<button type="button" class="btn danger block" data-x="del">Borrar esta categoría</button>') +
    "</div>"
  );
}

/** Guarda; si el nombre falta o se repite, lo dice en el campo y devuelve false. */
async function guardar(s: HTMLElement, c: Categoria) {
  if (!c.nombre.trim()) {
    marcarError(s, FALTA_NOMBRE_CATEGORIA);
    return false;
  }
  try {
    await guardarCategoria(c);
  } catch (e) {
    if (e instanceof CategoriaRepetida) marcarError(s, CATEGORIA_REPETIDA);
    else avisarFallo(e, "No se pudo guardar. No se cambió nada: vuelve a intentar.");
    return false;
  }
  return true;
}
const quitarErrorAlEscribir = (s: HTMLElement) =>
  s.addEventListener("input", (e) => {
    if ((e.target as HTMLElement).id === "k-nom" && !$("#k-error", s).hidden) marcarError(s, "");
  });

/** Hoja «Agregar categoría». */
export function nuevaCategoriaSheet() {
  const s = sheet(nuevaCategoriaHTML());
  const o = fondo(s),
    f = $<HTMLFormElement>("form", s);
  quitarErrorAlEscribir(s);
  s.addEventListener("click", (x) => {
    if (closestFrom(x, '[data-x="cancel"]')) closeSheet(o);
  });
  alEnviar(f, async () => {
    const d = leerForm(f);
    const c: Categoria = {
      id: uid(),
      creado: Date.now(),
      nombre: d.nombre,
      tipo: d.tipo === "ingreso" ? "ingreso" : "gasto",
      archivada: false,
    };
    if (!(await guardar(s, c))) return;
    closeSheet(o);
    if (await recargarDatos()) toast("Guardado");
    requestRender(true);
  });
}

/** Hoja de una categoría propia: renombrar, archivar o volver a usar, y borrar si nadie la usa. */
export function categoriaSheet(id: string) {
  const c = S.categorias.find((x) => x.id === id);
  if (!c) return;
  const s = sheet(categoriaHTML(c, usosCategorias()(id)));
  const o = fondo(s),
    f = $<HTMLFormElement>("form", s);
  quitarErrorAlEscribir(s);
  const listo = async (msg: string) => {
    closeSheet(o);
    if (await recargarDatos()) toast(msg);
    requestRender(true);
  };
  escuchar(s, "click", async (x) => {
    const b = closestFrom(x, "[data-x]");
    if (!b) return;
    if (b.dataset.x === "cancel") closeSheet(o);
    if (b.dataset.x === "archivar") {
      try {
        await guardarCategoria({ ...c, archivada: !c.archivada });
      } catch (e) {
        avisarFallo(e, "No se pudo guardar. No se cambió nada: vuelve a intentar.");
        return;
      }
      await listo(c.archivada ? "Se puede usar otra vez" : "Archivada");
    }
    if (
      b.dataset.x === "del" &&
      (await confirmBox("¿Borrar la categoría «" + c.nombre + "»?", "Borrar", true))
    ) {
      try {
        await borrarCategoria(c.id);
      } catch (e) {
        avisarFallo(
          e,
          e instanceof CategoriaEnUso
            ? "No se puede borrar: un movimiento la usa. No se cambió nada."
            : "No se pudo borrar. No se cambió nada.",
        );
        return;
      }
      await listo("Borrada");
    }
  });
  alEnviar(f, async () => {
    if (!(await guardar(s, { ...c, nombre: leerForm(f).nombre }))) return;
    await listo("Guardado");
  });
}
