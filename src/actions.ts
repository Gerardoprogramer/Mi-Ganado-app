import { soltarBorrador } from "./photos/urls";
import { $, closestFrom, leerForm } from "./lib/dom";
import type { Animal, Estado, Movimiento, Origen, Sexo } from "./model/types";
import { claveArete, uid } from "./lib/text";
import { today, addMonths } from "./lib/dates";
import { put } from "./db/idb";
import {
  AnimalEnVenta,
  borrarAnimal,
  borrarTodo,
  guardarAnimal,
  potreroAlGuardar,
} from "./db/repo";
import { compraDe, gastoDeCompra, ventaDe } from "./model/ventas";
import { formatoMonto, leerMonto } from "./model/cuentas";
import { fmt } from "./lib/dates";
import { accionVenta, initVentaEntradas, marcarError } from "./acciones-venta";
import { accionRegistrar, initRegistrarEntradas } from "./acciones-registrar";
import { contarHuerfanos, limpiarHuerfanos, totalHuerfanos } from "./db/huerfanos";
import { S, ui, recargarDatos, requestRender } from "./state";
import { byId } from "./model/queries";
import { go, currentId } from "./nav";
import { buildBackup, markBackup, descargar, entregarRespaldo, bytesUsados } from "./backup/export";
import { avisoGrande } from "./backup/duracion";
import { hojaProgreso } from "./ui/progreso";
import { empezarTrabajo } from "./lib/ocupado";
import { eventSheet } from "./sheets/event";
import { remSheet } from "./sheets/reminder";
import { nuevoPotreroSheet } from "./sheets/potrero";
import { accionPotrero, esAccionPotrero, initPotreroEntradas } from "./acciones-potrero";
import { pagoSheet } from "./sheets/pago";
import { movimientoSheet } from "./sheets/movimiento";
import { categoriaSheet, nuevaCategoriaSheet } from "./sheets/categoria";
import { openLightbox } from "./ui/lightbox";
import { confirmBox } from "./ui/sheet";
import { toast, avisarFallo, avisoError, escuchar } from "./ui/toast";
import { ajustesExtra, respaldoListoHTML } from "./views/ajustes";
import { cambiarTecladoNumeros, irAlUnico, renderList } from "./views/list";
import {
  avisoEntradaFormulario,
  entradaDelFormulario,
  marcarFaltaIdentificacion,
  limpiarFaltaIdentificacion,
} from "./views/form";
import { eventoEntrada } from "./model/alquiler";

/** Mensaje cuando se quiere borrar un animal que está en una venta. */
const ventaImpideBorrar = (fecha: string) =>
  "Este animal está en la venta" +
  (fecha ? " del " + fmt(fecha) : "") +
  ". Para eliminarlo, borra primero la venta. No se cambió nada.";
