// Hoja de un gasto o un ingreso: monto en colones enteros, fecha (hoy si es nuevo), categoría con
// botones (las usadas antes primero) y detalle opcional. Al editar, también Borrar (con confirmación).
import { today } from "../lib/dates";
import { $, esc, closestFrom, leerForm } from "../lib/dom";
import { uid } from "../lib/text";
import { FECHA_MAX, FECHA_MIN, LIMITES } from "../backup/validar";
import { RANGO_FECHA } from "../views/form";
import {
  categoriasParaElegir,
  leerMonto,
  nombreCategoriaUsado,
  type LecturaMonto,
} from "../model/cuentas";
import {
  borrarMovimiento,
  CategoriaRepetida,
  guardarCategoria,
  guardarMovimiento,
} from "../db/repo";
import { S, recargarDatos, requestRender } from "../state";
import { sheet, closeSheet, confirmBox, fondo, alEnviar } from "../ui/sheet";
import { toast, avisarFallo, escuchar } from "../ui/toast";
import type { Categoria, Movimiento, TipoMovimiento } from "../model/types";

const NOMBRE: Record<TipoMovimiento, string> = { gasto: "gasto", ingreso: "ingreso" };
export const FALTA_CATEGORIA = "Elige una categoría.";
export const FALTA_NOMBRE_CATEGORIA = "Escribe el nombre de la categoría.";
export const CATEGORIA_REPETIDA = "Ya hay una categoría con ese nombre.";
export const FECHA_MALA = "Elige una fecha.";
/** ¿Fecha que el respaldo acepta? iOS no hace cumplir min y max del campo de fecha. */
const fechaBuena = (f: string) => /^\d{4}-\d{2}-\d{2}$/.test(f) && f >= FECHA_MIN && f <= FECHA_MAX;

/** Botones de categoría: un radio por categoría dentro de un fieldset con su leyenda. */
export const categoriasHTML = (cats: Categoria[], elegida: string) =>
  cats
    .map(
      (c) =>
        '<label class="chip"><input type="radio" name="categoria" value="' +
        esc(c.id) +
        '"' +
        (c.id === elegida ? " checked" : "") +
        ">" +
        esc(c.nombre) +
        "</label>",
    )
    .join("");

/** HTML de la hoja. `m` es el movimiento que se edita, o null si es nuevo. */
export function movimientoSheetHTML(
  tipo: TipoMovimiento,
  m: Movimiento | null,
  cats: Categoria[],
  hoy = today(),
) {
  const n = NOMBRE[tipo];
  return (
    "<h3>" +
    (m ? "Editar " + n : tipo === "gasto" ? "Nuevo gasto" : "Nuevo ingreso") +
    '</h3><form autocomplete="off" novalidate>' +
    '<div class="fld"><label for="m-monto">Monto en colones</label><input id="m-monto" name="monto" inputmode="numeric" enterkeyhint="done" placeholder="Ej. 15000" value="' +
    (m ? String(m.monto) : "") +
    '"><small>Sin céntimos. Puedes escribirlo con puntos: 15.000</small></div>' +
    '<p class="error-campo" id="m-error" hidden></p>' +
    '<div class="fld"><label for="m-fecha">Fecha</label><input id="m-fecha" type="date" name="fecha"' +
    RANGO_FECHA +
    ' value="' +
    esc(m ? m.fecha : hoy) +
    '" required></div><p class="error-campo" id="m-fecha-error" hidden></p>' +
    '<fieldset class="cats" id="m-cats"><legend>Categoría</legend><div class="chips" id="m-chips">' +
    categoriasHTML(cats, m ? m.categoriaId : "") +
    '</div><button type="button" class="chip otra" data-x="cat-nueva" aria-expanded="false" aria-controls="m-nueva">+ Agregar categoría</button>' +
    '<div class="fld" id="m-nueva" hidden><label for="m-cat-nom">Nombre de la categoría nueva</label><input id="m-cat-nom" maxlength="' +
    LIMITES.categoria.nombre +
    '" placeholder="Ej. Combustible"><button type="button" class="btn block" data-x="cat-agregar">Agregar</button></div>' +
    '</fieldset><p class="error-campo" id="m-cat-error" hidden></p>' +
    '<div class="fld"><label for="m-det">Detalle (opcional)</label><textarea id="m-det" name="detalle" maxlength="' +
    LIMITES.movimiento.detalle +
    '" placeholder="A quién, qué se compró…">' +
    esc(m ? m.detalle : "") +
    "</textarea></div>" +
    '<div class="btns"><button type="button" class="btn" data-x="cancel">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>' +
    (m
      ? '<div class="zona-borrar"><button type="button" class="btn danger block" data-x="del">Borrar este ' +
        n +
        "</button></div>"
      : "") +
    "</form>"
  );
}

/** Muestra (o quita, con msg "") un error debajo de un campo y lo enlaza para VoiceOver. */
function marcar(s: HTMLElement, errorId: string, campo: HTMLElement, msg: string) {
  const p = $("#" + errorId, s);
  p.textContent = msg;
  p.hidden = !msg;
  if (msg) {
    campo.setAttribute("aria-invalid", "true");
    campo.setAttribute("aria-describedby", errorId);
  } else {
    campo.removeAttribute("aria-invalid");
    campo.removeAttribute("aria-describedby");
  }
}

