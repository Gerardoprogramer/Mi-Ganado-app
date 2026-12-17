// Contraste WCAG 2.2 AA medido sobre los colores reales de base.css y app.css, en modo claro y oscuro.
// Texto: 4,5:1. Bordes de campos y otras partes que no son texto: 3:1. Para usar al sol, el gris
// de fechas y etiquetas pide 7:1 sobre la tarjeta.
import BASE from "../src/styles/base.css?raw";
import APP from "../src/styles/app.css?raw";
import { describe, expect, test } from "vitest";

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  h = h.replace("#", "");
  if (h.length === 3)
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
};
const lin = (c: number) => {
  c /= 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luz = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
/** Razón de contraste WCAG entre dos colores. */
const contraste = (a: RGB, b: RGB) => {
  const x = luz(a),
    y = luz(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** `fg` con opacidad `f` sobre `bg`. */
const mezcla = (fg: RGB, f: number, bg: RGB): RGB =>
  fg.map((v, i) => Math.round(v * f + bg[i] * (1 - f))) as RGB;

const vars = (bloque: string) =>
  Object.fromEntries(
    [...bloque.matchAll(/--([\w-]+):(#[0-9a-f]{3,6})/gi)].map((m) => [m[1], m[2]]),
  );
const CLARO = vars(/:root\{([^}]*)\}/.exec(BASE)![1]);
const OSCURO = {
  ...CLARO,
  ...vars(/prefers-color-scheme:dark\)\{:root\{([^}]*)\}/.exec(BASE)![1]),
};
/** Color de una propiedad en la regla `sel` (la primera, o la de dentro de @media oscuro). */
const colorDe = (sel: string, prop: string, oscuro = false) => {
  const css = APP.replace(/\/\*[\s\S]*?\*\//g, "");
  const reglas = [
    ...css.matchAll(/(@media\(prefers-color-scheme:dark\)\{)?([^{}@]+)\{([^{}]*)\}/g),
  ].filter(
    (m) =>
      m[2]
        .split(",")
        .map((s) => s.trim())
        .includes(sel) && !!m[1] === oscuro,
  );
  const m = new RegExp("(?:^|;)" + prop + ":(#[0-9a-f]{3,6})", "i").exec(reglas.at(-1)![3]);
  return m![1];
};

const MODOS = { claro: CLARO, oscuro: OSCURO } as const;
// [qué es, texto, fondo] con nombres de variables de base.css.
const TEXTO: [string, string, string][] = [
  ["texto en el fondo", "ink", "bg"],
  ["texto en tarjeta", "ink", "card"],
  ["gris (fechas, etiquetas) en tarjeta", "mut", "card"],
  ["gris (subtítulos) en el fondo", "mut", "bg"],
  ["texto en etiquetas (.tag, .pill)", "ink", "soft"],
  ["botón principal", "pri-ink", "pri"],
  ["verde en tarjeta (pestaña activa, ✓)", "pri", "card"],
  ["rojo en tarjeta (Borrar, Vencido)", "bad", "card"],
  ["rojo en hoja (Borrar)", "bad", "bg"],
  ["naranja en tarjeta («Hoy»)", "acc", "card"],
  ["insignia naranja y botón Respaldar", "tono-ink", "acc"],
  ["insignia roja, punto de Pendientes, «Vendido»", "tono-ink", "bad"],
  ["insignia gris", "tono-ink", "mut"],
  ["texto de ejemplo (placeholder) en campo", "ejemplo", "card"],
];
// Partes que no son texto: 3:1.
const NO_TEXTO: [string, string, string][] = [
  ["borde de campo en tarjeta", "campo", "card"],
  ["borde de campo en hoja o fondo", "campo", "bg"],
  ["foco verde en el fondo", "pri", "bg"],
];

describe.each(Object.entries(MODOS))("modo %s", (_, v) => {
  test.each(TEXTO)("%s: 4,5:1 o más", (_q, fg, bg) => {
    expect(contraste(hex(v[fg]), hex(v[bg]))).toBeGreaterThanOrEqual(4.5);
  });
  test.each(NO_TEXTO)("%s: 3:1 o más", (_q, fg, bg) => {
    expect(contraste(hex(v[fg]), hex(v[bg]))).toBeGreaterThanOrEqual(3);
  });
  test("el texto de ejemplo se distingue de lo escrito (no parece un campo lleno)", () => {
    expect(contraste(hex(v.ink), hex(v.ejemplo))).toBeGreaterThanOrEqual(2.5);
    expect(APP).toContain(":is(input,textarea)::placeholder{color:var(--ejemplo);opacity:1}");
  });
  test("al sol: el gris pide 7:1 en la tarjeta", () => {
    expect(contraste(hex(v.mut), hex(v.card))).toBeGreaterThanOrEqual(7);
  });
});

test("los textos sobre colores usan --tono-ink, no blanco fijo (en oscuro el blanco no se lee)", () => {
  for (const sel of [".badge", ".tabs .dot", ".banner button", ".pill.st"])
    expect(APP, sel).toMatch(
      new RegExp(sel.replace(/\./g, "\\.") + "\\{[^}]*color:var\\(--tono-ink\\)"),
    );
});

test("los avisos de color tienen 4,5:1 en los dos modos", () => {
  for (const [sel, oscuro] of [
    [".banner", false],
    [".banner", true],
    [".banner.fijo", false],
    [".banner.fijo", true],
  ] as const)
    expect(
      contraste(hex(colorDe(sel, "color", oscuro)), hex(colorDe(sel, "background", oscuro))),
      sel,
    ).toBeGreaterThanOrEqual(4.5);
  expect(contraste(hex(colorDe(".aviso-fijo", "color")), hex(CLARO.card))).toBeGreaterThanOrEqual(
    4.5,
  );
  expect(
    contraste(hex(colorDe(".aviso-fijo", "color", true)), hex(OSCURO.card)),
  ).toBeGreaterThanOrEqual(4.5);
});

test("el nombre sobre la portada se lee aunque la foto sea blanca", () => {
  // Donde empieza el texto (después del relleno de 34 px) el degradado ya va en .65 de negro.
  const d = /\.hero \.over\{[^}]*background:linear-gradient\(([^;]*)\);/.exec(APP)![1];
  const opac = [...d.matchAll(/rgba\(0,0,0,([\d.]+)\)/g)].map((m) => +m[1]);
  expect(d).toContain(",rgba(0,0,0,.65) 34px");
  const peor = Math.min(...opac.slice(1));
  expect(
    contraste([255, 255, 255], mezcla([0, 0, 0], peor, [255, 255, 255])),
  ).toBeGreaterThanOrEqual(4.5);
});

test("los campos de escritura usan el borde --campo; las tarjetas, sombra y no borde fuerte", () => {
  for (const sel of [".searchbar input", ".fld input"])
    expect(APP, sel).toMatch(
      new RegExp(sel.replace(/\./g, "\\.") + "[^{]*\\{[^}]*border:1\\.5px solid var\\(--campo\\)"),
    );
  const card = /\n\.card\{([^}]*)\}/.exec(APP)![1];
  expect(card).toContain("box-shadow:var(--sombra)");
  expect(card).not.toContain("--campo");
});

test("en modo oscuro, los controles del sistema (calendario, listas) también se dibujan oscuros", () => {
  // Sin color-scheme, Chrome pinta el ícono del calendario negro sobre el campo oscuro.
  expect(BASE).toMatch(/:root\{color-scheme:light dark\}/);
});
