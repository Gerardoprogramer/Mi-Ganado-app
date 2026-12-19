// Pantalla de un potrero (#potrero-<id>) y pagos de alquiler: guardar el potrero (propio o alquilado),
// unir, archivar, borrar, y abrir las hojas de pagar y de un pago.
import { $, leerForm } from "./lib/dom";
import { fmt, today } from "./lib/dates";
import { plural } from "./lib/text";
import { formatoMonto, leerMonto } from "./model/cuentas";
import {
  ALQUILER_MIN,
  alquileresPorPagar,
  contexto,
  esAlquilado,
  TARIFA_MAX,
  vencidosSinPagar,
} from "./model/alquiler";
import type { Potrero } from "./model/types";
import {
  borrarPotrero,
  guardarPotrero,
  PotreroConAnimales,
  PotreroConPagos,
  PotreroEnUso,
  PotreroRepetido,
  unirPotreros,
} from "./db/repo";
import { S, ui, recargarDatos, requestRender } from "./state";
import { go } from "./nav";
import { confirmBox } from "./ui/sheet";
import { toast, avisarFallo, avisoError, escuchar } from "./ui/toast";
import { NOMBRE_REPETIDO } from "./sheets/potrero";
import { pagarSheet, pagoSheet } from "./sheets/pago";
import { CON_PAGOS_BORRAR, CON_PAGOS_PROPIO, CON_PAGOS_UNIR } from "./views/potrero";

/** Error debajo de un campo de la pantalla del potrero (o lo quita con ""). */
function marcar(id: string, msg: string, campo = id) {
  const p = document.getElementById(id + "-error"),
    i = document.getElementById(campo);
  if (!p || !i) return;
  p.textContent = msg;
  p.hidden = !msg;
  // Un grupo de opciones (fieldset) no lleva aria-invalid: solo la descripción del error.
  if (msg) {
    if (i.tagName !== "FIELDSET") i.setAttribute("aria-invalid", "true");
    i.setAttribute("aria-describedby", id + "-error");
  } else {
    i.removeAttribute("aria-invalid");
    i.removeAttribute("aria-describedby");
  }
}
/** Pone el foco en el campo; en un grupo de opciones, en la marcada (un fieldset no recibe el foco). */
function enfocar(id: string) {
  const el = document.getElementById(id);
  const destino =
    el?.tagName === "FIELDSET"
      ? (el.querySelector<HTMLInputElement>("input:checked") ?? el.querySelector("input"))
      : el;
  destino?.focus();
}
const fechaBuena = (f: string) => /^\d{4}-\d{2}-\d{2}$/.test(f) && f >= ALQUILER_MIN;
/** Potrero cuyo formulario ya ofreció «Pagos al día hasta»: el segundo Guardar guarda. */
let ofrecido: string | null = null;

