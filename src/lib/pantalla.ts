// Mantener la pantalla encendida mientras se crea o restaura un respaldo (Wake Lock).
// Si el celular se bloquea, iOS detiene la app y el trabajo se corta (sin perder datos, pero hay
// que volver a empezar). El navegador suelta el bloqueo cuando la app pasa a segundo plano: se
// vuelve a pedir al regresar.

interface Centinela {
  released: boolean;
  release(): Promise<void>;
}
interface ConWakeLock {
  wakeLock?: { request(t: "screen"): Promise<Centinela> };
}
interface Doc {
  visibilityState: string;
  addEventListener(t: "visibilitychange", f: () => void): void;
  removeEventListener(t: "visibilitychange", f: () => void): void;
}

export interface PantallaActiva {
  /** true si el navegador dejó la pantalla encendida; false si no se puede (hay que avisar al usuario). */
  listo: Promise<boolean>;
  /** Deja que la pantalla se apague otra vez. */
  soltar(): void;
}

export function mantenerPantalla(
  nav: ConWakeLock = navigator,
  doc: Doc = document,
): PantallaActiva {
  let centinela: Centinela | null = null,
    activo = true;
  const pedir = async () => {
    if (!activo || !nav.wakeLock) return false;
    try {
      const c = await nav.wakeLock.request("screen");
      if (!activo) {
        c.release().catch(() => {});
        return false;
      }
      centinela = c;
      return true;
    } catch {
      return false;
    }
  };
  const alVolver = () => {
    if (activo && doc.visibilityState === "visible" && (!centinela || centinela.released))
      void pedir();
  };
  doc.addEventListener("visibilitychange", alVolver);
  return {
    listo: pedir(),
    soltar() {
      activo = false;
      doc.removeEventListener("visibilitychange", alVolver);
      centinela?.release().catch(() => {});
      centinela = null;
    },
  };
}
