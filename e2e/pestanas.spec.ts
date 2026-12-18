// Las cuatro pestañas (Mi hato, Pendientes, Cuentas, Respaldo) caben con la letra al máximo en
// pantallas de 320, 375 y 430 px: ninguna palabra se sale de su pestaña, ninguna se parte y la barra
// no se ensancha. «Letra al máximo»: 53 px de base, lo más grande de Ajustes → Texto más grande en iOS.
// Es la excepción de tests/letra.test.ts: la letra de las pestañas tiene tope de 17 px y de 4.3vw.
import { expect, test } from "@playwright/test";
import { abrirApp } from "./ayudas";

const LETRA_MAXIMA = "53px";

for (const ancho of [320, 375, 430]) {
  test.describe(`pantalla de ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 740 } });

    for (const pantalla of ["", "#pendientes", "#cuentas", "#ajustes"]) {
      test(`con la letra al máximo, en «${pantalla || "Mi hato"}» ninguna pestaña se sale ni se parte`, async ({
        page,
      }) => {
        const errores = await abrirApp(page);
        await page.goto("./" + pantalla);
        await expect(page.locator("#tabs a")).toHaveCount(4);
        // Con la CSP no hay atributos style; cambiar el estilo desde JS sí se puede (como el sistema).
        await page.evaluate((px) => {
          document.documentElement.style.fontSize = px;
        }, LETRA_MAXIMA);
        const m = await page.evaluate(() => {
          const tabs = document.querySelector<HTMLElement>("#tabs")!;
          return {
            anchoPagina: document.documentElement.scrollWidth,
            anchoVentana: window.innerWidth,
            barra: { scroll: tabs.scrollWidth, cliente: tabs.clientWidth },
            pestanas: [...tabs.querySelectorAll<HTMLAnchorElement>("a")].map((a) => {
              const texto = [...a.childNodes].find(
                (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim(),
              )!;
              const r = document.createRange();
              r.selectNodeContents(texto);
              const caja = a.getBoundingClientRect(),
                letras = r.getBoundingClientRect();
              return {
                nombre: texto.textContent,
                letra: parseFloat(getComputedStyle(a).fontSize),
                lineas: r.getClientRects().length,
                dentro: letras.left >= caja.left - 0.5 && letras.right <= caja.right + 0.5,
                desborde: a.scrollWidth - a.clientWidth,
              };
            }),
          };
        });
        expect(m.anchoPagina, "la página se ensanchó").toBeLessThanOrEqual(m.anchoVentana);
        expect(m.barra.scroll, "la barra de pestañas se ensanchó").toBeLessThanOrEqual(
          m.barra.cliente,
        );
        expect(m.pestanas.map((p) => p.nombre)).toEqual([
          "Mi hato",
          "Pendientes",
          "Cuentas",
          "Respaldo",
        ]);
        for (const p of m.pestanas) {
          expect(p.dentro, `«${p.nombre}» se sale de su pestaña a ${ancho} px`).toBe(true);
          expect(p.desborde, `«${p.nombre}» desborda su pestaña a ${ancho} px`).toBeLessThanOrEqual(
            0,
          );
          // «Mi hato» puede bajar a dos líneas entre palabras; ninguna palabra se parte.
          if (!p.nombre!.includes(" "))
            expect(p.lineas, `«${p.nombre}» se partió a ${ancho} px`).toBe(1);
          // El tope: 17 px y 4.3 % del ancho (13.76 px a 320).
          expect(p.letra).toBeLessThanOrEqual(Math.min(17, ancho * 0.043) + 0.01);
        }
        expect(errores).toEqual([]);
      });
    }
  });
}
