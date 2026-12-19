// Lo que pasa en la pantalla de venta: pasos, «Aplicar a todos», el peso sugerido, guardar y borrar.
// Lo escrito va a ui.venta en cada tecla (sin volver a pintar: no se pierde el foco ni el teclado);
// solo se actualizan los totales.
import { $ } from "./lib/dom";
import { uid } from "./lib/text";
import { parse, ymd } from "./lib/dates";
import { leerMonto } from "./model/cuentas";
import {
  aplicarATodos,
  armarVenta,
  elegir,
  escribirPrecio,
  leerLinea,
  pesoParaCampo,
  ultimoPeso,
} from "./model/ventas";
import { byId, nombreA } from "./model/queries";
import { AnimalNoDisponible, borrarVenta, guardarVenta } from "./db/repo";
import { FECHA_MAX, FECHA_MIN } from "./backup/validar";
import { S, ui, recargarDatos, requestRender } from "./state";
import { go } from "./nav";
import { confirmBox } from "./ui/sheet";
import { anunciar, avisarFallo, avisoError, toast } from "./ui/toast";
import { enfocar, tituloPantalla } from "./ui/ventana";
import {
  confirmarBorrarVenta,
  cuentaElegidos,
  listaElegirHTML,
  totalLineaHTML,
  totalLoteHTML,
} from "./views/venta";