/** Lee el formulario del potrero. Marca el primer error y devuelve null si algo falta. */
export function leerPotrero(f: HTMLFormElement, p: Potrero): Potrero | null {
  const d = leerForm(f);
  for (const id of ["p-nom", "p-tipo", "p-tarifa", "p-desde", "p-hasta", "p-aldia"]) marcar(id, "");
  const error = (id: string, msg: string, foco = id) => {
    marcar(id, msg, foco);
    enfocar(foco);
    return null;
  };
  const nombre = d.nombre.trim();
  if (!nombre) return error("p-nom", "Escribe el nombre del potrero.");
  const base = { id: p.id, creado: p.creado, nombre, archivado: p.archivado };
  if (d.tipo !== "alquilado") {
    if (S.pagosAlquiler.some((x) => x.potreroId === p.id))
      return error("p-tipo", CON_PAGOS_PROPIO, "p-tipo");
    return { ...base, tipo: "propio" };
  }
  const t = leerMonto(d.tarifa ?? "");
  if (t.error !== undefined)
    return error(
      "p-tarifa",
      t.error.replace("Escribe el monto", "Escribe la tarifa").replace(/^El monto/, "La tarifa"),
    );
  if (t.monto > TARIFA_MAX)
    return error("p-tarifa", "La tarifa es demasiado grande (el máximo es ₡100 000 000).");
  const desde = d.desde ?? "";
  if (!desde) return error("p-desde", "Elige desde cuándo lo alquilas.");
  if (!fechaBuena(desde)) return error("p-desde", "Elige una fecha del año 2000 en adelante.");
  const hasta = d.hasta ?? "";
  if (hasta && !fechaBuena(hasta))
    return error("p-hasta", "Elige una fecha del año 2000 en adelante.");
  if (hasta && hasta < desde)
    return error("p-hasta", "«Hasta» no puede ser antes de «Alquilado desde».");
  const alDia = d.alDiaHasta ?? "";
  if (alDia && !fechaBuena(alDia))
    return error("p-aldia", "Elige una fecha del año 2000 en adelante.");
  const dia = Number(d.diaPago);
  return {
    ...base,
    tipo: "alquilado",
    tarifa: t.monto,
    diaPago: Number.isInteger(dia) && dia >= 1 && dia <= 31 ? dia : 1,
    modo: d.modo === "prorrateo" ? "prorrateo" : "presentes",
    desde,
    hasta,
    alDiaHasta: alDia,
  };
}

async function guardar(f: HTMLFormElement) {
  const p = S.potreros.find((x) => x.id === f.dataset.id);
  if (!p) return;
  const nuevo = leerPotrero(f, p);
  if (!nuevo) return;
  // Un «desde» viejo daría muchos pagos vencidos: se ofrece «Pagos al día hasta» ya puesto.
  if (esAlquilado(nuevo) && !nuevo.alDiaHasta && ofrecido !== p.id) {
    const v = vencidosSinPagar(nuevo, S.pagosAlquiler, today());
    if (v.length > 1) {
      ofrecido = p.id;
      const i = $<HTMLInputElement>("#p-aldia");
      i.value = v[v.length - 1];
      marcar(
        "p-aldia",
        "Desde el " +
          fmt(nuevo.desde) +
          " ya vencieron " +
          v.length +
          " pagos. Si ya los pagaste fuera de la app, deja esta fecha; si no, bórrala. Toca «Guardar» otra vez.",
      );
      i.focus();
      return;
    }
  }
  try {
    await guardarPotrero(nuevo);
  } catch (e) {
    if (e instanceof PotreroRepetido) {
      marcar("p-nom", NOMBRE_REPETIDO);
      $("#p-nom").focus();
    } else if (e instanceof PotreroConPagos) {
      marcar("p-tipo", CON_PAGOS_PROPIO);
      enfocar("p-tipo");
    } else avisarFallo(e, "No se pudo guardar. No se cambió nada: vuelve a intentar.");
    return;
  }
  ofrecido = null;
  if (await recargarDatos()) toast("Guardado");
  go("potreros");
}

/** Pagos pendientes (vencidos y próximo) de un potrero, para avisar al archivarlo. */
function pendientesDe(id: string) {
  const c = contexto(S.animals, S.events, S.movimientos);
  const x = alquileresPorPagar(S.potreros, S.pagosAlquiler, c, today()).find(
    (y) => y.vencidos[0]?.potrero.id === id,
  );
  return x ? x.vencidos : [];
}

