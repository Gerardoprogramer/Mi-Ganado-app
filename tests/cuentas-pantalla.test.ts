// @vitest-environment jsdom
// Pestaña Cuentas y pantalla Categorías, con la app de verdad en jsdom: el resumen siempre con la
// palabra (Ganancia o Pérdida) y el monto para el lector aparte, los períodos y el rango con su error,
// anotar, editar y borrar un gasto o un ingreso, el monto sin céntimos, las categorías (usadas
// primero, sin la automática, archivadas que siguen con su nombre) y el aviso de privacidad.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ir, montarApp, tanda, tocar } from "./a11y-entorno";
import { cerrarHojas } from "../src/ui/sheet";
import { S, ui } from "../src/state";
import { today } from "../src/lib/dates";
import { filas } from "./helpers";
import { ERROR_CENTIMOS } from "../src/model/cuentas";
import { FALTA_CATEGORIA, CATEGORIA_REPETIDA } from "../src/sheets/movimiento";
import { AVISO_CUENTAS } from "../src/views/ajustes";

beforeAll(montarApp);
beforeEach(montarApp);
afterEach(() => {
  cerrarHojas();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const textos = (s: string) => [...document.querySelectorAll(s)].map((e) => e.textContent);
const esperar = async () => {
  for (let i = 0; i < 8; i++) await tanda();
};
const confirmar = async (si = true) => {
  const hojas = document.querySelectorAll(".overlay");
  (
    hojas[hojas.length - 1].querySelector(si ? '[data-x="y"]' : '[data-x="n"]') as HTMLElement
  ).click();
  await esperar();
};
/** Abre la hoja de gasto o ingreso nuevo desde Cuentas. */
async function nuevo(tipo: "gasto" | "ingreso") {
  await ir("cuentas");
  tocar('[data-act="mov-nuevo"][data-v="' + tipo + '"]');
  await tanda();
}
const chips = () =>
  [...document.querySelectorAll<HTMLInputElement>('.sheet input[name="categoria"]')].map(
    (i) => i.parentElement!.textContent,
  );
const elegir = (nombre: string) =>
  [...document.querySelectorAll<HTMLInputElement>('.sheet input[name="categoria"]')]
    .find((i) => i.parentElement!.textContent === nombre)!
    .click();
const enviar = async () => {
  $<HTMLFormElement>(".sheet form")!.requestSubmit();
  await esperar();
};

test("cuatro pestañas: Mi hato, Pendientes, Cuentas y Respaldo; Cuentas marcada al estar ahí", async () => {
  await ir("cuentas");
  const tabs = [...document.querySelectorAll<HTMLAnchorElement>("#tabs a")];
  expect(tabs.map((a) => a.getAttribute("href"))).toEqual([
    "#",
    "#pendientes",
    "#cuentas",
    "#ajustes",
  ]);
  expect(tabs[2].textContent).toBe("Cuentas");
  expect(tabs[2].getAttribute("aria-current")).toBe("page");
  expect(document.title).toBe("Cuentas · Mi Ganado");
});

test("el resumen dice Ingresos, Gastos y el resultado con la palabra; el lector oye el número entero", async () => {
  await ir("cuentas");
  const res = $(".resumen")!;
  // Ingresos: 320 000 + 60 000 (la categoría archivada sigue contando). Gastos: 45 000 + 18 500 + el tope.
  expect(res.textContent).toContain("Ingresos₡380\u00a0000380000 colones");
  expect(res.textContent).toContain("Gastos₡100\u00a0000\u00a0063\u00a0500100000063500 colones");
  expect($(".resumen .res")!.classList).toContain("perdida");
  expect($(".resumen .res [aria-hidden]")!.textContent).toBe(
    "Pérdida ₡99\u00a0999\u00a0683\u00a0500",
  );
  expect($(".resumen .res .solo-lector")!.textContent).toBe("Pérdida de 99999683500 colones");
  // Cada monto visible está escondido del lector, que oye el texto aparte.
  for (const el of document.querySelectorAll(".resumen dd > [aria-hidden]"))
    expect(el.nextElementSibling!.classList).toContain("solo-lector");
});

test("sin movimientos: «Sin ganancia ni pérdida» y cómo anotar; con más ingresos: Ganancia", async () => {
  ui.periodo = { tipo: "rango", desde: "2020-01-01", hasta: "2020-12-31" };
  await ir("cuentas");
  expect($(".resumen .res")!.textContent).toBe("ResultadoSin ganancia ni pérdida");
  expect($(".empty")!.textContent).toContain("Sin gastos ni ingresos en este período");
  ui.periodo = { tipo: "rango", desde: "2026-12-05", hasta: "2026-12-05" };
  await ir("cuentas");
  expect($(".resumen .res .solo-lector")!.textContent).toBe("Ganancia de 320000 colones");
});

test("los dos bordes del rango cuentan: del 3 al 5 de diciembre salen el del 3 y el del 5", async () => {
  ui.periodo = { tipo: "rango", desde: "2026-12-03", hasta: "2026-12-05" };
  await ir("cuentas");
  expect(textos(".lista-movs .tp")).toEqual(["Venta de leche", "Combustible"]);
});

test("período: Este mes, Este año y Rango, con aria-pressed; el rango al revés muestra el error en el campo", async () => {
  await ir("cuentas");
  tocar('[data-act="cue-periodo"][data-v="mes"]');
  await tanda();
  expect(ui.periodo).toEqual({ tipo: "mes" });
  expect($('[data-act="cue-periodo"][data-v="mes"]')!.getAttribute("aria-pressed")).toBe("true");
  expect($("#c-desde")).toBeNull();
  tocar('[data-act="cue-periodo"][data-v="anio"]');
  await tanda();
  expect($(".top .sub")!.textContent).toBe("Año " + today().slice(0, 4));
  tocar('[data-act="cue-periodo"][data-v="rango"]');
  await tanda();
  // Empieza con este mes hasta hoy.
  expect(ui.periodo).toEqual({ tipo: "rango", desde: today().slice(0, 8) + "01", hasta: today() });
  const desde = $<HTMLInputElement>("#c-desde")!;
  desde.value = "2099-01-01";
  desde.dispatchEvent(new Event("change", { bubbles: true }));
  await tanda();
  const hasta = $<HTMLInputElement>("#c-hasta")!;
  expect(hasta.getAttribute("aria-invalid")).toBe("true");
  expect(hasta.getAttribute("aria-describedby")).toBe("c-error");
  expect($("#c-error")!.textContent).toContain("«Hasta» tiene que ser igual o después de «Desde»");
  expect($(".resumen")).toBeNull();
});

test("anotar un gasto: «15.000» son 15 000 colones, con fecha de hoy y la categoría elegida", async () => {
  await nuevo("gasto");
  expect($<HTMLInputElement>("#m-fecha")!.value).toBe(today());
  expect($<HTMLInputElement>("#m-monto")!.getAttribute("inputmode")).toBe("numeric");
  $<HTMLInputElement>("#m-monto")!.value = "₡15.000";
  elegir("Transporte");
  $<HTMLTextAreaElement>("#m-det")!.value = "  Flete a la subasta  ";
  await enviar();
  expect($(".overlay")).toBeNull();
  const m = (await filas("movimientos")).find((x) => x.monto === 15000)!;
  expect(m).toMatchObject({
    tipo: "gasto",
    fecha: today(),
    categoriaId: "fija-transporte",
    detalle: "Flete a la subasta",
    animalId: "",
    origen: "manual",
    refId: "",
  });
  expect(S.movimientos.some((x) => x.id === m.id)).toBe(true);
});

test("monto con céntimos, vacío o sin categoría: dice el error en el campo y no guarda nada", async () => {
  const antes = (await filas("movimientos")).length;
  await nuevo("gasto");
  const monto = $<HTMLInputElement>("#m-monto")!;
  monto.value = "1500,50";
  elegir("Transporte");
  await enviar();
  expect($("#m-error")!.textContent).toBe(ERROR_CENTIMOS);
  expect(monto.getAttribute("aria-invalid")).toBe("true");
  expect(monto.getAttribute("aria-describedby")).toBe("m-error");
  expect(document.activeElement).toBe(monto);
  // Al escribir se quita el error.
  monto.value = "1500";
  monto.dispatchEvent(new Event("input", { bubbles: true }));
  expect($("#m-error")!.hidden).toBe(true);
  monto.value = "";
  await enviar();
  expect($("#m-error")!.textContent).toBe("Escribe el monto.");
  monto.value = "2000";
  $<HTMLInputElement>('.sheet input[name="categoria"]:checked')!.checked = false;
  await enviar();
  expect($("#m-cat-error")!.textContent).toBe(FALTA_CATEGORIA);
  expect($("#m-cats")!.getAttribute("aria-describedby")).toBe("m-cat-error");
  expect((await filas("movimientos")).length).toBe(antes);
});

test("categorías para elegir: las usadas antes primero; Venta de animales no sale a mano; la archivada no sale", async () => {
  await nuevo("gasto");
  // Usadas: Otros gastos (15 dic), Combustible (3 dic), Medicina (1 dic); después las demás.
  expect(chips().slice(0, 4)).toEqual([
    "Otros gastos",
    "Combustible",
    "Medicina y veterinario",
    "Alimento y suplementos",
  ]);
  expect($('.sheet input[name="categoria"]:checked')).toBeNull(); // hay que elegir
  cerrarHojas();
  await nuevo("ingreso");
  expect(chips()).toEqual(["Venta de leche", "Otros ingresos"]);
  expect(chips()).not.toContain("Venta de animales");
  expect(chips()).not.toContain("Venta de queso"); // archivada
});

test("una categoría archivada: sus movimientos y totales siguen con su nombre, y al editarlos sí sale", async () => {
  await ir("cuentas");
  expect(textos(".lista-cats .tp")).toContain("Venta de queso");
  expect(textos(".lista-movs .tp")).toContain("Venta de queso");
  tocar('[data-act="mov-edit"][data-id="mov4"]');
  await tanda();
  expect($<HTMLInputElement>('.sheet input[name="categoria"]:checked')!.value).toBe("cat-queso");
});

test("«Agregar categoría» en la hoja: la nueva queda elegida; un nombre repetido da error", async () => {
  await nuevo("gasto");
  tocar('[data-x="cat-nueva"]');
  expect($('[data-x="cat-nueva"]')!.getAttribute("aria-expanded")).toBe("true");
  const nom = $<HTMLInputElement>("#m-cat-nom")!;
  nom.value = "combustible";
  tocar('[data-x="cat-agregar"]');
  await esperar();
  expect($("#m-cat-error")!.textContent).toBe(CATEGORIA_REPETIDA);
  nom.value = "Sal mineral";
  tocar('[data-x="cat-agregar"]');
  await esperar();
  const elegida = $<HTMLInputElement>('.sheet input[name="categoria"]:checked')!;
  expect(elegida.parentElement!.textContent).toBe("Sal mineral");
  expect(S.categorias.find((c) => c.id === elegida.value)).toMatchObject({
    nombre: "Sal mineral",
    tipo: "gasto",
    archivada: false,
  });
  expect($("#m-nueva")!.hidden).toBe(true);
});

test("editar un movimiento cambia el mismo (mismo id); borrar pide confirmación", async () => {
  await ir("cuentas");
  tocar('[data-act="mov-edit"][data-id="mov2"]');
  await tanda();
  expect($(".sheet h3")!.textContent).toBe("Editar gasto");
  expect($<HTMLInputElement>("#m-monto")!.value).toBe("18500");
  $<HTMLInputElement>("#m-monto")!.value = "19 000";
  await enviar();
  const m = (await filas("movimientos")).find((x) => x.id === "mov2")!;
  expect(m.monto).toBe(19000);
  expect(m.creado).toBe(S.movimientos.find((x) => x.id === "mov2")!.creado);
  tocar('[data-act="mov-edit"][data-id="mov2"]');
  await tanda();
  tocar('[data-x="del"]');
  await tanda();
  expect([...document.querySelectorAll(".overlay h3")].pop()!.textContent).toBe(
    "¿Borrar este gasto?",
  );
  await confirmar(false);
  expect((await filas("movimientos")).some((x) => x.id === "mov2")).toBe(true);
  tocar('[data-x="del"]');
  await tanda();
  await confirmar();
  expect((await filas("movimientos")).some((x) => x.id === "mov2")).toBe(false);
});

test("Categorías: archivar la saca de la hoja; una usada no se borra; una sin usar sí, con confirmación", async () => {
  await ir("cuentas");
  tocar('a[href="#categorias"]');
  await ir("categorias");
  expect(textos(".lista-categorias .tp")).toEqual(["Combustible", "Venta de queso"]);
  tocar('[data-act="cat-abrir"][data-id="cat-combustible"]');
  await tanda();
  expect($('.sheet [data-x="del"]')).toBeNull();
  expect($(".sheet .zona-borrar")!.textContent).toContain(
    "No se puede borrar: la usa 1 movimiento",
  );
  tocar('[data-x="archivar"]');
  await esperar();
  expect(S.categorias.find((c) => c.id === "cat-combustible")!.archivada).toBe(true);
  await nuevo("gasto");
  expect(chips()).not.toContain("Combustible");
  cerrarHojas();
  // Una nueva sin usar: se borra.
  await ir("categorias");
  tocar('[data-act="cat-nueva"]');
  await tanda();
  $<HTMLInputElement>("#k-nom")!.value = "Cercas eléctricas";
  await enviar();
  const id = S.categorias.find((c) => c.nombre === "Cercas eléctricas")!.id;
  tocar('[data-act="cat-abrir"][data-id="' + id + '"]');
  await tanda();
  tocar('[data-x="del"]');
  await tanda();
  await confirmar();
  expect((await filas("categorias")).some((c) => c.id === id)).toBe(false);
});

test("renombrar una categoría a un nombre repetido da error en el campo", async () => {
  await ir("categorias");
  tocar('[data-act="cat-abrir"][data-id="cat-combustible"]');
  await tanda();
  $<HTMLInputElement>("#k-nom")!.value = "Transporte";
  await enviar();
  expect($("#k-error")!.textContent).toBe(CATEGORIA_REPETIDA);
  expect($("#k-nom")!.getAttribute("aria-invalid")).toBe("true");
});

test("Respaldo avisa que el archivo lleva las cuentas solo si hay cuentas", async () => {
  await ir("ajustes");
  expect($(".aviso-cuentas")!.textContent).toBe(AVISO_CUENTAS);
  S.movimientos = [];
  S.categorias = [];
  await ir("ajustes");
  expect($(".aviso-cuentas")).toBeNull();
});
