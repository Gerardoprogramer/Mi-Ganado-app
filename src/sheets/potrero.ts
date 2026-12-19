// Hoja «Agregar potrero» de la pantalla Potreros. Lo demás de cada potrero va en su pantalla (views/potrero.ts).
import { $, esc, closestFrom, leerForm } from "../lib/dom";
import { uid } from "../lib/text";
import { LIMITES } from "../backup/validar";
import { guardarPotrero, PotreroRepetido } from "../db/repo";
import { recargarDatos, requestRender } from "../state";
import { sheet, closeSheet, fondo, alEnviar } from "../ui/sheet";
import { toast, avisarFallo } from "../ui/toast";
import type { Potrero } from "../model/types";

export const NOMBRE_REPETIDO =
  "Ya hay un potrero con ese nombre. Para juntarlos, usa «Unir con otro potrero».";
const FALTA_NOMBRE = "Escribe el nombre del potrero.";

/** Campo del nombre, con su error debajo (lo lee VoiceOver con aria-describedby). */
const campoNombre = (valor: string) =>
  '<div class="fld"><label for="p-nom">Nombre</label><input id="p-nom" name="nombre" maxlength="' +
  LIMITES.potrero.nombre +
  '" value="' +
  esc(valor) +
  '" placeholder="Ej. Potrero norte" required></div><p class="error-campo" id="p-error" hidden></p>';
/** Muestra un error debajo del nombre y lleva el foco al campo. */
function marcarError(s: HTMLElement, msg: string) {
  const p = $("#p-error", s),
    i = $<HTMLInputElement>("#p-nom", s);
  p.textContent = msg;
  p.hidden = false;
  i.setAttribute("aria-invalid", "true");
  i.setAttribute("aria-describedby", "p-error");
  i.focus();
}

/** Al escribir en el nombre, el error se quita. */
function limpiarAlEscribir(s: HTMLElement) {
  s.addEventListener("input", (e) => {
    if ((e.target as HTMLElement).id !== "p-nom") return;
    const p = $("#p-error", s);
    if (p.hidden) return;
    p.hidden = true;
    p.textContent = "";
    const i = $("#p-nom", s);
    i.removeAttribute("aria-invalid");
    i.removeAttribute("aria-describedby");
  });
}

/** HTML de la hoja «Agregar potrero». */
export const nuevoPotreroHTML = () =>
  '<h3>Agregar potrero</h3><form autocomplete="off">' +
  campoNombre("") +
  '<div class="btns"><button type="button" class="btn" data-x="cancel">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div></form>';

/** Guarda el nombre; si falla por nombre repetido o vacío, lo dice en el campo y devuelve false. */
async function guardarNombre(s: HTMLElement, p: Potrero, nombre: string) {
  if (!nombre.trim()) {
    marcarError(s, FALTA_NOMBRE);
    return false;
  }
  try {
    await guardarPotrero({ ...p, nombre });
  } catch (e) {
    if (e instanceof PotreroRepetido) marcarError(s, NOMBRE_REPETIDO);
    else avisarFallo(e, "No se pudo guardar. No se cambió nada: vuelve a intentar.");
    return false;
  }
  return true;
}

/** Hoja «Agregar potrero». */
export function nuevoPotreroSheet() {
  const s = sheet(nuevoPotreroHTML());
  const o = fondo(s),
    f = $<HTMLFormElement>("form", s);
  limpiarAlEscribir(s);
  s.addEventListener("click", (x) => {
    if (closestFrom(x, '[data-x="cancel"]')) closeSheet(o);
  });
  alEnviar(f, async () => {
    const p: Potrero = {
      id: uid(),
      creado: Date.now(),
      nombre: "",
      tipo: "propio",
      archivado: false,
    };
    if (!(await guardarNombre(s, p, leerForm(f).nombre))) return;
    closeSheet(o);
    if (await recargarDatos()) toast("Guardado");
    requestRender(true);
  });
}