/** Hay un guardado del formulario de animal en curso. */
let guardando = false;
/** Se está preparando un respaldo: un segundo toque antes de que salga la hoja de progreso no arma otro. */
let preparando = false;
/** Listeners delegados de toda la app: click (data-act), input, change y submit del formulario de animal. */
export function initActions() {
  escuchar(document, "click", async (e) => {
    const t = closestFrom(e, "[data-act]");
    if (!t || t.closest(".overlay") || t.closest(".lb")) return;
    const act = t.dataset.act,
      id = t.dataset.id;
    const aid = currentId();
    switch (act) {
      case "go":
        go(t.dataset.v!);
        break;
      case "teclado-num":
        cambiarTecladoNumeros($<HTMLInputElement>("#q"), t);
        break;
      case "estado":
        ui.estado = t.dataset.v as typeof ui.estado;
        requestRender();
        break;
      case "cue-periodo": {
        const v = t.dataset.v;
        if (v === "mes" || v === "anio") ui.periodo = { tipo: v };
        // Al pasar a Rango se empieza con este mes hasta hoy: se ve algo y se ajusta desde ahí.
        else if (ui.periodo.tipo !== "rango")
          ui.periodo = { tipo: "rango", desde: today().slice(0, 8) + "01", hasta: today() };
        requestRender(true);
        break;
      }
      case "mov-nuevo":
        movimientoSheet(t.dataset.v === "ingreso" ? "ingreso" : "gasto");
        break;
      case "mov-edit": {
        const m = S.movimientos.find((x) => x.id === id);
        // El ingreso de una venta se ve en la venta; el precio de compra, en la ficha del animal.
        if (m?.origen === "venta") go("ver-venta-" + m.refId);
        else if (m?.origen === "compra") go("animal-" + m.animalId);
        // El gasto de un alquiler es su pago: se cambia o se borra junto con él.
        else if (m?.origen === "alquiler") pagoSheet(m.refId);
        else if (m) movimientoSheet(m.tipo, m);
        break;
      }
      case "cat-nueva":
        nuevaCategoriaSheet();
        break;
      case "cat-abrir":
        categoriaSheet(id!);
        break;
      // «Foto» abre la cámara directo; la galería tiene su propio botón en la sección Fotos.
      case "foto-cam":
        ui.target = { type: "animal", id: aid };
        $("#inCam").click();
        break;
      case "foto-gal":
        ui.target = { type: "animal", id: aid };
        $("#inGal").click();
        break;
      case "draft-cam":
        ui.target = { type: "draft" };
        $("#inCam").click();
        break;
      case "draft-gal":
        ui.target = { type: "draft" };
        $("#inGal").click();
        break;
      case "open-photo":
        void openLightbox(aid, id);
        break;
      case "ev-new":
        eventSheet(aid);
        break;
      case "ev-edit":
        eventSheet(
          aid,
          S.events.find((x) => x.id === id),
        );
        break;
      case "pot-nuevo":
        nuevoPotreroSheet();
        break;
      case "rem-new":
        remSheet(aid);
        break;
      case "rem-edit":
        remSheet(
          aid,
          S.reminders.find((x) => x.id === id),
        );
        break;
      case "rem-toggle": {
        e.stopPropagation();
        const r = S.reminders.find((x) => x.id === id)!;
        const antes = { hecho: r.hecho, hechoFecha: r.hechoFecha };
        r.hecho = !r.hecho;
        r.hechoFecha = r.hecho ? today() : null;
        try {
          await put("reminders", r);
        } catch (x) {
          Object.assign(r, antes);
          avisarFallo(x, "No se pudo marcar. No se cambió nada.");
          break;
        }
        toast(r.hecho ? "Hecho" : "Pendiente otra vez");
        requestRender(true);
        break;
      }
      case "del-animal": {
        const v = ventaDe(aid!, S.ventas);
        if (v) {
          avisoError(ventaImpideBorrar(v.fecha));
          break;
        }
        const c = compraDe(aid!, S.movimientos);
        if (
          await confirmBox(
            "¿Eliminar este animal con todas sus fotos y registros?" +
              (c ? " También se borra su precio de compra (" + formatoMonto(c.monto) + ")." : ""),
            "Eliminar",
            true,
          )
        ) {
          try {
            await borrarAnimal(aid!);
          } catch (x) {
            if (x instanceof AnimalEnVenta) avisoError(ventaImpideBorrar(""));
            else avisarFallo(x, "No se pudo eliminar el animal. No se cambió nada.");
            break;
          }
          if (await recargarDatos()) toast("Animal eliminado");
          go("");
        }
        break;
      }
      case "bk-prepare": {
        if (preparando) break;
        preparando = true;
        const out = $("#bkout"),
          fin = empezarTrabajo();
        try {
          const aviso = avisoGrande("crear", await bytesUsados(), S.photos.length);
          if (aviso && !(await confirmBox(aviso + " ¿Preparar el respaldo?", "Preparar"))) break;
          out.innerHTML = "";
          ui.bk = null;
          const p = hojaProgreso("Preparando respaldo");
          // Se vuelve a buscar #bkout: si se salió de Respaldo mientras tanto, el de antes ya no está en pantalla.
          try {
            ui.bk = await buildBackup(new Date(), (h, t) => p.avance("Fotos", h, t));
            const ahora = $("#bkout");
            if (ahora) ahora.innerHTML = respaldoListoHTML(ui.bk);
          } catch (x) {
            console.warn("No se pudo preparar el respaldo:", x);
            const ahora = $("#bkout");
            if (ahora) ahora.innerHTML = '<p class="error">No se pudo preparar el respaldo.</p>';
          } finally {
            p.cerrar();
          }
        } finally {
          fin();
          preparando = false;
        }
        break;
      }
      case "bk-share":
        if (ui.bk) await entregarRespaldo(ui.bk);
        break;
      case "bk-dl":
        if (ui.bk) {
          descargar(ui.bk);
          await markBackup();
          toast("Respaldo descargado");
        }
        break;
      case "restore":
        $("#inRestore").click();
        break;
      case "persist": {
        let ok: boolean;
        try {
          ok = await navigator.storage.persist();
        } catch (x) {
          console.warn("No se pudo pedir la protección:", x);
          toast("No se pudo pedir la protección. Vuelve a intentar.");
          break;
        }
        toast(ok ? "Datos protegidos" : "El navegador no lo permitió");
        void ajustesExtra();
        break;
      }
      case "recargar":
        location.reload();
        break;
      case "limpiar-sueltos": {
        let n = 0;
        try {
          n = totalHuerfanos(await contarHuerfanos());
        } catch (x) {
          avisarFallo(x, "No se pudieron revisar los datos sueltos.");
          break;
        }
        if (
          !n ||
          !(await confirmBox(
            "¿Borrar " +
              (n === 1 ? "1 dato suelto" : n + " datos sueltos") +
              " de animales, categorías o ventas que ya no existen? No se puede deshacer.",
            "Limpiar",
            true,
          ))
        )
          break;
        try {
          await limpiarHuerfanos();
        } catch (x) {
          avisarFallo(x, "No se pudieron limpiar. No se cambió nada.");
          break;
        }
        if (await recargarDatos()) toast("Datos sueltos borrados");
        requestRender(true);
        break;
      }
      case "wipe":
        if (
          (await confirmBox("¿Borrar TODOS los datos de este celular?", "Borrar todo", true)) &&
          (await confirmBox("Esta acción no se puede deshacer. ¿Seguro?", "Sí, borrar todo", true))
        ) {
          try {
            await borrarTodo();
          } catch (x) {
            avisarFallo(
              x,
              "No se pudieron borrar los datos. No se cambió nada: vuelve a intentar.",
            );
            break;
          }
          S.lastBackup = null;
          if (await recargarDatos()) toast("Datos borrados");
          go("");
        }
        break;
      default:
        if (esAccionPotrero(act)) await accionPotrero(act, t);
        else if (act?.startsWith("reg-")) await accionRegistrar(act, t);
        else await accionVenta(act, t);
    }
  });
  initVentaEntradas();
  initRegistrarEntradas();
  initPotreroEntradas();
  document.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === "q") {
      ui.q = el.value;
      renderList();
    }
    limpiarFaltaIdentificacion(el);
    if (el.id === "f-pot") {
      const id = currentId();
      avisoEntradaFormulario(id ? byId(id) : null, el.value);
    }
    if (el.id === "f-precio" && el.getAttribute("aria-invalid")) {
      el.removeAttribute("aria-invalid");
      el.removeAttribute("aria-describedby");
      $("#f-precio-error").hidden = true;
    }
  });
  // Enter / «Buscar» del teclado: con un solo animal en la lista abre su ficha; si no, esconde el teclado para ver la lista.
  document.addEventListener("keydown", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id !== "q" || e.key !== "Enter") return;
    e.preventDefault();
    const id = irAlUnico();
    el.blur();
    if (id) go("animal-" + id);
  });
  document.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === "fpot") {
      ui.potrero = el.value;
      el.classList.toggle("on", !!ui.potrero);
      renderList();
    }
    if ((el.id === "c-desde" || el.id === "c-hasta") && ui.periodo.tipo === "rango") {
      ui.periodo = { ...ui.periodo, [el.id === "c-desde" ? "desde" : "hasta"]: el.value };
      requestRender(true);
    }
    if (el.id === "f-origen") $("#compra").hidden = el.value !== "comprado";
    if (el.id === "f-est") {
      $("#salida").hidden = el.value === "finca";
      if (el.value !== "finca" && !$<HTMLInputElement>("#f-ef").value)
        $<HTMLInputElement>("#f-ef").value = today();
    }
  });
  escuchar(document, "submit", async (e) => {
    const form = e.target as HTMLFormElement;
    if (form.id !== "fa") return;
    e.preventDefault();
    const d = leerForm(form),
      id = currentId(),
      old = id ? byId(id) : null;
    const arete = d.arete.trim(),
      nombre = d.nombre.trim();
    if (!arete && !nombre && !d.areteOficial.trim()) {
      marcarFaltaIdentificacion(form);
      return;
    }
    if (
      arete &&
      S.animals.some(
        (a) => claveArete(a.arete) === claveArete(arete) && a.id !== id && a.estado === "finca",
      ) &&
      !(await confirmBox(
        "Ya tienes otro animal en finca con el arete " + arete + ". ¿Guardar de todos modos?",
        "Guardar",
      ))
    )
      return;
    // Animal en una venta: el estado no se cambia aquí (se borra la venta para devolverlo a la finca).
    const enVenta = old ? ventaDe(old.id, S.ventas) : undefined;
    const origen: Origen = d.origen === "comprado" || d.origen === "nacido" ? d.origen : "";
    const compraAntes = old ? compraDe(old.id, S.movimientos) : undefined;
    let precio: number | null = null;
    if (origen === "comprado" && (d.precioCompra ?? "").trim()) {
      const l = leerMonto(d.precioCompra);
      if (l.error !== undefined) {
        const i = form.querySelector<HTMLInputElement>("#f-precio")!;
        marcarError(i, "f-precio-error", l.error);
        i.focus();
        return;
      }
      precio = l.monto;
    }
    if (
      origen !== "comprado" &&
      compraAntes &&
      !(await confirmBox(
        "Se borra el precio de compra " +
          formatoMonto(compraAntes.monto) +
          ". ¿Guardar de todos modos?",
        "Guardar",
        true,
      ))
    )
      return;
    let nac = d.nacimiento;
    if (!nac && d.meses !== "" && +d.meses >= 0) nac = addMonths(today(), -Math.round(+d.meses));
    // Copia nueva: el animal en memoria (S) no cambia hasta que la base confirma.
    const a: Animal = Object.assign({}, old || { id: uid(), creado: Date.now(), portadaId: null }, {
      arete,
      nombre,
      areteOficial: d.areteOficial.trim(),
      sexo: d.sexo as Sexo,
      raza: d.raza.trim(),
      nacimiento: nac || "",
      madre: d.madre.trim(),
      padre: d.padre.trim(),
      potreroId: old?.potreroId ?? "",
      ...(enVenta && old
        ? { estado: old.estado, estadoFecha: old.estadoFecha, estadoNota: old.estadoNota }
        : {
            estado: d.estado as Estado,
            estadoFecha: d.estado === "finca" ? "" : d.estadoFecha,
            estadoNota: d.estado === "finca" ? "" : d.estadoNota.trim(),
          }),
      notas: d.notas.trim(),
      origen,
    });
    // El precio de compra es el gasto compra_<id>: con el precio se guarda (en su fecha), vacío se borra.
    const compra: Movimiento | null =
      precio === null
        ? null
        : gastoDeCompra(a.id, precio, d.fechaCompra || today(), compraAntes?.creado ?? Date.now());
    // Un solo guardado a la vez: un doble toque no crea dos animales.
    const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (guardando) return;
    guardando = true;
    if (btn) btn.disabled = true;
    try {
      let g: Animal;
      try {
        // El potrero escrito: uno que ya existe o uno nuevo. Si cambió, va con su «Cambio de potrero» de hoy.
        const pot = potreroAlGuardar(a, old, d.potrero, S.potreros, S.events);
        // Si sale de un alquilado sin fecha de entrada, la entrada del aviso de «Potrero actual» va con él.
        const x = pot.evento ? entradaDelFormulario(old, d.potrero) : null;
        a.potreroId = pot.potreroId;
        g = await guardarAnimal(a, !old && ui.draft ? ui.draft.photos : [], {
          ...pot,
          entrada: x
            ? eventoEntrada(
                a.id,
                { potreroId: x.potrero.id, fecha: x.fecha },
                uid(),
                pot.evento!.creado,
              )
            : null,
          compra,
          borrarCompra: !compra && !!compraAntes,
        });
      } catch (x) {
        avisarFallo(x, "No se pudo guardar. No se cambió nada: vuelve a intentar.");
        return;
      }
      ui.draft = null;
      soltarBorrador();
      if (await recargarDatos()) toast("Guardado");
      go("animal-" + g.id);
    } finally {
      guardando = false;
      if (btn) btn.disabled = false;
    }
  });
}
