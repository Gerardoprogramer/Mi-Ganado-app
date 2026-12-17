import { put, del } from "../db/idb";
import { today, addDays, addMonths } from "../lib/dates";
import { $, esc, closestFrom, leerForm } from "../lib/dom";
import { uid } from "../lib/text";
import { S, recargarDatos, requestRender } from "../state";
import { sheet, closeSheet, confirmBox, fondo, alEnviar } from "../ui/sheet";
import { toast, avisarFallo, escuchar } from "../ui/toast";
import type { Recordatorio } from "../model/types";
import { LIMITES } from "../backup/validar";
import { RANGO_FECHA } from "../views/form";

/** HTML de la hoja de recordatorio. `editando` agrega Borrar, aparte y abajo. */
export function remSheetHTML(e: Pick<Recordatorio, "fecha" | "texto">, editando: boolean) {
  return (
    "<h3>" +
    (editando ? "Editar recordatorio" : "Nuevo recordatorio") +
    '</h3><form autocomplete="off">' +
    '<div class="fld"><label for="r-tx">¿Qué hay que hacer?</label><input id="r-tx" name="texto" maxlength="' +
    LIMITES.recordatorio.texto +
    '" value="' +
    esc(e.texto) +
    '" placeholder="Ej. Vacuna contra aftosa" required></div>' +
    '<div class="fld"><label for="r-f">Fecha</label><input id="r-f" type="date" name="fecha"' +
    RANGO_FECHA +
    ' value="' +
    esc(e.fecha) +
    '" required><div class="quick"><button type="button" data-q="d:7">1 semana</button><button type="button" data-q="d:15">15 días</button><button type="button" data-q="m:1">1 mes</button><button type="button" data-q="m:3">3 meses</button><button type="button" data-q="m:6">6 meses</button></div></div>' +
    '<div class="btns"><button type="button" class="btn" data-x="cancel">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>' +
    (editando
      ? '<div class="zona-borrar"><button type="button" class="btn danger block" data-x="del">Borrar este recordatorio</button></div>'
      : "") +
    "</form>"
  );
}
/** Hoja para crear (sin `r`) o editar un recordatorio. */
export function remSheet(animalId: string | null, r?: Recordatorio) {
  const e = r || { fecha: addDays(today(), 30), texto: "" };
  const s = sheet(remSheetHTML(e, !!r));
  const o = fondo(s),
    f = $<HTMLFormElement>("form", s);
  escuchar(s, "click", async (x) => {
    const q = closestFrom(x, "[data-q]");
    if (q) {
      const [k, n] = q.dataset.q!.split(":");
      $<HTMLInputElement>("#r-f", s).value =
        k === "d" ? addDays(today(), +n) : addMonths(today(), +n);
      return;
    }
    const b = closestFrom(x, "[data-x]");
    if (!b) return;
    if (b.dataset.x === "cancel") closeSheet(o);
    if (b.dataset.x === "del" && (await confirmBox("¿Borrar este recordatorio?", "Borrar", true))) {
      try {
        await del("reminders", r!.id);
      } catch (e) {
        avisarFallo(e, "No se pudo borrar. No se cambió nada.");
        return;
      }
      S.reminders = S.reminders.filter((z) => z.id !== r!.id);
      closeSheet(o);
      requestRender(true);
    }
  });
  alEnviar(f, async () => {
    const d = leerForm(f);
    try {
      await put("reminders", {
        id: r ? r.id : uid(),
        animalId: animalId!,
        fecha: d.fecha,
        texto: d.texto.trim(),
        hecho: r ? r.hecho : false,
        hechoFecha: r ? r.hechoFecha : null,
        creado: r ? r.creado : Date.now(),
      });
    } catch (e) {
      avisarFallo(e, "No se pudo guardar. No se cambió nada: vuelve a intentar.");
      return;
    }
    closeSheet(o);
    if (await recargarDatos()) toast("Guardado");
    requestRender(true);
  });
}
