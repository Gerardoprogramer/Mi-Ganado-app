// Zoom accidental y zonas seguras en iPhone. iOS agranda la pantalla al tocar un campo con letra
// de menos de 16 px, y en horizontal el notch tapa lo que no respete safe-area-inset-left/right.
import BASE from "../src/styles/base.css?raw";
import APP from "../src/styles/app.css?raw";
import INDEX from "../index.html?raw";
import { expect, test } from "vitest";

const FUENTES = import.meta.glob<string>("../src/**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});
const CSS = (BASE + "\n" + APP).replace(/\/\*[\s\S]*?\*\//g, "");

/** Reglas sencillas: [selectores, declaraciones]. Las de dentro de @media también salen. */
const REGLAS = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  sel: m[1]
    .trim()
    .split(",")
    .map((x) => x.trim()),
  decl: m[2],
}));
/** Tamaño mínimo en px de una regla: "16px", o "max(16px,…)" (nunca baja de 16 px aunque la letra del sistema sea chica). */
const tamano = (decl: string) => {
  const m = /font-size:(?:max\()?([\d.]+)px/.exec(decl);
  return m ? +m[1] : null;
};
const reglasDe = (sel: string) => REGLAS.filter((r) => r.sel.includes(sel));

test("ninguna regla para campos de texto o listas baja de 16 px", () => {
  const campos = REGLAS.filter(
    (r) => r.sel.some((s) => /\b(input|select|textarea)\b/.test(s)) && tamano(r.decl) !== null,
  );
  expect(campos.length).toBeGreaterThan(1);
  for (const r of campos) expect(tamano(r.decl)!, r.sel.join(",")).toBeGreaterThanOrEqual(16);
  expect(BASE).toMatch(/body\{[^}]*font:1rem/);
});

test("un campo con clase de letra chica (como el filtro de potrero) lleva su propia regla de 16 px", () => {
  const usos = new Set<string>();
  for (const t of Object.values(FUENTES))
    for (const m of t.matchAll(/<(input|select|textarea)\b[^>]*class="([^"]+)"/g))
      for (const c of m[2].split(/\s+/)) if (/^[\w-]+$/.test(c)) usos.add(m[1] + "." + c);
  expect(usos).toContain("select.chip");
  for (const u of usos) {
    const clase = "." + u.split(".")[1];
    const chica = reglasDe(clase).some((r) => (tamano(r.decl) ?? 16) < 16);
    if (!chica) continue;
    const propia = reglasDe(u)
      .map((r) => tamano(r.decl))
      .filter((x) => x !== null);
    expect(propia.length, u).toBeGreaterThan(0);
    expect(propia.at(-1)!, u).toBeGreaterThanOrEqual(16);
  }
});

test("sin zoom por doble toque, pero el zoom con dos dedos sigue permitido", () => {
  expect(reglasDe("html").some((r) => /touch-action:manipulation/.test(r.decl))).toBe(true);
  const vp = /<meta name="viewport" content="([^"]+)">/.exec(INDEX)![1];
  expect(vp).toContain("viewport-fit=cover");
  expect(vp).not.toMatch(/maximum-scale|user-scalable/);
});

test("lo que llega a los bordes respeta las zonas seguras de los lados (horizontal con notch)", () => {
  for (const sel of ["#app", ".tabs", ".sheet", ".lb-top", ".lb-cap", ".lb-bar", ".fab"]) {
    const d = reglasDe(sel)
      .map((r) => r.decl)
      .join(";");
    expect(d, sel).toContain("safe-area-inset-right");
    if (sel !== ".fab") expect(d, sel).toContain("safe-area-inset-left");
  }
  for (const sel of [".top", ".tabs", ".sheet", ".lb-top", ".lb-bar", ".fab", ".toast"]) {
    const d = reglasDe(sel)
      .map((r) => r.decl)
      .join(";");
    expect(d, sel).toMatch(/safe-area-inset-(top|bottom)/);
  }
});

/** Valor en px de `prop` en las reglas de `sel` (la última gana). */
const px = (sel: string, prop: string) => {
  const v = reglasDe(sel)
    .map((r) => new RegExp("(?:^|;)" + prop + ":([\\d.]+)px").exec(r.decl))
    .filter(Boolean)
    .at(-1);
  return v ? +v[1] : null;
};
test("todo lo que se toca mide 44 px o más (uso con guantes o manos sucias)", () => {
  // Alto: min-height o height.
  for (const sel of [
    ".back",
    ".chip",
    ".fab",
    ".btn",
    ".acts button",
    ".banner button",
    ".check",
    ".quick button",
    ".lb-top button",
    ".cumplidos summary",
    ".detalle-pago summary",
    "button.row.mas-alq",
    ".fld input",
  ])
    expect(
      Math.max(px(sel, "min-height") ?? 0, px(sel, "height") ?? 0),
      sel,
    ).toBeGreaterThanOrEqual(44);
  // Ancho de los botones de un solo signo.
  for (const sel of [".back", ".fab", ".check", ".lb-top button"])
    expect(Math.max(px(sel, "min-width") ?? 0, px(sel, "width") ?? 0), sel).toBeGreaterThanOrEqual(
      44,
    );
});

test("el atributo hidden esconde aunque la clase ponga display (Peso y Nuevo potrero en la hoja de registro)", () => {
  expect(BASE).toContain("[hidden]{display:none!important}");
  // Los campos que se esconden con hidden tienen una clase con display propio.
  expect(reglasDe(".fld").some((r) => /display:flex/.test(r.decl))).toBe(true);
});

test("lo que pasó de div a botón (portada, filas) conserva el texto a la izquierda, como antes", () => {
  for (const sel of [".hero", "button.row", ".row-main"])
    expect(
      reglasDe(sel)
        .map((r) => r.decl)
        .join(";"),
      sel,
    ).toContain("text-align:left");
});

test("el botón «123» del buscador mide al menos 44 px", () => {
  const d = REGLAS.filter((r) => r.sel.includes(".searchbar .num"))
    .map((r) => r.decl)
    .join(";");
  expect(+/min-width:(\d+)px/.exec(d)![1]).toBeGreaterThanOrEqual(44);
  expect(+/min-height:(\d+)px/.exec(d)![1]).toBeGreaterThanOrEqual(44);
});
