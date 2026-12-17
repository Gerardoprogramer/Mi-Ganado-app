// Vigilancia de las pruebas de seguridad: cargas de inyección y la revisión de que ninguna se ejecutó
// ni llegó al HTML como código. Cada carga avisa desde qué campo vino: __xss.push('<campo>').
import { expect, type Page } from "@playwright/test";

/**
 * Cargas típicas de inyección. `C` se cambia por el nombre del campo, para saber de dónde vino si
 * alguna se ejecuta. Cubren: etiqueta nueva, salir de un atributo con comillas, salir de un
 * <textarea>, un <script>, un iframe con script y un enlace javascript:.
 */
export const CARGAS: Record<string, string> = {
  "img con onerror": `<img src=x onerror="__xss.push('C')">`,
  "cerrar atributo y svg": `"><svg onload="__xss.push('C')">`,
  "atributo nuevo": `" autofocus onfocus="__xss.push('C')" x="`,
  script: `<script>__xss.push('C')</script>`,
  "cerrar textarea": `</textarea><img src=x onerror="__xss.push('C')">`,
  iframe: `<iframe srcdoc="<script>parent.__xss.push('C')</script>">`,
  "javascript:": `javascript:__xss.push('C')`,
};
/** La carga `tipo` marcada con el campo. */
export const carga = (tipo: string, campo: string) => CARGAS[tipo].replaceAll("C", campo);

/**
 * Antes de que cargue la app: dónde anota cada carga si se ejecuta, las violaciones de la CSP (una
 * carga que llega al HTML como código la dispara aunque no se ejecute) y los diálogos.
 */
export async function vigilar(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __xss: string[]; __csp: string[] };
    w.__xss = [];
    w.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      w.__csp.push(e.violatedDirective + ": " + (e.sample || e.blockedURI)),
    );
  });
  const dialogos: string[] = [];
  page.on("dialog", (d) => {
    dialogos.push(d.type() + ": " + d.message());
    d.dismiss().catch(() => {});
  });
  return dialogos;
}

/** Revisa la pantalla de ahora: nada se ejecutó, nada violó la CSP y no hay elementos ni atributos inyectados. */
export async function revisar(page: Page, pantalla: string, dialogos: string[]) {
  const r = await page.evaluate(() => {
    const w = window as unknown as { __xss: string[]; __csp: string[] };
    const todo = [...document.querySelectorAll("*")];
    return {
      ejecutado: [...w.__xss],
      csp: [...w.__csp],
      atributosOn: todo.flatMap((el) =>
        [...el.attributes]
          .filter((a) => /^on/i.test(a.name))
          .map((a) => "<" + el.tagName.toLowerCase() + " " + a.name + "=…>"),
      ),
      insertados: [
        ...document.querySelectorAll(
          'img[src="x"], iframe, object, embed, [autofocus], [srcdoc], a[href^="javascript:" i]',
        ),
      ].map((e) => e.outerHTML.slice(0, 100)),
      scripts: [...document.scripts]
        .filter((s) => !s.src || !s.src.startsWith(location.origin + "/"))
        .map((s) => s.outerHTML.slice(0, 100)),
      contaminado: "contaminado" in Object.prototype,
    };
  });
  expect(r.ejecutado, `[${pantalla}] se ejecutó código inyectado desde estos campos`).toEqual([]);
  expect(
    r.csp,
    `[${pantalla}] la CSP bloqueó código inyectado (llegó al HTML sin escapar)`,
  ).toEqual([]);
  expect(r.atributosOn, `[${pantalla}] hay atributos de evento inyectados`).toEqual([]);
  expect(r.insertados, `[${pantalla}] hay elementos inyectados`).toEqual([]);
  expect(r.scripts, `[${pantalla}] hay scripts que no son de la app`).toEqual([]);
  expect(r.contaminado, `[${pantalla}] el prototipo de Object quedó contaminado`).toBe(false);
  expect(dialogos, `[${pantalla}] se abrió un diálogo del navegador`).toEqual([]);
}

/** El texto se ve tal cual, como texto, en la pantalla. */
export async function seVeTalCual(page: Page, pantalla: string, campo: string, texto: string) {
  await expect(
    page.getByText(texto, { exact: false }).first(),
    `[${pantalla}] campo «${campo}»: no se ve tal cual el texto ${JSON.stringify(texto)}`,
  ).toBeVisible();
}
