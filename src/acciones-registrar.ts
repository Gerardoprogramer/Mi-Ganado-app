// Lo que pasa en «Registrar a varios»: elegir, filtrar, pasos, «Usados antes», guardar y deshacer.
// Lo escrito va a ui.registrar en cada tecla (sin volver a pintar: no se pierde el foco ni el teclado).
// Los pesos también: con cientos de campos, teclear no vuelve a dibujar nada.
import { $ } from "./lib/dom";
import { plural, uid } from "./lib/text";
import {
  armarLote,
  CAMBIO,
  elegir,
  elegidosEnFinca,
  esTipoLote,
  errorSinPesos,
  marcarTodos,
  PESO,
  planDeshacer,
  POTRERO_ESCRITO,
  quitarTodos,
  revisarDatos,
  revisarPesos,
  sinErrores,
  sinRecordatorio,
  visibles,
  type ErroresLote,
  type ModoRecordatorio,
} from "./model/lote";
import { byId, nombreA, nombrePotrero } from "./model/queries";
import { pesoParaCampo, ultimoPeso } from "./model/ventas";
import { AlgoCambio, AnimalNoDisponible, deshacerLote, guardarLote } from "./db/repo";
import { S, ui, recargarDatos, requestRender } from "./state";
import { go } from "./nav";
import { confirmBox } from "./ui/sheet";
import { anunciar, avisarFallo, avisoError, toast } from "./ui/toast";
import { enfocar, tituloPantalla } from "./ui/ventana";
import { marcarError } from "./acciones-venta";
import {
  confirmarDeshacer,
  cuentaLote,
  listaLoteHTML,
  marcarVisiblesTexto,
  pesosHTML,
  sugerenciasLoteHTML,
} from "./views/registrar";

/** A dónde vuelve la pantalla al guardar (la lista o el potrero de donde se vino). */
let volverA = "";
export const volverRegistrar = (h: string) => {
  volverA = h;
};

function limpiarError(input: HTMLElement, errorId = input.id + "-error") {
  const p = document.getElementById(errorId);
  if (!p || p.hidden) return;
  p.hidden = true;
  p.textContent = "";
  input.removeAttribute("aria-invalid");
  input.removeAttribute("aria-describedby");
}
/** Quita «Escribe al menos un peso.» (está ligado al primer campo de peso) al escribir cualquiera. */
function limpiarSinPesos() {
  const p = document.getElementById("r-pesos-error"),
    primero = document.querySelector<HTMLElement>(".r-peso");
  if (!p || p.hidden || !primero) return;
  if (primero.getAttribute("aria-describedby") === "r-pesos-error") limpiarError(primero, p.id);
  else {
    p.hidden = true;
    p.textContent = "";
  }
}
/** Vuelve a pintar la lista, el contador y el botón de marcar (al buscar, filtrar o marcar). */
function refrescarLista() {
  const b = ui.registrar;
  if (!b) return;
  const l = $("#r-lista"),
    c = $("#r-cuenta"),
    m = $<HTMLButtonElement>("#r-marcar");
  if (l) l.innerHTML = listaLoteHTML(b);
  if (c) c.textContent = cuentaLote(b);
  if (m) {
    m.textContent = marcarVisiblesTexto(b);
    m.disabled = !visibles(S.animals, b.q, b.filtro).length;
  }
}
/** Marca los errores del paso 2; devuelve el primer campo con error, o null. */
function marcarErrores(e: ErroresLote) {
  const campos: [keyof ErroresLote, string][] = [
    ["fecha", "r-fecha"],
    ["detalle", "r-det"],
    ["dias", "r-dias"],
    ["fechaRec", "r-fecharec"],
    ["destino", "r-destino"],
    ["potreroTexto", "r-potnuevo"],
  ];
  let primero: HTMLElement | null = null;
  for (const [k, id] of campos) {
    const msg = e[k];
    if (!msg) continue;
    const el = document.getElementById(id);
    marcarError(el, id + "-error", msg);
    primero ??= el;
  }
  return primero;
}
/** ¿El paso 2 tiene algo que no deja seguir (un campo o, con Peso, los pesos)? */
function paso2ConErrores(b: NonNullable<typeof ui.registrar>) {
  if (!sinErrores(revisarDatos(b))) return true;
  if (b.tipo !== PESO) return false;
  const p = revisarPesos(b, S.animals);
  return p.errores.length > 0 || !!errorSinPesos(p);
}
/**
 * Marca los errores del paso 2 (debajo de cada campo, ligados con aria-describedby) y devuelve el
 * primer campo con error, o null. Con Peso, cada peso mal escrito en su campo y, si no hay ninguno
 * escrito, «Escribe al menos un peso.» (ligado al primer campo).
 */
