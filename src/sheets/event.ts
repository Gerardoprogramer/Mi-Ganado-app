import { today, addDays } from "../lib/dates";
import { $, esc, closestFrom, leerForm } from "../lib/dom";
import { cortar, norm, uid } from "../lib/text";
import { TIPOS, MAX_PESO, MAX_REPETIR_DIAS } from "../model/constants";
import { LIMITES } from "../backup/validar";
import { RANGO_FECHA } from "../views/form";
import { borrarRegistro, entradaDe, guardarRegistro } from "../db/repo";
import { eventoEntrada } from "../model/alquiler";
import { textoEntrada } from "../views/common";
import { S, recargarDatos, requestRender } from "../state";
import { byId, nombrePotrero } from "../model/queries";
import { ordenarPotreros, resolverPotrero } from "../model/potreros";
import { sheet, closeSheet, confirmBox, fondo, alEnviar } from "../ui/sheet";
import { toast, avisarFallo, escuchar } from "../ui/toast";
import type { Evento } from "../model/types";

/** Lo que muestra la hoja: `potrero` es el nombre del potrero (el registro guarda su id). */
type DatosRegistro = Pick<Evento, "tipo" | "fecha" | "detalle" | "peso"> & { potrero: string };
/**
 * Detalles ya usados en registros de este tipo (de cualquier animal), del más reciente al más viejo,
 * sin repetir y solo los cortos: tocar uno llena el detalle (vacunar a varios con el mismo producto).
 */
export function detallesUsados(tipo: string, eventos: Evento[], max = 4) {
  const vistos = new Set<string>(),
    out: string[] = [];
  for (const e of [...eventos]
    .filter((e) => e.tipo === tipo)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado - a.creado)) {
    const d = e.detalle.trim(),
      k = norm(d);
    if (!d || d.length > 60 || d.includes("\n") || vistos.has(k)) continue;
    vistos.add(k);
    out.push(d);
    if (out.length === max) break;
  }
  return out;
}
const sugerenciasHTML = (ds: string[]) =>
  '<span class="quick-tit">Usados antes:</span>' +
  ds
    .map(
      (d) => '<button type="button" data-x="sug" data-v="' + esc(d) + '">' + esc(d) + "</button>",
    )
    .join("");
