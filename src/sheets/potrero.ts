// Hojas de la pantalla Potreros: agregar uno, y el de cada potrero (renombrar, unir con otro, borrar).
import { $, esc, closestFrom, leerForm } from "../lib/dom";
import { plural, uid } from "../lib/text";
import { LIMITES } from "../backup/validar";
import { ordenarPotreros } from "../model/potreros";
import {
  borrarPotrero,
  guardarPotrero,
  PotreroEnUso,
  PotreroRepetido,
  unirPotreros,
} from "../db/repo";
import { S, recargarDatos, requestRender } from "../state";
import { sheet, closeSheet, confirmBox, fondo, alEnviar } from "../ui/sheet";
import { toast, avisarFallo, escuchar } from "../ui/toast";
import { usosPotreros } from "../views/potreros";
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

/** HTML de la hoja de un potrero. `otros`: los demás potreros, para unir. */
export function potreroHTML(p: Potrero, otros: Potrero[], animales: number, registros: number) {
  const enUso = animales + registros > 0;
  return (
    "<h3>" +
    esc(p.nombre) +
    '</h3><form autocomplete="off">' +
    campoNombre(p.nombre) +
    '<div class="btns"><button type="button" class="btn" data-x="cancel">Cancelar</button><button class="btn primary" type="submit">Guardar nombre</button></div></form>' +
    (otros.length
      ? '<div class="fld unir"><label for="p-unir">Unir con otro potrero</label><select id="p-unir">' +
        otros
          .map((o) => '<option value="' + esc(o.id) + '">' + esc(o.nombre) + "</option>")
          .join("") +
        '</select><small>Sus animales y registros pasan al potrero que elijas, y este desaparece.</small><button type="button" class="btn block" data-x="unir">Unir</button></div>'
      : "") +
    '<div class="zona-borrar">' +
    (enUso
      ? "<p>No se puede borrar: lo usan " +
        [
          animales ? plural(animales, "animal", "animales") : "",
          registros ? plural(registros, "registro", "registros") : "",
        ]
          .filter(Boolean)
          .join(" y ") +
        ". Puedes unirlo con otro.</p>"
      : '<button type="button" class="btn danger block" data-x="del">Borrar este potrero</button>') +
    "</div>"
  );
}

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
    const p: Potrero = { id: uid(), creado: Date.now(), nombre: "", tipo: "propio" };
    if (!(await guardarNombre(s, p, leerForm(f).nombre))) return;
    closeSheet(o);
    if (await recargarDatos()) toast("Guardado");
    requestRender(true);
  });
}

/** Hoja de un potrero: renombrar, unir con otro o borrar. */
export function potreroSheet(id: string) {
  const p = S.potreros.find((x) => x.id === id);
  if (!p) return;
  const u = usosPotreros()(id);
  const otros = ordenarPotreros(S.potreros.filter((x) => x.id !== id));
  const s = sheet(potreroHTML(p, otros, u.animales, u.registros));
  const o = fondo(s),
    f = $<HTMLFormElement>("form", s);
  limpiarAlEscribir(s);
  escuchar(s, "click", async (x) => {
    const b = closestFrom(x, "[data-x]");
    if (!b) return;
    if (b.dataset.x === "cancel") closeSheet(o);
    if (b.dataset.x === "unir") {
      const destino = S.potreros.find((d) => d.id === $<HTMLSelectElement>("#p-unir", s).value);
      if (!destino) return;
      const que = [
        u.animales ? plural(u.animales, "animal", "animales") : "",
        u.registros ? plural(u.registros, "registro", "registros") : "",
      ]
        .filter(Boolean)
        .join(" y ");
      if (
        !(await confirmBox(
          "¿Unir «" +
            p.nombre +
            "» con «" +
            destino.nombre +
            "»? " +
            (que ? "Sus " + que + " pasan a «" + destino.nombre + "». " : "") +
            "«" +
            p.nombre +
            "» desaparece.",
          "Unir",
        ))
      )
        return;
      try {
        await unirPotreros(p.id, destino.id);
      } catch (e) {
        avisarFallo(e, "No se pudieron unir. No se cambió nada.");
        return;
      }
      closeSheet(o);
      if (await recargarDatos()) toast("Potreros unidos");
      requestRender(true);
    }
    if (b.dataset.x === "del" && (await confirmBox("¿Borrar este potrero?", "Borrar", true))) {
      try {
        await borrarPotrero(p.id);
      } catch (e) {
        avisarFallo(
          e,
          e instanceof PotreroEnUso
            ? "No se puede borrar: algún animal o registro lo usa. Puedes unirlo con otro."
            : "No se pudo borrar. No se cambió nada.",
        );
        return;
      }
      closeSheet(o);
      await recargarDatos();
      requestRender(true);
    }
  });
  alEnviar(f, async () => {
    if (!(await guardarNombre(s, p, leerForm(f).nombre))) return;
    closeSheet(o);
    if (await recargarDatos()) toast("Guardado");
    requestRender(true);
  });
}