function marcarPaso2(b: NonNullable<typeof ui.registrar>) {
  let primero = marcarErrores(revisarDatos(b));
  if (b.tipo !== PESO) return primero;
  const p = revisarPesos(b, S.animals);
  for (const [id, msg] of p.errores) {
    const i = document.getElementById("r-peso-" + id);
    marcarError(i, "r-peso-" + id + "-error", msg);
    primero ??= i;
  }
  const sin = errorSinPesos(p);
  if (sin) {
    const i = document.querySelector<HTMLElement>(".r-peso");
    marcarError(i, "r-pesos-error", sin);
    primero ??= i;
  }
  return primero;
}
/**
 * Lleva el campo al centro de lo que se ve (con el teclado abierto, lo que se ve es visualViewport,
 * más chico que la página): «siguiente» no deja el campo nuevo detrás del teclado.
 */
export function centrarEnVisible(el: HTMLElement) {
  const vv = window.visualViewport;
  const alto = vv?.height ?? window.innerHeight,
    arriba = vv?.offsetTop ?? 0;
  const r = el.getBoundingClientRect();
  const delta = r.top + r.height / 2 - (arriba + alto / 2);
  if (Math.abs(delta) > 1) window.scrollBy(0, delta);
}
/** Cambia de paso y lleva el foco al título (VoiceOver lee en qué paso está). */
function irAPaso(paso: 1 | 2 | 3) {
  ui.registrar!.paso = paso;
  ui.registrar!.tocado = true;
  requestRender();
  enfocar(tituloPantalla());
}

