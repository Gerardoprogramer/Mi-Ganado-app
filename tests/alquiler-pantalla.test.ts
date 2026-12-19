// @vitest-environment jsdom
// Alquiler en pantalla (la app de verdad en jsdom, con el respaldo de ejemplo): configurar un potrero
// alquilado, verlo en Pendientes con monto y cabezas (y «estimado» en presentes), pagar (monto
// editable, Marcar pagado), ver el gasto en Cuentas, cambiarlo o borrarlo desde ahí, el aviso «daría»
// si el historial cambió, el punto de Pendientes, «Pagos al día hasta», «y N más», y lo que no se
// puede hacer con un potrero con pagos (con el porqué y qué hacer en cambio).
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { dibujada, ir, marcaDibujo, montarApp, tocar } from "./a11y-entorno";
import { cerrarHojas } from "../src/ui/sheet";
import { S } from "../src/state";
import { filas, hastaQue, hojaAbierta } from "./helpers";
import { put } from "../src/db/idb";
import { CON_PAGOS_BORRAR, CON_PAGOS_PROPIO } from "../src/views/potrero";
import { idDeNombre } from "../src/model/potreros";

const NORTE = idDeNombre("Potrero norte");
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
/** Hoy en la app (solo Date: los setTimeout siguen siendo de verdad). */
const hoy = (y: number, m: number, d: number) =>
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(y, m - 1, d, 12) });