/** Muestra un error debajo del campo y lo liga para VoiceOver (aria-describedby). */
export function marcarError(input: HTMLElement | null, errorId: string, msg: string) {
  const p = document.getElementById(errorId);
  if (p) {
    p.textContent = msg;
    p.hidden = false;
  }
  if (input) {
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", errorId);
  }
}
/** Quita el error del campo (al escribir en él). */
function limpiarError(input: HTMLElement, errorId = input.id + "-error") {
  const p = document.getElementById(errorId);
  if (!p || p.hidden) return;
  p.hidden = true;
  p.textContent = "";
  input.removeAttribute("aria-invalid");
  input.removeAttribute("aria-describedby");
}
function actualizarTotales(id?: string) {
  const b = ui.venta;
  if (!b) return;
  if (id) {
    const t = document.getElementById("v-total-" + id);
    if (t) t.innerHTML = totalLineaHTML(b.lineas[id]);
  }
  const lote = $("#v-lote");
  if (lote) lote.innerHTML = totalLoteHTML(b);
}
/** Revisa los pesos y precios del paso 2; marca cada error y devuelve el primer campo con error, o null. */
export function revisarPaso2() {
  const b = ui.venta!;
  let primero: HTMLElement | null = null;
  for (const id of b.ids) {
    const r = leerLinea(b.lineas[id]);
    const peso = document.getElementById("v-peso-" + id),
      precio = document.getElementById("v-precio-" + id);
    if (r.peso.error) {
      marcarError(peso, "v-peso-" + id + "-error", r.peso.error);
      primero ??= peso;
    }
    if (r.precio.error) {
      marcarError(
        precio,
        "v-precio-" + id + "-error",
        r.precio.error === "Escribe el monto." ? "Escribe el precio por kilo." : r.precio.error,
      );
      primero ??= precio;
    }
  }
  return primero;
}
const fechaValida = (f: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(f) && ymd(parse(f)) === f && f >= FECHA_MIN && f <= FECHA_MAX;

/** Cambia de paso y lleva el foco al título (VoiceOver lee en qué paso está). */
function irAPaso(paso: 1 | 2 | 3) {
  ui.venta!.paso = paso;
  requestRender();
  enfocar(tituloPantalla());
}

let guardando = false;
/** Atiende un botón de la venta. Devuelve false si `act` no es de la venta. */
export async function accionVenta(act: string | undefined, t: HTMLElement) {
  const b = ui.venta;
  switch (act) {
    case "venta-paso": {
      if (!b) return true;
      const v = Number(t.dataset.v) as 1 | 2 | 3;
      if (v > b.paso && b.paso === 1 && !b.ids.length) {
        marcarError(null, "v-error", "Elige al menos un animal.");
        enfocar($(".v-elegir") ?? $("#v-q"));
        return true;
      }
      if (v > b.paso && b.paso === 2) {
        const mal = revisarPaso2();
        if (mal) {
          mal.focus();
          return true;
        }
      }
      irAPaso(v);
      return true;
    }
    case "venta-aplicar": {
      if (!b) return true;
      const g = $<HTMLInputElement>("#v-general");
      const l = leerMonto(b.general);
      if (l.error) {
        marcarError(
          g,
          "v-general-error",
          l.error === "Escribe el monto." ? "Escribe el precio por kilo." : l.error,
        );
        g.focus();
        return true;
      }
      aplicarATodos(b);
      let n = 0;
      for (const id of b.ids) {
        const x = b.lineas[id];
        if (x.tocado) continue;
        n++;
        const i = document.getElementById("v-precio-" + id) as HTMLInputElement | null;
        if (i) {
          i.value = x.precio;
          limpiarError(i);
        }
        actualizarTotales(id);
      }
      anunciar(
        n === b.ids.length
          ? "Precio aplicado a todos"
          : n
            ? "Precio aplicado a " + n + " de " + b.ids.length + " (los que cambiaste a mano no)"
            : "Todos los precios los escribiste a mano: no se cambió ninguno",
      );
      return true;
    }
    case "venta-usar-peso": {
      const id = t.dataset.id!,
        s = ultimoPeso(id, S.events),
        l = b?.lineas[id];
      if (!s || !l) return true;
      l.peso = pesoParaCampo(s.decimas);
      const i = document.getElementById("v-peso-" + id) as HTMLInputElement | null;
      if (i) {
        i.value = l.peso;
        limpiarError(i);
      }
      actualizarTotales(id);
      enfocar(document.getElementById("v-precio-" + id));
      return true;
    }
    case "venta-guardar": {
      if (!b || guardando) return true;
      if (!fechaValida(b.fecha)) {
        const f = $<HTMLInputElement>("#v-fecha");
        marcarError(f, "v-fecha-error", "Elige la fecha de la venta.");
        f.focus();
        return true;
      }
      guardando = true;
      try {
        const v = armarVenta(b, S.animals, uid(), Date.now());
        try {
          await guardarVenta(v);
        } catch (x) {
          if (x instanceof AnimalNoDisponible) {
            const a = byId(x.animalId);
            avisoError(
              (a ? "El animal " + nombreA(a) : "Un animal de la venta") +
                " ya no está en la finca o ya está en otra venta. Vuelve al paso 1 y quítalo. No se cambió nada.",
            );
          } else avisarFallo(x, "No se pudo guardar la venta. No se cambió nada.");
          return true;
        }
        ui.venta = null;
        if (await recargarDatos()) toast("Venta guardada");
        go("ver-venta-" + v.id);
      } catch (x) {
        avisarFallo(x, "No se pudo guardar la venta. No se cambió nada.");
      } finally {
        guardando = false;
      }
      return true;
    }
    case "venta-borrar": {
      const v = S.ventas.find((x) => x.id === t.dataset.id);
      if (!v || !(await confirmBox(confirmarBorrarVenta(v), "Borrar venta", true))) return true;
      try {
        await borrarVenta(v.id);
      } catch (x) {
        avisarFallo(x, "No se pudo borrar la venta. No se cambió nada.");
        return true;
      }
      if (await recargarDatos()) toast("Venta borrada: los animales volvieron a la finca");
      go(ui.verVentaVolver);
      return true;
    }
  }
  return false;
}

/** Lo que se escribe en la venta va a ui.venta en cada tecla; Enter pasa al siguiente campo. */
export function initVentaEntradas() {
  document.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement,
      b = ui.venta;
    if (!b || !el.closest(".venta")) return;
    const id = el.dataset.id;
    if (el.id === "v-q") {
      b.q = el.value;
      $("#v-lista").innerHTML = listaElegirHTML(b);
    } else if (el.id === "v-general") {
      b.general = el.value;
      limpiarError(el);
    } else if (el.classList.contains("v-peso") && id) {
      (b.lineas[id] ??= { peso: "", precio: "", tocado: false }).peso = el.value;
      limpiarError(el);
      actualizarTotales(id);
    } else if (el.classList.contains("v-precio") && id) {
      escribirPrecio((b.lineas[id] ??= { peso: "", precio: "", tocado: false }), el.value);
      limpiarError(el);
      actualizarTotales(id);
    } else if (el.id === "v-comprador") b.comprador = el.value;
    else if (el.id === "v-notas") b.notas = el.value;
    else if (el.id === "v-fecha") {
      b.fecha = el.value;
      limpiarError(el);
    }
  });
  document.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement,
      b = ui.venta;
    if (!b || !el.closest(".venta")) return;
    if (el.classList.contains("v-elegir") && el.dataset.id) {
      elegir(b, el.dataset.id, el.checked);
      $("#v-cuenta").textContent = cuentaElegidos(b.ids.length);
      if (b.ids.length) limpiarError($("#v-lista"), "v-error");
    } else if (el.id === "v-fecha") {
      b.fecha = el.value;
      limpiarError(el);
    }
  });
  // «Siguiente» del teclado: al próximo campo de pesos y precios; en el último, se esconde el teclado.
  document.addEventListener("keydown", (e) => {
    const el = e.target as HTMLElement;
    if (e.key !== "Enter" || !ui.venta || !el.closest(".venta")) return;
    if (el.id === "v-q") {
      e.preventDefault();
      el.blur();
      return;
    }
    if (!el.classList.contains("v-sig")) return;
    e.preventDefault();
    const campos = [...document.querySelectorAll<HTMLElement>(".venta .v-sig")];
    const sig = campos[campos.indexOf(el) + 1];
    if (sig) sig.focus();
    else el.blur();
  });
}
