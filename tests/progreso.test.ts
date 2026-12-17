// Crear y restaurar respaldos: progreso (cantidad y porcentaje), aviso de no cerrar la app,
// pantalla encendida con Wake Lock (y plan B si no se puede) y aviso previo si es grande.
import { expect, test, vi } from "vitest";
import { NO_CIERRES, PLAN_B, progresoHTML, textoAvance } from "../src/ui/progreso";
import { mantenerPantalla } from "../src/lib/pantalla";
import { avisoGrande, duracionTexto, GRANDE } from "../src/backup/duracion";

test("el progreso dice cuántas fotos van y el porcentaje", () => {
  expect(textoAvance("Revisando fotos", 120, 3000)).toBe("Revisando fotos: 120 de 3000 (4 %)");
  expect(textoAvance("Fotos", 3000, 3000)).toBe("Fotos: 3000 de 3000 (100 %)");
  expect(textoAvance("Fotos", 0, 0)).toBe("Fotos: 0 de 0 (100 %)");
});

test("la hoja de progreso trae barra y el aviso de no cerrar la app ni bloquear el celular", () => {
  const html = progresoHTML("Restaurando respaldo", "Si se corta, no se cambia nada.");
  expect(NO_CIERRES).toBe("No cierres la app ni bloquees el celular hasta que termine.");
  expect(html).toContain(NO_CIERRES);
  expect(html).toMatch(
    /<progress class="barra" data-p="barra" max="1" value="0" aria-label="[^"]+">/,
  );
  expect(html).toContain("Si se corta, no se cambia nada.");
  // El plan B está, oculto hasta saber que el navegador no deja mantener la pantalla.
  expect(html).toContain('data-p="planb" hidden>');
  expect(PLAN_B).toMatch(/Bloqueo automático/);
});

// ---- Wake Lock con navegador falso ----
function falso(conWakeLock = true, falla = false) {
  const centinelas: { released: boolean; release: ReturnType<typeof vi.fn> }[] = [];
  const request = vi.fn(async () => {
    if (falla) throw new DOMException("no", "NotAllowedError");
    const c = {
      released: false,
      release: vi.fn(async () => {
        c.released = true;
      }),
    };
    centinelas.push(c);
    return c;
  });
  let alCambiar: (() => void) | null = null;
  const doc = {
    visibilityState: "visible",
    addEventListener: (_: string, f: () => void) => {
      alCambiar = f;
    },
    removeEventListener: vi.fn(() => {
      alCambiar = null;
    }),
  };
  return {
    nav: conWakeLock ? { wakeLock: { request } } : {},
    doc,
    request,
    centinelas,
    cambiar: () => alCambiar?.(),
  };
}

test("pide la pantalla encendida y la suelta al terminar", async () => {
  const f = falso();
  const p = mantenerPantalla(f.nav, f.doc);
  expect(await p.listo).toBe(true);
  expect(f.request).toHaveBeenCalledWith("screen");
  p.soltar();
  expect(f.centinelas[0].release).toHaveBeenCalled();
  expect(f.doc.removeEventListener).toHaveBeenCalled();
});

test("si el celular la soltó al pasar a segundo plano, la vuelve a pedir al regresar", async () => {
  const f = falso();
  const p = mantenerPantalla(f.nav, f.doc);
  await p.listo;
  f.centinelas[0].released = true;
  f.doc.visibilityState = "visible";
  f.cambiar();
  await vi.waitFor(() => expect(f.request).toHaveBeenCalledTimes(2));
  p.soltar();
});

test("plan B: sin Wake Lock o si el navegador lo niega, listo es false (se muestra el aviso)", async () => {
  expect(await mantenerPantalla(falso(false).nav, falso(false).doc).listo).toBe(false);
  expect(await mantenerPantalla(falso(true, true).nav, falso(true, true).doc).listo).toBe(false);
});

test("si se suelta antes de que el navegador conteste, no queda la pantalla encendida", async () => {
  const f = falso();
  const p = mantenerPantalla(f.nav, f.doc);
  p.soltar();
  expect(await p.listo).toBe(false);
  expect(f.centinelas[0].release).toHaveBeenCalled();
});

// ---- Aviso antes de empezar si es grande ----
test("cuánto puede tardar, en palabras", () => {
  expect(duracionTexto(10, 50)).toBe("menos de un minuto");
  expect(duracionTexto(9, 60)).toBe("menos de un minuto");
  expect(duracionTexto(60, 100)).toBe("de 1 a 2 minutos");
  expect(duracionTexto(120, 120)).toBe("unos 2 minutos");
  expect(duracionTexto(240, 750)).toBe("de 4 a 13 minutos");
});

test("restaurar un respaldo de más de 300 MB avisa cuánto puede tardar", () => {
  expect(avisoGrande("restaurar", GRANDE, 1000)).toBeNull();
  const a = avisoGrande("restaurar", 713 * 1048576, 3000)!;
  expect(a).toContain("713 MB y 3000 fotos");
  expect(a).toContain("puede tardar de 4 a 13 minutos");
  expect(a).toMatch(/Conecta el cargador/);
});

test("crear un respaldo de más de 300 MB también avisa", () => {
  expect(avisoGrande("crear", 100 * 1048576, 300)).toBeNull();
  const a = avisoGrande("crear", 665 * 1048576, 3000)!;
  expect(a).toContain("unos 665 MB y 3000 fotos");
  expect(a).toContain("Prepararlo puede tardar menos de un minuto");
  expect(a).toMatch(/guardarlo en Archivos, iCloud o Drive puede tardar más/);
});