let guardando = false;
/** Atiende un botón de «Registrar a varios». Devuelve false si `act` no es de aquí. */
export async function accionRegistrar(act: string | undefined, t: HTMLElement) {
  const b = ui.registrar;
  switch (act) {
    case "reg-paso": {
      if (!b) return true;
      const v = Number(t.dataset.v) as 1 | 2 | 3;
      if (v > b.paso && b.paso === 1 && !elegidosEnFinca(b, S.animals).length) {
        marcarError(null, "r-error", "Elige al menos un animal.");
        enfocar($(".r-elegir") ?? $("#r-q"));
        return true;
      }
      if (v > b.paso && b.paso === 2) {
        const mal = marcarPaso2(b);
        if (mal) {
          mal.focus();
          return true;
        }
      }
      irAPaso(v);
      return true;
    }
    case "reg-marcar": {
      if (!b) return true;
      const n = marcarTodos(
        b,
        visibles(S.animals, b.q, b.filtro).map((a) => a.id),
      );
      refrescarLista();
      limpiarError($("#r-lista"), "r-error");
      anunciar(
        (n ? plural(n, "animal marcado", "animales marcados") : "Ya estaban todos marcados") +
          ". " +
          cuentaLote(b),
      );
      return true;
    }
    case "reg-quitar": {
      if (!b) return true;
      quitarTodos(b);
      refrescarLista();
      anunciar("Se quitaron todos. Ningún animal elegido");
      return true;
    }
    case "reg-quitar-uno": {
      if (!b) return true;
      const a = byId(t.dataset.id!);
      elegir(b, t.dataset.id!, false);
      requestRender(true);
      anunciar((a ? nombreA(a) + " quitado. " : "") + cuentaLote(b));
      enfocar($('[data-act="reg-guardar"]') ?? tituloPantalla());
      return true;
    }
    case "reg-sug": {
      const d = $<HTMLTextAreaElement>("#r-det");
      if (!b || !d) return true;
      d.value = b.detalle = t.dataset.v!;
      b.tocado = true;
      limpiarError(d);
      return true;
    }
    case "reg-usar-peso": {
      // Solo con el toque: la sugerencia nunca se pone sola.
      const id = t.dataset.id!,
        s = ultimoPeso(id, S.events),
        i = document.getElementById("r-peso-" + id) as HTMLInputElement | null;
      if (!b || !s || !i) return true;
      i.value = b.pesos[id] = pesoParaCampo(s.decimas);
      b.tocado = true;
      limpiarError(i);
      limpiarSinPesos();
      anunciar("Peso puesto: " + i.value + " kilos");
      return true;
    }
    case "reg-rep": {
      const d = $<HTMLInputElement>("#r-dias");
      if (!b || !d) return true;
      d.value = b.dias = t.dataset.v!;
      b.tocado = true;
      limpiarError(d);
      return true;
    }
    case "reg-guardar": {
      if (!b || guardando) return true;
      if (paso2ConErrores(b)) {
        irAPaso(2);
        marcarPaso2(b)?.focus();
        return true;
      }
      guardando = true;
      try {
        const l = armarLote(b, S.animals, Date.now(), uid, {
          events: S.events,
          potreros: S.potreros,
          pagos: S.pagosAlquiler,
          movimientos: S.movimientos,
        });
        try {
          await guardarLote(l);
        } catch (x) {
          if (x instanceof AnimalNoDisponible) {
            const a = byId(x.animalId);
            avisoError(
              (a ? "El animal " + nombreA(a) : "Un animal elegido") +
                " ya no está en la finca. Quítalo y vuelve a guardar. No se guardó nada.",
            );
          } else if (x instanceof AlgoCambio) {
            // Revisar se vuelve a dibujar con los datos de ahora.
            await recargarDatos();
            requestRender(true);
            avisoError("Algo cambió: vuelve a Revisar. No se guardó nada.");
          } else avisarFallo(x, "No se pudieron guardar los registros. No se guardó nada.");
          return true;
        }
        ui.registrar = null;
        const n = l.eventos.length,
          r = l.recordatorios.length;
        if (await recargarDatos())
          toast(
            l.tipo === CAMBIO
              ? "Cambio de potrero de " +
                  plural(n, "animal", "animales") +
                  (l.eventos[0].potreroId
                    ? " a " + nombrePotrero(l.eventos[0].potreroId)
                    : " a «Sin potrero»")
              : "Registrado a " +
                  plural(n, "animal", "animales") +
                  (r ? ", con " + plural(r, "recordatorio", "recordatorios") : ""),
          );
        go(volverA);
      } catch (x) {
        avisarFallo(x, "No se pudieron guardar los registros. No se guardó nada.");
      } finally {
        guardando = false;
      }
      return true;
    }
    case "reg-deshacer": {
      const l = S.ultimoLote,
        p = planDeshacer(l, S.events, S.reminders);
      if (!l || !p) return true;
      if (!(await confirmBox(confirmarDeshacer(p, l), "Deshacer", true))) return true;
      let n: { eventos: number; recordatorios: number; entradas: number };
      try {
        n = await deshacerLote();
      } catch (x) {
        avisarFallo(x, "No se pudo deshacer. No se cambió nada.");
        return true;
      }
      if (await recargarDatos())
        toast(
          "Se deshizo: " +
            (l.tipo === CAMBIO
              ? plural(n.eventos, "cambio de potrero borrado", "cambios de potrero borrados") +
                (n.entradas
                  ? " y " +
                    plural(n.entradas, "entrada anotada al salir", "entradas anotadas al salir")
                  : "") +
                ", cada animal volvió a su potrero"
              : plural(n.eventos, "registro borrado", "registros borrados")) +
            (n.recordatorios
              ? " y " + plural(n.recordatorios, "recordatorio", "recordatorios")
              : ""),
        );
      requestRender(true);
      enfocar(tituloPantalla());
      return true;
    }
  }
  return false;
}

