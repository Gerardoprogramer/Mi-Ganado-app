// Aviso «Hay una versión nueva» con el botón Actualizar. No sale (y se quita si ya estaba) mientras
// hay un respaldo o una restauración en curso, una hoja abierta (registro, recordatorio, progreso,
// preguntas), el visor de fotos, el formulario de animal o una venta a medias: ahí se podría perder lo que se está haciendo.
import { hayTrabajo, alCambiar } from "../lib/ocupado";
import type { Actualizador } from "../pwa";

export const TEXTO_VERSION = "Hay una versión nueva de Mi Ganado.";

/** Lo que importa de la pantalla para decidir si se puede avisar. */
export interface Pantalla {
  trabajo: boolean;
  hojas: number;
  visor: boolean;
  ruta: string;
}

export function puedeAvisar(p: Pantalla) {
  return (
    !p.trabajo &&
    p.hojas === 0 &&
    !p.visor &&
    !/^(nuevo$|editar-|venta$|venta-|potrero-|registrar$|registrar-)/.test(p.ruta)
  );
}
export function pantallaActual(): Pantalla {
  return {
    trabajo: hayTrabajo(),
    hojas: document.querySelectorAll(".overlay").length,
    visor: !!document.querySelector(".lb"),
    ruta: location.hash.slice(1),
  };
}
export const avisoVersionHTML = () =>
  "<span>" +
  TEXTO_VERSION +
  '</span><div class="btns"><button type="button" class="btn" data-v="luego">Más tarde</button><button type="button" class="btn primary" data-v="ya">Actualizar</button></div>';

/** Cómo se muestra o se quita el aviso (en las pruebas, uno falso). */
export interface VistaAviso {
  mostrar(v: boolean): void;
  alTocar(f: (boton: "luego" | "ya") => void): void;
  alVolver(f: () => void): void;
}

function vistaDOM(): VistaAviso {
  let el: HTMLElement | null = null,
    tocar: (b: "luego" | "ya") => void = () => {};
  return {
    mostrar(v) {
      if (v && !el) {
        el = document.createElement("div");
        el.className = "aviso-version";
        el.setAttribute("role", "status");
        el.innerHTML = avisoVersionHTML();
        el.addEventListener("click", (e) => {
          const b = (e.target as HTMLElement).closest<HTMLElement>("[data-v]");
          if (b) tocar(b.dataset.v === "ya" ? "ya" : "luego");
        });
        document.body.appendChild(el);
        document.body.classList.add("con-version");
      } else if (!v && el) {
        el.remove();
        el = null;
        document.body.classList.remove("con-version");
      }
    },
    alTocar(f) {
      tocar = f;
    },
    alVolver(f) {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") f();
      });
    },
  };
}

/**
 * Arma el aviso y devuelve `refrescar`, que vuelve a decidir si se ve. Se refresca solo con cada
 * cambio de pantalla o de trabajos (lib/ocupado). «Más tarde» lo esconde hasta volver a la app.
 */
export function montarAvisoVersion(
  a: Actualizador,
  pantalla: () => Pantalla = pantallaActual,
  vista: VistaAviso = vistaDOM(),
) {
  let luego = false,
    pedida = false;
  const refrescar = () =>
    vista.mostrar(a.hayNueva() && !luego && !pedida && puedeAvisar(pantalla()));
  vista.alTocar((b) => {
    if (b === "luego") {
      luego = true;
      refrescar();
      return;
    }
    if (!puedeAvisar(pantalla())) {
      refrescar();
      return;
    }
    pedida = true;
    refrescar();
    a.actualizar();
  });
  vista.alVolver(() => {
    luego = false;
    refrescar();
  });
  alCambiar(refrescar);
  return refrescar;
}