/** Atajos de «repetir en»: llenan los días. */
export const REPETIR: [string, number][] = [
  ["1 mes", 30],
  ["3 meses", 90],
  ["6 meses", 180],
  ["1 año", 365],
];
/** HTML de la hoja de registro. `editando` agrega Borrar, aparte y abajo, y quita "repetir". */
export function eventSheetHTML(e: DatosRegistro, pots: string[], editando: boolean) {
  return (
    "<h3>" +
    (editando ? "Editar registro" : "Nuevo registro") +
    '</h3><form autocomplete="off">' +
    '<div class="fld"><label for="e-tipo">Tipo</label><select id="e-tipo" name="tipo">' +
    TIPOS.map(
      (t) => "<option " + (e.tipo === t ? "selected" : "") + ">" + esc(t) + "</option>",
    ).join("") +
    "</select></div>" +
    '<div class="fld"><label for="e-fecha">Fecha</label><input id="e-fecha" type="date" name="fecha"' +
    RANGO_FECHA +
    ' value="' +
    esc(e.fecha) +
    '" required></div>' +
    '<div class="fld" id="e-pesow" hidden><label for="e-peso">Peso (kg)</label><input id="e-peso" name="peso" type="number" inputmode="decimal" step="0.1" min="0" max="' +
    MAX_PESO +
    '" value="' +
    esc(e.peso) +
    '"></div>' +
    '<div class="fld" id="e-potw" hidden><label for="e-pot">Nuevo potrero</label><input id="e-pot" name="potrero" maxlength="' +
    LIMITES.evento.potrero +
    '" list="e-pots" value="' +
    esc(e.potrero) +
    '"><datalist id="e-pots">' +
    pots.map((p) => '<option value="' + esc(p) + '">').join("") +
    "</datalist>" +
    (editando ? "" : '<p class="aviso-fijo" id="e-entrada" aria-live="polite" hidden></p>') +
    "</div>" +
    '<div class="fld"><label for="e-det">Detalle</label><textarea id="e-det" name="detalle" maxlength="' +
    LIMITES.evento.detalle +
    '" placeholder="Producto, dosis, observaciones…">' +
    esc(e.detalle) +
    "</textarea>" +
    (editando
      ? ""
      : '<div class="quick" id="e-sug" role="group" aria-label="Usados antes"></div>') +
    "</div>" +
    (editando
      ? ""
      : '<div class="fld"><label for="e-rep">Recordarme repetir en (días)</label><input id="e-rep" name="rep" type="number" inputmode="numeric" min="1" max="' +
        MAX_REPETIR_DIAS +
        '" placeholder="Opcional. Ej. 30"><div class="quick" role="group" aria-label="Repetir en">' +
        REPETIR.map(
          ([t, n]) => '<button type="button" data-x="rep" data-v="' + n + '">' + t + "</button>",
        ).join("") +
        "</div><small>Crea un recordatorio automático en Pendientes.</small></div>") +
    '<div class="btns"><button type="button" class="btn" data-x="cancel">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>' +
    (editando
      ? '<div class="zona-borrar"><button type="button" class="btn danger block" data-x="del">Borrar este registro</button></div>'
      : "") +
    "</form>"
  );
}
/** Hoja para crear (sin `ev`) o editar un registro del historial. */
export function eventSheet(animalId: string | null, ev?: Evento) {
  const e = ev
    ? { ...ev, potrero: nombrePotrero(ev.potreroId) }
    : { tipo: "Vacuna", fecha: today(), detalle: "", peso: "", potrero: "" };
  const pots = ordenarPotreros(S.potreros).map((p) => p.nombre);
  const s = sheet(eventSheetHTML(e, pots, !!ev));
  const o = fondo(s),
    f = $<HTMLFormElement>("form", s),
    sel = $<HTMLSelectElement>("#e-tipo", s);
  const sug = s.querySelector<HTMLElement>("#e-sug");
  /** La entrada que se anota si este cambio nuevo saca al animal de un alquilado sin entrada. */
  const entrada = (tipo: string, texto: string, fecha: string) =>
    ev || !animalId || tipo !== "Cambio de potrero" || !fecha
      ? null
      : entradaDe(byId(animalId), resolverPotrero(texto, S.potreros).id, fecha);
  const aviso = s.querySelector<HTMLElement>("#e-entrada");
  const avisoEntrada = () => {
    if (!aviso) return;
    const x = entrada(
      sel.value,
      $<HTMLInputElement>("#e-pot", s).value,
      $<HTMLInputElement>("#e-fecha", s).value,
    );
    aviso.hidden = !x;
    aviso.textContent = x ? textoEntrada(x.potrero.nombre, x.fecha) : "";
  };
  const upd = () => {
    $("#e-pesow", s).hidden = sel.value !== "Peso";
    $("#e-potw", s).hidden = sel.value !== "Cambio de potrero";
    if (sug) {
      const ds = detallesUsados(sel.value, S.events);
      sug.innerHTML = sugerenciasHTML(ds);
      sug.hidden = !ds.length;
    }
    avisoEntrada();
  };
  upd();
  sel.addEventListener("change", upd);
  $("#e-pot", s).addEventListener("input", avisoEntrada);
  $("#e-fecha", s).addEventListener("change", avisoEntrada);
  escuchar(s, "click", async (x) => {
    const b = closestFrom(x, "[data-x]");
    if (!b) return;
    if (b.dataset.x === "cancel") closeSheet(o);
    if (b.dataset.x === "sug") $<HTMLTextAreaElement>("#e-det", s).value = b.dataset.v!;
    if (b.dataset.x === "rep") $<HTMLInputElement>("#e-rep", s).value = b.dataset.v!;
    if (b.dataset.x === "del" && (await confirmBox("¿Borrar este registro?", "Borrar", true))) {
      try {
        await borrarRegistro(ev!);
      } catch (e) {
        avisarFallo(e, "No se pudo borrar. No se cambió nada.");
        return;
      }
      closeSheet(o);
      await recargarDatos();
      requestRender(true);
    }
  });
  alEnviar(f, async () => {
    const d = leerForm(f);
    // El potrero escrito: uno que ya existe o uno nuevo, que se guarda junto con el registro.
    const pot =
      d.tipo === "Cambio de potrero"
        ? resolverPotrero(d.potrero, S.potreros)
        : { id: "", nuevo: null };
    const rec: Evento = {
      id: ev ? ev.id : uid(),
      animalId: animalId!,
      tipo: d.tipo,
      fecha: d.fecha,
      detalle: d.detalle.trim(),
      peso: d.tipo === "Peso" ? d.peso : "",
      potreroId: pot.id,
      creado: ev ? ev.creado : Date.now(),
    };
    const n = parseInt(d.rep, 10);
    const rem =
      !ev && n > 0
        ? {
            id: uid(),
            animalId: animalId!,
            fecha: addDays(d.fecha, n),
            texto: rec.tipo + (rec.detalle ? ": " + cortar(rec.detalle, 40) : "") + " (repetir)",
            hecho: false,
            creado: Date.now(),
          }
        : null;
    // Si sale de un alquilado sin fecha de entrada, la entrada que se mostró arriba va con él.
    const x = entrada(d.tipo, d.potrero, d.fecha);
    const ent = x
      ? eventoEntrada(animalId!, { potreroId: x.potrero.id, fecha: x.fecha }, uid(), rec.creado)
      : null;
    // Registro, recordatorio y potrero del animal (sigue al cambio de potrero más reciente) en una sola transacción.
    try {
      await guardarRegistro(rec, rem, ev?.tipo, pot.nuevo, ent);
    } catch (e) {
      avisarFallo(e, "No se pudo guardar. No se cambió nada: vuelve a intentar.");
      return;
    }
    closeSheet(o);
    if (await recargarDatos()) toast("Guardado");
    requestRender(true);
  });
}