/** Lee y revisa el monto escrito: error debajo del campo si no sirve. */
export function revisarMonto(s: HTMLElement): LecturaMonto {
  const i = $<HTMLInputElement>("#m-monto", s),
    r = leerMonto(i.value);
  marcar(s, "m-error", i, r.error ?? "");
  return r;
}

/** Hoja para anotar (sin `m`) o editar un gasto o un ingreso. */
export function movimientoSheet(tipo: TipoMovimiento, m?: Movimiento) {
  const actual = m?.categoriaId ?? "";
  const s = sheet(
    movimientoSheetHTML(
      tipo,
      m ?? null,
      categoriasParaElegir(tipo, S.categorias, S.movimientos, actual),
    ),
  );
  const o = fondo(s),
    f = $<HTMLFormElement>("form", s),
    cats = $("#m-cats", s);
  s.addEventListener("input", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "m-monto" && !$("#m-error", s).hidden) marcar(s, "m-error", t, "");
    if (t.id === "m-cat-nom") marcar(s, "m-cat-error", t, "");
  });
  s.addEventListener("change", (e) => {
    if ((e.target as HTMLInputElement).name === "categoria") marcar(s, "m-cat-error", cats, "");
  });
  escuchar(s, "click", async (x) => {
    const b = closestFrom(x, "[data-x]");
    if (!b) return;
    switch (b.dataset.x) {
      case "cancel":
        closeSheet(o);
        break;
      case "cat-nueva": {
        const caja = $("#m-nueva", s);
        caja.hidden = !caja.hidden;
        b.setAttribute("aria-expanded", String(!caja.hidden));
        if (!caja.hidden) $<HTMLInputElement>("#m-cat-nom", s).focus();
        break;
      }
      case "cat-agregar": {
        const i = $<HTMLInputElement>("#m-cat-nom", s),
          nombre = i.value.trim();
        const error = !nombre
          ? FALTA_NOMBRE_CATEGORIA
          : nombreCategoriaUsado(nombre, tipo, S.categorias)
            ? CATEGORIA_REPETIDA
            : "";
        if (error) {
          marcar(s, "m-cat-error", i, error);
          i.focus();
          return;
        }
        const c: Categoria = { id: uid(), creado: Date.now(), nombre, tipo, archivada: false };
        try {
          await guardarCategoria(c);
        } catch (e) {
          if (e instanceof CategoriaRepetida) marcar(s, "m-cat-error", i, CATEGORIA_REPETIDA);
          else avisarFallo(e, "No se pudo guardar la categoría. Vuelve a intentar.");
          return;
        }
        if (!(await recargarDatos())) return;
        // La nueva queda elegida; lo demás que ya se había escrito no se toca.
        $("#m-chips", s).innerHTML = categoriasHTML(
          categoriasParaElegir(tipo, S.categorias, S.movimientos, c.id),
          c.id,
        );
        i.value = "";
        $("#m-nueva", s).hidden = true;
        $('[data-x="cat-nueva"]', s).setAttribute("aria-expanded", "false");
        marcar(s, "m-cat-error", cats, "");
        s.querySelector<HTMLInputElement>('input[name="categoria"]:checked')?.focus();
        toast("Categoría agregada");
        break;
      }
      case "del":
        if (!(await confirmBox("¿Borrar este " + NOMBRE[tipo] + "?", "Borrar", true))) return;
        try {
          await borrarMovimiento(m!.id);
        } catch (e) {
          avisarFallo(e, "No se pudo borrar. No se cambió nada.");
          return;
        }
        closeSheet(o);
        if (await recargarDatos()) toast("Borrado");
        requestRender(true);
        break;
    }
  });
  alEnviar(f, async () => {
    const r = revisarMonto(s);
    if (r.error !== undefined) {
      $("#m-monto", s).focus();
      return;
    }
    const d = leerForm(f);
    const campoFecha = $("#m-fecha", s);
    if (!fechaBuena(d.fecha)) {
      marcar(s, "m-fecha-error", campoFecha, FECHA_MALA);
      campoFecha.focus();
      return;
    }
    marcar(s, "m-fecha-error", campoFecha, "");
    const categoriaId = s.querySelector<HTMLInputElement>('input[name="categoria"]:checked')?.value;
    if (!categoriaId) {
      marcar(s, "m-cat-error", cats, FALTA_CATEGORIA);
      s.querySelector<HTMLInputElement>('input[name="categoria"]')?.focus();
      return;
    }
    const nuevo: Movimiento = {
      id: m ? m.id : uid(),
      creado: m ? m.creado : Date.now(),
      tipo,
      fecha: d.fecha,
      monto: r.monto,
      categoriaId,
      detalle: d.detalle.trim(),
      animalId: "",
      origen: "manual",
      refId: "",
    };
    try {
      await guardarMovimiento(nuevo);
    } catch (e) {
      avisarFallo(e, "No se pudo guardar. No se cambió nada: vuelve a intentar.");
      return;
    }
    closeSheet(o);
    if (await recargarDatos()) toast("Guardado");
    requestRender(true);
  });
}
