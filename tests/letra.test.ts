// Letra que crece con el tamaño de letra del sistema: todo en rem; en iPhone, html.letra-sistema toma
// el tamaño de Ajustes (font:-apple-system-body). Plan B: LETRA_SISTEMA = false (solo rem).
import BASE from "../src/styles/base.css?raw";
import APP from "../src/styles/app.css?raw";
import { expect, test } from "vitest";
import { initLetra, LETRA_SISTEMA } from "../src/ui/letra";

const CSS_ = (BASE + "\n" + APP).replace(/\/\*[\s\S]*?\*\//g, "");
const REGLAS = [...CSS_.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  sel: m[1].trim(),
  decl: m[2],
}));

test("ningún texto tiene tamaño fijo en px, salvo los signos dentro de círculos de tamaño fijo", () => {
  const fijos = REGLAS.filter((r) => /font-size:[\d.]+px/.test(r.decl))
    .map((r) => r.sel)
    .sort();
  expect(fijos).toEqual([".back", ".check", ".fab"]);
  expect(BASE).toMatch(/body\{[^}]*font:1rem\/1\.4 /);
});

test("los campos crecen con la letra, sin bajar de 16 px (iOS agranda la pantalla) ni pasar de unos 32 px (se cortaría lo escrito)", () => {
  const campos = REGLAS.filter(
    (r) => /\b(input|select|textarea)\b/.test(r.sel) && /font-size/.test(r.decl),
  );
  expect(campos.length).toBeGreaterThanOrEqual(3);
  for (const r of campos)
    expect(r.decl, r.sel).toMatch(/font-size:max\(16px,min\([\d.]+rem,3[24]px\)\)/);
});

test("en Safari, html.letra-sistema usa el tamaño de letra del sistema", () => {
  expect(BASE).toContain(
    "@supports(font:-apple-system-body){html.letra-sistema{font:-apple-system-body}}",
  );
});

test("lo que va sobre las pestañas sube con su alto, que crece con la letra", () => {
  expect(BASE).toMatch(/--alto-tabs:calc\(45px \+ min\(1\.1rem,28px\)\)/);
  for (const sel of [".fab", ".toast", ".aviso-version"])
    expect(REGLAS.find((r) => r.sel === sel)!.decl, sel).toContain("var(--alto-tabs)");
  expect(BASE).toMatch(/body\{[^}]*padding-bottom:calc\(var\(--alto-tabs\)/);
});

test("con letra grande las filas de botones y de campos se acomodan en vez de cortarse", () => {
  const d = (sel: string) =>
    REGLAS.filter((r) => r.sel === sel)
      .map((r) => r.decl)
      .join(";");
  expect(d(".acts")).toContain("repeat(auto-fit,minmax(4.9rem,1fr))");
  expect(d(".two")).toContain("repeat(auto-fit,minmax(min(100%,9.5rem),1fr))");
  for (const sel of [".sheet .btns", ".banner", ".lb-bar"])
    expect(d(sel), sel).toContain("flex-wrap:wrap");
  expect(d(".info .t")).not.toContain("white-space:nowrap");
  expect(d(".animal")).toContain("flex-wrap:wrap");
  expect(d(".sec")).toContain("flex-wrap:wrap");
  expect(d(".lb-top")).toContain("flex-wrap:wrap");
});

test("nada queda más ancho que la pantalla con la letra al máximo", () => {
  const d = (sel: string) =>
    REGLAS.filter((r) => r.sel === sel)
      .map((r) => r.decl)
      .join(";");
  // Datos de la ficha: la etiqueta nunca pasa del ancho de la tarjeta; el valor baja debajo si no cabe al lado.
  expect(d(".dl")).toContain("flex-wrap:wrap");
  expect(d(".dl dt")).toContain("flex:0 0 min(100%,7rem)");
  expect(d(".dl dd")).toContain("min-width:min(100%,9rem)");
  // Una hoja con un campo de texto largo no se ensancha.
  expect(d(".sheet")).toContain("min-width:0");
  expect(d(".fld input,.fld select,.fld textarea")).toContain("max-width:100%");
});

test("títulos y pestañas crecen hasta un tope (al menos el doble de su tamaño normal)", () => {
  const d = (sel: string) =>
    REGLAS.filter((r) => r.sel === sel)
      .map((r) => r.decl)
      .join(";");
  const tope = (sel: string) => {
    const m = /font-size:min\(([\d.]+)rem,(\d+)px\)/.exec(d(sel));
    expect(m, sel).not.toBeNull();
    return [+m![1] * 16, +m![2]];
  };
  for (const sel of [".top h1", ".hero .over b", ".sheet h3", ".info .t"]) {
    const [normal, max] = tope(sel);
    expect(max, sel).toBeGreaterThanOrEqual(normal * 1.6);
  }
});

// EXCEPCIÓN documentada (F2, aprobada): las pestañas no llegan al doble. Con cuatro pestañas (Mi hato,
// Pendientes, Cuentas, Respaldo), «Pendientes» no cabe en un cuarto de 320 px por encima de unos 14 px.
// Por eso su letra tiene tres topes: .7812rem (12.5 px normal), 17 px y 4.3vw (14 px a 320 px, 16 a
// 375, 17 desde 395). La letra grande del sistema sigue valiendo en todo lo demás; en las pestañas el
// ícono y la palabra se ven igual. Sin cortes de palabra (overflow-wrap:normal): «Pendien-tes» partido
// se lee peor. Sin negrita en la activa ni relleno a los lados: con una fuente ancha (DejaVu, la del CI
// en Linux; algunos Android) «Pendientes» en negrita no cabía a 320 ni a 375 px. e2e/pestanas.spec.ts mide a 320, 375 y 430 px con la letra al máximo que ninguna se sale.
test("pestañas: excepción al tope del doble, letra hasta 17 px y nunca más de 4.3vw, sin partir palabras", () => {
  const d = REGLAS.filter((r) => r.sel === ".tabs a")
    .map((r) => r.decl)
    .join(";");
  expect(d).toContain("font-size:min(.7812rem,17px,4.3vw)");
  expect(d).toContain("overflow-wrap:normal");
  expect(d).toContain("padding:9px 0 8px");
  const activa = REGLAS.filter((r) => r.sel === ".tabs a.on")
    .map((r) => r.decl)
    .join(";");
  expect(activa).not.toContain("font-weight");
  expect(activa).toContain("box-shadow:inset 0 3px 0 var(--pri)"); // no solo el color
});

test("initLetra pone la clase solo si está activo y el navegador lo entiende (plan B: desactivar)", () => {
  const doc = () =>
    ({
      documentElement: {
        classes: new Set<string>(),
        classList: {
          toggle(c: string, v: boolean) {
            if (v) this.s.add(c);
            else this.s.delete(c);
          },
          s: new Set<string>(),
        },
      },
    }) as unknown as Document;
  const d1 = doc();
  expect(initLetra(d1, () => true, true)).toBe(true);
  expect(
    (d1.documentElement.classList as unknown as { s: Set<string> }).s.has("letra-sistema"),
  ).toBe(true);
  const d2 = doc();
  expect(initLetra(d2, () => false, true)).toBe(false);
  const d3 = doc();
  expect(initLetra(d3, () => true, false)).toBe(false);
  expect(LETRA_SISTEMA).toBe(true);
});