beforeEach(async () => {
  hoy(2026, 12, 3);
  await montarApp();
});
afterEach(() => {
  cerrarHojas();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Llena el formulario del potrero (pantalla #potrero-<id>) y guarda. */
async function configurar(o: {
  tarifa: string;
  dia: number;
  modo: "presentes" | "prorrateo";
  desde: string;
  hasta?: string;
  alDia?: string;
}) {
  await ir("potrero-" + NORTE);
  const alq = $<HTMLInputElement>('input[name="tipo"][value="alquilado"]')!;
  alq.checked = true;
  alq.dispatchEvent(new Event("change", { bubbles: true }));
  expect($("#alq")!.hidden).toBe(false);
  $<HTMLInputElement>("#p-tarifa")!.value = o.tarifa;
  $<HTMLSelectElement>("#p-dia")!.value = String(o.dia);
  $<HTMLInputElement>('input[name="modo"][value="' + o.modo + '"]')!.checked = true;
  $<HTMLInputElement>("#p-desde")!.value = o.desde;
  $<HTMLInputElement>("#p-hasta")!.value = o.hasta ?? "";
  $<HTMLInputElement>("#p-aldia")!.value = o.alDia ?? "";
  $<HTMLFormElement>("#fp")!.requestSubmit();
  await guardado();
}
/** Guardar el potrero termina: va a Potreros, marca un error en un campo o pregunta algo. */
const guardado = () =>
  hastaQue(
    () => dibujada("#potreros") || errorVisible() || hojaAbierta(),
    "guardar el potrero (Potreros, un error o una pregunta)",
  );
const errorVisible = () => $('#fp [id$="-error"]:not([hidden])');
/** El texto que se ve (sin lo que es solo para el lector), con los espacios normalizados. */
const visible = (el: Element) => {
  const c = el.cloneNode(true) as Element;
  for (const x of c.querySelectorAll(".solo-lector")) x.remove();
  return (c.textContent ?? "").replace(/\s+/g, " ");
};
const texto = (sel: string) => visible($(sel)!);
/** Toca el botón de la hoja de confirmar que está arriba y espera a que pase `listo`. */
const confirmar = async (listo: () => unknown, que: string) => {
  const hojas = document.querySelectorAll(".overlay");
  (hojas[hojas.length - 1].querySelector('[data-x="y"]') as HTMLElement).click();
  await hastaQue(listo, que);
};
/** Pendientes → Pagar → Marcar pagado con lo que ofrece: hasta que el pago está guardado y la hoja cerrada. */
async function pagarElVencido() {
  tocar("[data-act=alq-pagar]");
  await hastaQue(hojaAbierta, "abrir la hoja de pagar");
  const r = marcaDibujo();
  $<HTMLFormElement>(".sheet form")!.requestSubmit();
  await hastaQue(() => !$(".overlay") && S.pagosAlquiler.length === 1 && r(), "guardar el pago");
}

test("configurar un potrero alquilado por días → Pendientes → Pagar con otro monto → el gasto en Cuentas", async () => {
  // Lucera (a1) entró al norte el 1 nov 2026 (e3). Por días, ₡15 000, día 31, desde el 1 nov:
  // el pago del 30 nov es del 1 al 29 nov (29 días) de un período de 30 (31 oct → 30 nov):
  // 15 000 × 29 / 30 = ₡14 500.
  await configurar({ tarifa: "15.000", dia: 31, modo: "prorrateo", desde: "2026-11-01" });
  expect(location.hash).toBe("#potreros");
  expect((await filas("potreros")).find((p) => p.id === NORTE)).toMatchObject({
    tipo: "alquilado",
    tarifa: 15000,
    diaPago: 31,
    modo: "prorrateo",
    desde: "2026-11-01",
    hasta: "",
    alDiaHasta: "",
  });
  expect(visible(document.body)).toContain("Alquilado · ₡15 000 por cabeza al mes");

  await ir("pendientes");
  expect(texto(".sub")).toContain("2 pagos de alquiler");
  const fila = $(".pago-alq")!;
  expect(fila.textContent).toContain("Alquiler · Potrero norte");
  expect(fila.textContent).toContain("1 cabeza · días del 1 nov 2026 al 29 nov 2026");
  expect(fila.querySelector(".solo-lector")!.textContent).toBe("14500 colones");
  // El del 31 dic sale, pero todavía no se puede pagar (faltan más de 7 días).
  expect(document.querySelectorAll(".pago-alq")).toHaveLength(2);
  expect(document.querySelectorAll("[data-act=alq-pagar]")).toHaveLength(1);
  const pagar = $("[data-act=alq-pagar]")!;
  expect(pagar.getAttribute("aria-label")).toBe(
    "Pagar alquiler de Potrero norte, vence el 30 nov 2026",
  );
  // El punto de Pendientes suma el pago vencido, con texto para el lector.
  expect(texto('#tabs a[href="#pendientes"] .solo-lector')).toContain(", 1 pago de alquiler");

  pagar.click();
  await hastaQue(hojaAbierta, "abrir la hoja de pagar");
  expect(texto(".sheet h3")).toBe("Pagar alquiler de Potrero norte");
  expect($<HTMLInputElement>(".sheet #pg-monto")!.value).toBe("14500");
  expect($<HTMLInputElement>(".sheet #pg-fecha")!.value).toBe("2026-12-03");
  expect(texto(".sheet .detalle-pago")).toContain("29 días");
  $<HTMLInputElement>(".sheet #pg-monto")!.value = "14.000";
  $<HTMLFormElement>(".sheet form")!.requestSubmit();
  // Termina cuando Pendientes se vuelve a dibujar sin el botón Pagar.
  await hastaQue(
    () => !$(".overlay") && !$("[data-act=alq-pagar]"),
    "pagar y redibujar Pendientes",
  );
  const [pg] = await filas("pagosAlquiler");
  expect(pg).toMatchObject({
    id: "alq_" + NORTE + "_20261130",
    calculado: 14500,
    monto: 14000,
    cabezas: 1,
    animalDias: 29,
    fechaPago: "2026-12-03",
  });
  expect((await filas("movimientos")).find((m) => m.id === pg.id)).toMatchObject({
    tipo: "gasto",
    categoriaId: "fija-alquiler",
    monto: 14000,
    origen: "alquiler",
    refId: pg.id,
  });
  // Pendientes: ya no está; el punto vuelve a lo de antes.
  expect(document.querySelectorAll("[data-act=alq-pagar]")).toHaveLength(0);
  expect($('#tabs a[href="#pendientes"] .solo-lector')?.textContent ?? "").not.toContain(
    "alquiler",
  );

  // Cuentas: el gasto con su potrero y sus cabezas.
  await ir("cuentas");
  const mov = $('[data-act=mov-edit][data-id="' + pg.id + '"]')!;
  expect(mov.textContent).toContain("Alquiler de potrero");
  expect(mov.textContent).toContain("Potrero norte");
  expect(mov.textContent).toContain("1 cabeza");
});

test("presentes: antes del día de pago sale «estimado» con las cabezas de hoy", async () => {
  hoy(2026, 12, 20);
  await configurar({ tarifa: "12000", dia: 31, modo: "presentes", desde: "2026-11-30" });
  await ir("pendientes");
  const fila = $(".pago-alq")!;
  expect(fila.textContent).toContain("1 cabeza (estimado: las de hoy)");
  expect(fila.querySelector(".solo-lector")!.textContent).toBe("estimado 12000 colones");
});

test("cambiar el pago desde Cuentas cambia pago y gasto; borrarlo (con confirmación) lo deja pendiente", async () => {
  await configurar({ tarifa: "15000", dia: 31, modo: "prorrateo", desde: "2026-11-01" });
  await ir("pendientes");
  await pagarElVencido();
  const [pg] = await filas("pagosAlquiler");
  await ir("cuentas");
  tocar('[data-act=mov-edit][data-id="' + pg.id + '"]');
  await hastaQue(hojaAbierta, "abrir la hoja del pago");
  expect(texto(".sheet h3")).toBe("Pago de alquiler: Potrero norte");
  $<HTMLInputElement>(".sheet #pg-monto")!.value = "13000";
  $<HTMLTextAreaElement>(".sheet #pg-det")!.value = "Recibo 45";
  const r = marcaDibujo();
  $<HTMLFormElement>(".sheet form")!.requestSubmit();
  await hastaQue(
    () => !$(".overlay") && S.pagosAlquiler[0]?.monto === 13000 && r(),
    "guardar el cambio del pago",
  );
  expect((await filas("pagosAlquiler"))[0]).toMatchObject({ monto: 13000, calculado: 14500 });
  expect((await filas("movimientos")).find((m) => m.id === pg.id)).toMatchObject({
    monto: 13000,
    detalle: "Recibo 45",
  });
  // Borrar.
  await hastaQue(() => $('[data-act=mov-edit][data-id="' + pg.id + '"]'), "redibujar Cuentas");
  tocar('[data-act=mov-edit][data-id="' + pg.id + '"]');
  await hastaQue(hojaAbierta, "abrir la hoja del pago");
  tocar('.sheet [data-x="del"]');
  await hastaQue(() => document.querySelectorAll(".overlay").length === 2, "abrir la pregunta");
  expect(document.body.textContent).toContain(
    "¿Borrar este pago de alquiler? Se borra su gasto y el período vuelve a pendiente.",
  );
  const r2 = marcaDibujo();
  await confirmar(() => !$(".overlay") && S.pagosAlquiler.length === 0 && r2(), "borrar el pago");
  expect(await filas("pagosAlquiler")).toEqual([]);
  expect((await filas("movimientos")).find((m) => m.id === pg.id)).toBeUndefined();
  await ir("pendientes");
  expect($("[data-act=alq-pagar]")).not.toBeNull();
});

test("si el historial cambió después de pagar, Cuentas dice cuánto daría hoy sin cambiar nada", async () => {
  await configurar({ tarifa: "15000", dia: 31, modo: "prorrateo", desde: "2026-11-01" });
  await ir("pendientes");
  await pagarElVencido();
  await ir("cuentas");
  expect($(".aviso-daria")).toBeNull();
  // Se corrige la entrada de Lucera al 16 nov: 14 días → 15 000 × 14 / 30 = ₡7000.
  const e3 = S.events.find((e) => e.id === "e3")!;
  e3.fecha = "2026-11-16";
  await put("events", e3);
  await ir("cuentas");
  expect(texto(".aviso-daria")).toBe("Con el historial de hoy daría ₡7 000 (pagaste ₡14 500).");
  expect($(".aviso-daria .solo-lector")!.textContent).toBe("7000 colones");
  expect((await filas("pagosAlquiler"))[0].monto).toBe(14500);
});

test("un «desde» viejo con varios pagos vencidos ofrece «Pagos al día hasta» ya puesto; el segundo Guardar guarda", async () => {
  await configurar({ tarifa: "15000", dia: 31, modo: "prorrateo", desde: "2026-06-01" });
  // No guardó: ofrece la fecha del último vencido (30 nov) y lo explica.
  expect(location.hash).toBe("#potrero-" + NORTE);
  expect($<HTMLInputElement>("#p-aldia")!.value).toBe("2026-11-30");
  expect(texto("#p-aldia-error")).toContain("ya vencieron 6 pagos");
  expect((await filas("potreros")).find((p) => p.id === NORTE)!.tipo).toBe("propio");
  $<HTMLFormElement>("#fp")!.requestSubmit();
  await hastaQue(() => dibujada("#potreros"), "guardar con «Pagos al día hasta»");
  expect((await filas("potreros")).find((p) => p.id === NORTE)).toMatchObject({
    tipo: "alquilado",
    alDiaHasta: "2026-11-30",
  });
  await ir("pendientes");
  expect(document.querySelectorAll(".pago-alq")).toHaveLength(1); // solo el del 31 dic
});

test("con muchos vencidos, Pendientes muestra los 3 más viejos y «y N más»", async () => {
  await configurar({ tarifa: "15000", dia: 31, modo: "prorrateo", desde: "2026-06-01" });
  // Borra la fecha ofrecida: no los pagó fuera de la app.
  $<HTMLInputElement>("#p-aldia")!.value = "";
  $<HTMLFormElement>("#fp")!.requestSubmit();
  await hastaQue(() => dibujada("#potreros"), "guardar sin «Pagos al día hasta»");
  await ir("pendientes");
  // 6 vencidos (30 jun … 30 nov) + el próximo: se ven 3 vencidos, «y 3 más» y el próximo.
  expect(document.querySelectorAll(".pago-alq")).toHaveLength(4);
  expect(texto("[data-act=alq-mas]")).toBe("y 3 pagos vencidos más de Potrero norte");
  expect(texto('#tabs a[href="#pendientes"] .solo-lector')).toContain(", 6 pagos de alquiler");
  tocar("[data-act=alq-mas]");
  await hastaQue(
    () => document.querySelectorAll(".pago-alq").length > 4,
    "mostrar todos los vencidos",
  );
  expect(document.querySelectorAll(".pago-alq")).toHaveLength(7);
});

test("con pagos: no se borra ni se une (dice por qué y qué hacer), y no vuelve a ser propio", async () => {
  await configurar({ tarifa: "15000", dia: 31, modo: "prorrateo", desde: "2026-11-01" });
  await ir("pendientes");
  await pagarElVencido();
  await ir("potrero-" + NORTE);
  expect($("[data-act=pot-borrar]")).toBeNull();
  expect($("[data-act=pot-unir]")).toBeNull();
  expect(texto(".acciones-potrero")).toContain(CON_PAGOS_BORRAR);
  expect(CON_PAGOS_BORRAR).toBe("Tiene pagos registrados: archívalo en vez de borrarlo.");
  // Sus pagos se ven en la pantalla del potrero.
  expect(document.querySelectorAll("[data-act=pago-edit]")).toHaveLength(1);
  // Volver a propio: error en el campo, con el porqué.
  const propio = $<HTMLInputElement>('input[name="tipo"][value="propio"]')!;
  propio.checked = true;
  propio.dispatchEvent(new Event("change", { bubbles: true }));
  $<HTMLFormElement>("#fp")!.requestSubmit();
  await hastaQue(errorVisible, "marcar el error de volver a propio");
  expect(texto("#p-tipo-error")).toBe(CON_PAGOS_PROPIO);
  expect(document.activeElement).toBe(propio);
  expect($("#p-tipo")!.getAttribute("aria-describedby")).toBe("p-tipo-error");
  expect((await filas("potreros")).find((p) => p.id === NORTE)!.tipo).toBe("alquilado");
});

test("archivar un potrero con pagos vencidos avisa antes que dejan de salir en Pendientes", async () => {
  await configurar({ tarifa: "15000", dia: 31, modo: "prorrateo", desde: "2026-11-01" });
  // Lucera sale a «Sin potrero» para poder archivarlo.
  const a1 = S.animals.find((a) => a.id === "a1")!;
  a1.potreroId = "";
  await put("animals", a1);
  await ir("potrero-" + NORTE);
  tocar("[data-act=pot-archivar]");
  await hastaQue(hojaAbierta, "abrir la pregunta de archivar");
  expect(visible(document.body)).toContain(
    "Tiene 1 pago vencido (₡14 500): al archivarlo dejan de salir en Pendientes. ¿Archivar de todos modos?",
  );
  const r = marcaDibujo();
  await confirmar(
    () => S.potreros.find((p) => p.id === NORTE)!.archivado && r(),
    "archivar el potrero",
  );
  expect((await filas("potreros")).find((p) => p.id === NORTE)!.archivado).toBe(true);
  await ir("pendientes");
  expect($(".pago-alq")).toBeNull();
});

test("errores del formulario del alquiler: tarifa, desde y hasta, cada uno en su campo", async () => {
  await configurar({ tarifa: "", dia: 31, modo: "prorrateo", desde: "" });
  expect(texto("#p-tarifa-error")).toBe("Escribe la tarifa.");
  expect($("#p-tarifa")!.getAttribute("aria-describedby")).toBe("p-tarifa-error");
  await configurar({ tarifa: "1500,50", dia: 31, modo: "prorrateo", desde: "" });
  expect(texto("#p-tarifa-error")).toMatch(/céntimos/i);
  await configurar({ tarifa: "100.000.001", dia: 31, modo: "prorrateo", desde: "" });
  expect(texto("#p-tarifa-error")).toBe(
    "La tarifa es demasiado grande (el máximo es ₡100 000 000).",
  );
  await configurar({ tarifa: "1000", dia: 31, modo: "prorrateo", desde: "" });
  expect(texto("#p-desde-error")).toBe("Elige desde cuándo lo alquilas.");
  await configurar({ tarifa: "1000", dia: 31, modo: "prorrateo", desde: "1999-12-31" });
  expect(texto("#p-desde-error")).toBe("Elige una fecha del año 2000 en adelante.");
  await configurar({
    tarifa: "1000",
    dia: 31,
    modo: "prorrateo",
    desde: "2026-11-01",
    hasta: "2026-10-01",
  });
  expect(texto("#p-hasta-error")).toBe("«Hasta» no puede ser antes de «Alquilado desde».");
  expect((await filas("potreros")).find((p) => p.id === NORTE)!.tipo).toBe("propio");
});