const ACCIONES = new Set([
  "alq-pagar",
  "alq-mas",
  "pago-edit",
  "pot-unir",
  "pot-borrar",
  "pot-archivar",
  "pot-desarchivar",
]);
/** ¿Es un botón de la pantalla del potrero o de los pagos? */
export const esAccionPotrero = (act: string | undefined) => !!act && ACCIONES.has(act);
/** Botones de la pantalla del potrero y de los pagos. true si atendió `act`. */
export async function accionPotrero(act: string | undefined, t: HTMLElement) {
  const h = location.hash.slice(1);
  const p = h.startsWith("potrero-") ? S.potreros.find((x) => x.id === h.slice(8)) : undefined;
  switch (act) {
    case "alq-pagar":
      pagarSheet(t.dataset.id!);
      return true;
    case "alq-mas":
      ui.alqTodos.add(t.dataset.id!);
      requestRender(true);
      return true;
    case "pago-edit":
      pagoSheet(t.dataset.id!);
      return true;
    case "pot-unir": {
      if (!p) return true;
      const destino = S.potreros.find((d) => d.id === $<HTMLSelectElement>("#p-unir").value);
      if (!destino) return true;
      if (
        !(await confirmBox(
          "¿Unir «" +
            p.nombre +
            "» con «" +
            destino.nombre +
            "»? Sus animales y registros pasan a «" +
            destino.nombre +
            "» y «" +
            p.nombre +
            "» desaparece.",
          "Unir",
        ))
      )
        return true;
      try {
        await unirPotreros(p.id, destino.id);
      } catch (e) {
        if (e instanceof PotreroConPagos) avisoError(CON_PAGOS_UNIR + " No se cambió nada.");
        else avisarFallo(e, "No se pudieron unir. No se cambió nada.");
        return true;
      }
      if (await recargarDatos()) toast("Potreros unidos");
      go("potreros");
      return true;
    }
    case "pot-borrar": {
      if (!p || !(await confirmBox("¿Borrar este potrero?", "Borrar", true))) return true;
      try {
        await borrarPotrero(p.id);
      } catch (e) {
        avisarFallo(
          e,
          e instanceof PotreroConPagos
            ? CON_PAGOS_BORRAR + " No se cambió nada."
            : e instanceof PotreroEnUso
              ? "No se puede borrar: algún animal o registro lo usa. Puedes unirlo con otro."
              : "No se pudo borrar. No se cambió nada.",
        );
        return true;
      }
      if (await recargarDatos()) toast("Potrero borrado");
      go("potreros");
      return true;
    }
    case "pot-archivar":
    case "pot-desarchivar": {
      if (!p) return true;
      const archivar = act === "pot-archivar";
      const pend = archivar ? pendientesDe(p.id) : [];
      if (
        pend.length &&
        !(await confirmBox(
          "Tiene " +
            plural(pend.length, "pago vencido", "pagos vencidos") +
            " (" +
            formatoMonto(pend.reduce((n, x) => n + x.cobro.monto, 0)) +
            "): al archivarlo dejan de salir en Pendientes. ¿Archivar de todos modos?",
          "Archivar",
        ))
      )
        return true;
      try {
        await guardarPotrero({ ...p, archivado: archivar });
      } catch (e) {
        avisarFallo(
          e,
          e instanceof PotreroConAnimales
            ? "No se puede archivar: tiene animales en finca. Pásalos antes a otro potrero."
            : "No se pudo guardar. No se cambió nada.",
        );
        return true;
      }
      if (await recargarDatos()) toast(archivar ? "Potrero archivado" : "Potrero en uso otra vez");
      requestRender(true);
      return true;
    }
  }
  return false;
}

/** Formulario del potrero: mostrar u ocultar el alquiler, quitar errores al escribir y guardar. */
export function initPotreroEntradas() {
  document.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.name === "tipo" && el.closest("#fp")) {
      $("#alq").hidden = el.value !== "alquilado";
      marcar("p-tipo", "");
    }
  });
  document.addEventListener("input", (e) => {
    const el = e.target as HTMLElement;
    if (!el.closest("#fp")) return;
    const id = el.id === "p-nom" || el.id.startsWith("p-") ? el.id : "";
    if (id && document.getElementById(id + "-error")?.hidden === false && id !== "p-aldia")
      marcar(id, "");
  });
  escuchar(document, "submit", async (e) => {
    const f = e.target as HTMLFormElement;
    if (f.id !== "fp") return;
    e.preventDefault();
    await guardar(f);
  });
}