/** Lo que se escribe o elige en la pantalla va a ui.registrar. */
export function initRegistrarEntradas() {
  document.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement,
      b = ui.registrar;
    if (!b || !el.closest(".registrar")) return;
    if (el.id === "r-q") {
      b.q = el.value;
      refrescarLista();
    } else if (el.id === "r-det") {
      b.detalle = el.value;
      b.tocado = true;
      limpiarError(el);
    } else if (el.classList.contains("r-peso") && el.dataset.id) {
      b.pesos[el.dataset.id] = el.value;
      b.tocado = true;
      limpiarError(el);
      limpiarSinPesos();
    } else if (el.id === "r-potnuevo") {
      b.potreroTexto = el.value;
      b.tocado = true;
      limpiarError(el);
    } else if (el.id === "r-dias") {
      b.dias = el.value;
      b.tocado = true;
      limpiarError(el);
    } else if (el.id === "r-fecha" || el.id === "r-fecharec") {
      if (el.id === "r-fecha") b.fecha = el.value;
      else b.fechaRec = el.value;
      b.tocado = true;
      limpiarError(el);
    }
  });
  document.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement,
      b = ui.registrar;
    if (!b || !el.closest(".registrar")) return;
    if (el.classList.contains("r-elegir") && el.dataset.id) {
      elegir(b, el.dataset.id, el.checked);
      $("#r-cuenta").textContent = cuentaLote(b);
      if (b.ids.length) limpiarError($("#r-lista"), "r-error");
    } else if (el.id === "r-fpot" || el.id === "r-fsexo" || el.id === "r-fraza") {
      if (el.id === "r-fpot") b.filtro.potrero = el.value;
      else if (el.id === "r-fsexo") b.filtro.sexo = el.value as "" | "H" | "M";
      else b.filtro.raza = el.value;
      refrescarLista();
      const n = visibles(S.animals, b.q, b.filtro).length;
      anunciar(n === 1 ? "Se ve 1 animal" : "Se ven " + n + " animales");
    } else if (el.name === "r-tipo" && esTipoLote(el.value)) {
      b.tipo = el.value;
      b.tocado = true;
      const s = $("#r-sug"),
        lab = document.querySelector<HTMLLabelElement>('label[for="r-det"]');
      if (s) {
        s.innerHTML = sugerenciasLoteHTML(b.tipo);
        s.hidden = !s.innerHTML;
      }
      if (lab) lab.textContent = b.tipo === "Nota" ? "Nota" : "Detalle (opcional)";
      // Peso: los campos de peso en vez del recordatorio. Lo escrito en cada uno sigue en ui.registrar.
      // Cambio de potrero: a qué potrero van, también sin recordatorio.
      const pw = $("#r-pesosw"),
        rw = $("#r-recw"),
        dw = $("#r-potw");
      if (pw && rw) {
        const peso = b.tipo === PESO;
        if (peso && !pw.firstChild) pw.innerHTML = pesosHTML(b);
        pw.hidden = !peso;
        rw.hidden = sinRecordatorio(b.tipo);
      }
      if (dw) dw.hidden = b.tipo !== CAMBIO;
    } else if (el.id === "r-destino") {
      b.destino = el.value;
      b.tocado = true;
      limpiarError(el);
      const w = $("#r-escritow");
      if (w) w.hidden = b.destino !== POTRERO_ESCRITO;
    } else if (el.name === "r-rec") {
      b.recordatorio = el.value as ModoRecordatorio;
      b.tocado = true;
      $("#r-diasw").hidden = b.recordatorio !== "dias";
      $("#r-fecharecw").hidden = b.recordatorio !== "fecha";
    } else if (el.id === "r-fecha" || el.id === "r-fecharec") {
      if (el.id === "r-fecha") b.fecha = el.value;
      else b.fechaRec = el.value;
      limpiarError(el);
    }
  });
  // «Buscar» del teclado en la búsqueda: esconde el teclado (la lista ya está filtrada).
  // «Siguiente» del teclado (Android) en un peso: al peso que sigue, centrado en lo que se ve; en el
  // último se esconde el teclado. En el iPhone el teclado de números no tiene esa tecla: se usan las
  // flechas de la barra de arriba del teclado, que Safari ya lleva al campo.
  document.addEventListener("keydown", (e) => {
    const el = e.target as HTMLElement;
    if (e.key !== "Enter" || !ui.registrar) return;
    if (el.id === "r-q") {
      e.preventDefault();
      el.blur();
      return;
    }
    if (!el.classList.contains("r-peso")) return;
    e.preventDefault();
    const campos = [...document.querySelectorAll<HTMLElement>(".registrar .r-peso")];
    const sig = campos[campos.indexOf(el) + 1];
    if (!sig) {
      el.blur();
      return;
    }
    sig.focus();
    centrarEnVisible(sig);
  });
}
