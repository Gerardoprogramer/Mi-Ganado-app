import { getOne, put } from "../db/idb";
import { avisarCambio } from "../lib/ocupado";
import { borrarFoto } from "../db/repo";
import { fmt, edad } from "../lib/dates";
import { $, esc, closestFrom, leerForm } from "../lib/dom";
import { byId, photosOf, nombreA } from "../model/queries";
import { thumbURL } from "../photos/urls";
import { recargarDatos, requestRender } from "../state";
import { sheet, closeSheet, confirmBox, fondo } from "./sheet";
import { abrirVentana } from "./ventana";
import { toast, avisarFallo, escuchar } from "./toast";
import type { Foto, FotoCompleta } from "../model/types";
import { LIMITES } from "../backup/validar";
import { RANGO_FECHA } from "../views/form";

/** Hoja para editar la fecha y la nota de una foto. */
export const editFotoHTML = (p: Foto) =>
  '<h3>Editar foto</h3><form><div class="fld"><label for="p-f">Fecha de la foto</label><input id="p-f" type="date" name="fecha"' +
  RANGO_FECHA +
  ' value="' +
  esc(p.fecha) +
  '" required></div><div class="fld"><label for="p-n">Nota</label><input id="p-n" name="nota" maxlength="' +
  LIMITES.foto.nota +
  '" value="' +
  esc(p.nota) +
  '" placeholder="Opcional"></div><div class="btns"><button type="button" class="btn" data-x="c">Cancelar</button><button class="btn primary">Guardar</button></div></form>';

/** Visor: Cerrar y Borrar arriba, en lados opuestos; abajo los botones de todos los días (‹ Portada Editar ›). */
export const visorHTML = (urls: string[], alts: string[] = []) =>
  '<div class="lb-top"><button data-lb="close">Cerrar</button><span id="lbn"></span><button class="del" data-lb="del" aria-label="Borrar esta foto">Borrar</button></div><div class="lb-track">' +
  urls
    .map(
      (u, i) =>
        '<div class="lb-slide"><img alt="' + esc(alts[i] || "") + '" src="' + esc(u) + '"></div>',
    )
    .join("") +
  '</div><div class="lb-cap" id="lbc" aria-live="polite"></div><div class="lb-bar"><button data-lb="prev" aria-label="Foto anterior">‹</button><button data-lb="cover">Portada</button><button data-lb="edit">Editar</button><button data-lb="next" aria-label="Foto siguiente">›</button></div>';

/** Cierra el visor si está abierto (por ejemplo, cuando otra ventana actualiza la base). */
export let cerrarVisor = () => {};

/** Se están leyendo las fotos para abrir el visor: un doble toque no abre otro. */
let abriendo = false;
export async function openLightbox(aid: string | null, pid: string | undefined) {
  if (abriendo || document.querySelector(".lb")) return;
  const ph = photosOf(aid);
  if (!ph.length) return;
  const a = byId(aid)!;
  let idx = Math.max(
    0,
    ph.findIndex((p) => p.id === pid),
  );
  let fulls: (FotoCompleta | undefined)[];
  abriendo = true;
  try {
    fulls = await Promise.all(ph.map((p) => getOne("full", p.id)));
  } catch (e) {
    avisarFallo(e, "No se pudieron abrir las fotos. Vuelve a intentar.");
    return;
  } finally {
    abriendo = false;
  }
  const urls = fulls.map((f, i) => (f ? URL.createObjectURL(f.blob) : thumbURL(ph[i])));
  const el = document.createElement("div");
  el.className = "lb";
  document.body.classList.add("noscroll");
  el.innerHTML = visorHTML(
    urls,
    ph.map((p) => "Foto del " + fmt(p.fecha)),
  );
  document.body.appendChild(el);
  const soltar = abrirVentana(el, el, {
    etiqueta: "Fotos de " + nombreA(a),
    foco: $('[data-lb="close"]', el),
    alEscape: () => close(),
  });
  avisarCambio();
  const tr = $(".lb-track", el);
  let t: ReturnType<typeof setTimeout> | undefined;
  const cap = () => {
    const p = ph[idx];
    $("#lbn", el).textContent = idx + 1 + " de " + ph.length;
    $("#lbc", el).innerHTML =
      "<b>" +
      esc(fmt(p.fecha)) +
      "</b>" +
      (a.nacimiento && edad(a.nacimiento, p.fecha)
        ? " · " + esc(edad(a.nacimiento, p.fecha))
        : "") +
      (p.nota ? "<small>" + esc(p.nota) + "</small>" : "") +
      (a.portadaId === p.id ? "<small>Foto de portada</small>" : "");
  };
  const go = (i: number) => {
    idx = Math.min(ph.length - 1, Math.max(0, i));
    tr.scrollTo({ left: idx * tr.clientWidth, behavior: "smooth" });
    cap();
  };
  const close = () => {
    if (!el.isConnected) return;
    el.removeEventListener("keydown", key);
    el.remove();
    soltar();
    cerrarVisor = () => {};
    document.body.classList.remove("noscroll");
    avisarCambio();
    urls.forEach((u, i) => {
      if (fulls[i]) URL.revokeObjectURL(u);
    });
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") go(idx - 1);
    if (e.key === "ArrowRight") go(idx + 1);
  };
  el.addEventListener("keydown", key);
  cerrarVisor = close;
  tr.addEventListener("scroll", () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const i = Math.round(tr.scrollLeft / tr.clientWidth);
      if (i !== idx) {
        idx = i;
        cap();
      }
    }, 90);
  });
  escuchar(el, "click", async (e) => {
    const b = closestFrom(e, "[data-lb]");
    if (!b) return;
    const p = ph[idx];
    switch (b.dataset.lb) {
      case "close":
        close();
        break;
      case "prev":
        go(idx - 1);
        break;
      case "next":
        go(idx + 1);
        break;
      case "cover": {
        const antes = a.portadaId;
        a.portadaId = p.id;
        try {
          await put("animals", a);
        } catch (x) {
          a.portadaId = antes;
          avisarFallo(x, "No se pudo cambiar la portada. No se cambió nada.");
          break;
        }
        toast("Foto de portada lista");
        cap();
        requestRender(true);
        break;
      }
      case "edit": {
        const s = sheet(editFotoHTML(p));
        const o = fondo(s);
        s.addEventListener("click", (x) => {
          if (closestFrom(x, '[data-x="c"]')) closeSheet(o);
        });
        escuchar($("form", s), "submit", async (x) => {
          x.preventDefault();
          const d = leerForm(x.target as HTMLFormElement);
          try {
            await put("photos", { ...p, fecha: d.fecha, nota: d.nota.trim() });
          } catch (e) {
            avisarFallo(e, "No se pudo guardar. No se cambió nada: vuelve a intentar.");
            return;
          }
          p.fecha = d.fecha;
          p.nota = d.nota.trim();
          closeSheet(o);
          close();
          requestRender(true);
          void openLightbox(aid, p.id);
        });
        break;
      }
      case "del": {
        if (await confirmBox("¿Borrar esta foto?", "Borrar", true)) {
          try {
            await borrarFoto(a, p.id);
          } catch (x) {
            avisarFallo(x, "No se pudo borrar la foto. No se cambió nada.");
            break;
          }
          close();
          const leida = await recargarDatos();
          requestRender(true);
          const nx = ph[idx > 0 ? idx - 1 : 1];
          if (leida && nx) void openLightbox(aid, nx.id);
        }
        break;
      }
    }
  });
  cap();
  requestAnimationFrame(() => {
    tr.scrollLeft = idx * tr.clientWidth;
  });
}
