// Indicador de progreso para crear y restaurar respaldos: cantidad y porcentaje, barra,
// el aviso de no cerrar la app y la pantalla encendida (con plan B si no se puede).
import { esc } from "../lib/dom";
import { mantenerPantalla } from "../lib/pantalla";
import { sheet, closeSheet, fondo } from "./sheet";
import { anunciar } from "./toast";

export const NO_CIERRES = "No cierres la app ni bloquees el celular hasta que termine.";
/** Plan B si el navegador no deja mantener la pantalla encendida. */
export const PLAN_B =
  "Este celular no deja que la app mantenga la pantalla encendida. Toca la pantalla de vez en cuando para que no se bloquee, o pon el bloqueo automático en «Nunca» mientras termina (Ajustes → Pantalla y brillo → Bloqueo automático).";

/** "Revisando fotos: 120 de 3000 (4 %)". */
export function textoAvance(etiqueta: string, hechas: number, total: number) {
  const pct = total ? Math.floor((hechas * 100) / total) : 100;
  return etiqueta + ": " + hechas + " de " + total + " (" + pct + " %)";
}
export function progresoHTML(titulo: string, nota = "") {
  return (
    "<h3>" +
    esc(titulo) +
    '</h3><p class="hoja-sub" data-p="txt">Empezando…</p><progress class="barra" data-p="barra" max="1" value="0" aria-label="' +
    esc(titulo) +
    '"></progress>' +
    '<p class="aviso-fijo">' +
    esc(NO_CIERRES) +
    "</p>" +
    (nota ? '<p class="nota-chica">' + esc(nota) + "</p>" : "") +
    '<p class="nota-chica" data-p="planb" hidden>' +
    esc(PLAN_B) +
    "</p>"
  );
}

export interface Progreso {
  avance(etiqueta: string, hechas: number, total: number): void;
  /** Un paso sin cantidad (por ejemplo el guardado final): barra sin valor. */
  paso(texto: string): void;
  /** Suelta la pantalla. Llamar siempre al terminar, salga bien o mal. */
  terminar(): void;
}
/** Muestra el progreso dentro de `el` (reemplaza su contenido) y pide la pantalla encendida. */
export function montarProgreso(el: HTMLElement, titulo: string, nota = ""): Progreso {
  el.innerHTML = progresoHTML(titulo, nota);
  const q = (k: string) => el.querySelector<HTMLElement>('[data-p="' + k + '"]');
  const pantalla = mantenerPantalla();
  // VoiceOver: el avance se anuncia cada 25 % (no con cada foto, que serían miles de avisos).
  let tramo = -1;
  void pantalla.listo.then((ok) => {
    const b = q("planb");
    if (b && !ok) b.hidden = false;
  });
  return {
    avance(etiqueta, h, t) {
      const x = q("txt"),
        b = q("barra") as HTMLProgressElement | null;
      const txt = textoAvance(etiqueta, h, t);
      if (x) x.textContent = txt;
      if (b) b.value = t ? h / t : 1;
      const k = t ? Math.floor((h * 4) / t) : 4;
      if (k !== tramo) {
        tramo = k;
        anunciar(txt);
      }
    },
    paso(texto) {
      const x = q("txt"),
        b = q("barra");
      if (x) x.textContent = texto;
      b?.removeAttribute("value");
      anunciar(texto);
    },
    terminar() {
      pantalla.soltar();
    },
  };
}
/** Hoja de progreso que no se cierra con un toque fuera. `cerrar()` la quita y suelta la pantalla. */
export function hojaProgreso(titulo: string, nota = "") {
  const s = sheet("", true),
    o = fondo(s),
    p = montarProgreso(s, titulo, nota);
  return {
    ...p,
    cerrar() {
      p.terminar();
      closeSheet(o);
    },
  };
}
