// @vitest-environment jsdom
// Compra y venta con la app de verdad en jsdom: el precio y la fecha de compra en el formulario (se
// crea, cambia, se mueve, se borra con confirmación), el estado fijo de un animal vendido en una
// venta, la ficha con la ganancia o «Sin precio de compra», la venta de 3 animales paso a paso
// («Aplicar a todos» sin pisar lo escrito, el peso sugerido, Enter al siguiente campo, errores
// debajo de cada campo), guardar, verla en Cuentas, borrarla, y salir a medias con pregunta.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { conVentasEjemplo, dibujada, errorEnCampo, ir, montarApp, tocar } from "./a11y-entorno";
import { cerrarHojas } from "../src/ui/sheet";
import { S, ui, loadAll } from "../src/state";
import { put } from "../src/db/idb";
import { today } from "../src/lib/dates";
import { fijarDia, filas, hastaQue } from "./helpers";
import { ERROR_CENTIMOS } from "../src/model/cuentas";
import { ERROR_MILES_PESO, gastoDeCompra } from "../src/model/ventas";
import type { Animal } from "../src/model/types";

beforeAll(montarApp);
// «Hoy» fijo: la prueba compara con today() y no depende del reloj real (ni de la medianoche).
beforeEach(() => {
  fijarDia(2026, 12, 15);
});
afterEach(() => vi.useRealTimers());
beforeEach(montarApp);
afterEach(() => {
  ui.venta = null;
  cerrarHojas();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const ultimaHoja = () => {
  const hs = document.querySelectorAll(".overlay");
  return hs[hs.length - 1] as HTMLElement | undefined;
};
/** Responde la pregunta de arriba y espera a que pase `listo`. */
const confirmar = async (si: boolean, listo: () => unknown, que: string) => {
  (ultimaHoja()!.querySelector(si ? '[data-x="y"]' : '[data-x="n"]') as HTMLElement).click();
  await hastaQue(listo, que);
};
/** Hay una hoja abierta (una pregunta o un aviso). */
const conHoja = (que: string) => hastaQue(ultimaHoja, que);
/** La venta está en el paso `n` (ya dibujado) o marcó un error. */
const enPaso = (n: number) =>
  hastaQue(
    () => $(".top .sub")?.textContent?.startsWith("Paso " + n + " de 3") || errorEnCampo(),
    "ir al paso " + n + " (o un error)",
  );
const escribir = (sel: string, v: string, ev: "input" | "change" = "input") => {
  const i = $<HTMLInputElement>(sel)!;
  i.value = v;
  i.dispatchEvent(new Event(ev, { bubbles: true }));
  return i;
};
/** Guarda el formulario de a1: termina en la ficha ya dibujada, con un error en un campo o con una pregunta. */
const guardarFormulario = async () => {
  $<HTMLFormElement>("#fa")!.requestSubmit();
  await hastaQue(
    () => dibujada("#animal-a1") || errorEnCampo() || ultimaHoja(),
    "guardar el animal (ficha, error o pregunta)",
  );
};
const animal = (id: string, arete: string): Animal => ({
  ...S.animals[0],
  id,
  arete,
  nombre: "",
  portadaId: null,
  potreroId: "",
  estado: "finca",
  estadoFecha: "",
  estadoNota: "",
  origen: "",
});
/** Tres animales más en finca (a1 ya lo está): 501, 502 y 503. */
async function masAnimales() {
  for (const [id, arete] of [
    ["b1", "501"],
    ["b2", "502"],
    ["b3", "503"],
  ])
    await put("animals", animal(id, arete));
  await loadAll();
}

test("formulario: comprado con precio y fecha crea el gasto compra_<id>; nacido en finca no", async () => {
  await ir("editar-a1");
  expect($("#compra")!.hidden).toBe(true);
  escribir("#f-origen", "comprado", "change");
  expect($("#compra")!.hidden).toBe(false);
  expect($<HTMLInputElement>("#f-fcompra")!.value).toBe(today());
  escribir("#f-precio", "₡350.000");
  escribir("#f-fcompra", "2025-06-01");
  await guardarFormulario();
  expect(location.hash).toBe("#animal-a1");
  const [c] = await filas("movimientos").then((ms) => ms.filter((m) => m.origen === "compra"));
  expect(c).toMatchObject({
    id: "compra_a1",
    monto: 350000,
    fecha: "2025-06-01",
    categoriaId: "fija-compra-animales",
    animalId: "a1",
  });
  expect(S.animals.find((a) => a.id === "a1")!.origen).toBe("comprado");
  // En la ficha: origen y compra, con el monto para el lector.
  expect($(".dl")!.textContent).toContain("OrigenComprado");
  expect($(".compra-venta")!.textContent).toContain("350000 colones");
});

test("formulario: cambiar el precio no cambia la fecha; cambiar la fecha mueve el gasto; vaciarlo lo borra", async () => {
  await put("movimientos", gastoDeCompra("a1", 350000, "2025-06-01", 5));
  await put("animals", { ...S.animals.find((a) => a.id === "a1")!, origen: "comprado" });
  await loadAll();
  await ir("editar-a1");
  expect($<HTMLInputElement>("#f-precio")!.value).toBe("350000");
  expect($<HTMLInputElement>("#f-fcompra")!.value).toBe("2025-06-01");
  escribir("#f-precio", "360000");
  await guardarFormulario();
  expect((await filas("movimientos")).find((m) => m.id === "compra_a1")).toMatchObject({
    monto: 360000,
    fecha: "2025-06-01",
    creado: 5,
  });
  await ir("editar-a1");
  escribir("#f-fcompra", "2025-07-15");
  await guardarFormulario();
  expect((await filas("movimientos")).find((m) => m.id === "compra_a1")!.fecha).toBe("2025-07-15");
  await ir("editar-a1");
  escribir("#f-precio", "");
  await guardarFormulario();
  expect((await filas("movimientos")).find((m) => m.id === "compra_a1")).toBeUndefined();
});

test("formulario: precio con céntimos da el error debajo del campo y no guarda nada", async () => {
  await ir("editar-a1");
  escribir("#f-origen", "comprado", "change");
  const p = escribir("#f-precio", "1500,50");
  await guardarFormulario();
  expect(location.hash).toBe("#editar-a1");
  expect($("#f-precio-error")!.textContent).toBe(ERROR_CENTIMOS);
  expect(p.getAttribute("aria-invalid")).toBe("true");
  expect(p.getAttribute("aria-describedby")).toBe("f-precio-error");
  expect((await filas("movimientos")).some((m) => m.origen === "compra")).toBe(false);
  // Al escribir otra vez, el error se va.
  escribir("#f-precio", "1500");
  expect($("#f-precio-error")!.hidden).toBe(true);
  expect(p.hasAttribute("aria-invalid")).toBe(false);
});

test("formulario: pasar de comprado a nacido pide confirmación «Se borra el precio de compra ₡X»", async () => {
  await put("movimientos", gastoDeCompra("a1", 350000, "2025-06-01", 5));
  await put("animals", { ...S.animals.find((a) => a.id === "a1")!, origen: "comprado" });
  await loadAll();
  await ir("editar-a1");
  escribir("#f-origen", "nacido", "change");
  expect($("#compra")!.hidden).toBe(true);
  $<HTMLFormElement>("#fa")!.requestSubmit();
  await conHoja("preguntar si se borra el precio de compra");
  expect(ultimaHoja()!.textContent).toContain(
    "Se borra el precio de compra ₡350\u00a0000. ¿Guardar de todos modos?",
  );
  await confirmar(false, () => !ultimaHoja(), "cerrar la pregunta");
  expect(location.hash).toBe("#editar-a1");
  expect((await filas("movimientos")).some((m) => m.id === "compra_a1")).toBe(true);
  $<HTMLFormElement>("#fa")!.requestSubmit();
  await conHoja("volver a preguntar");
  await confirmar(true, () => dibujada("#animal-a1"), "guardar y abrir la ficha");
  expect(location.hash).toBe("#animal-a1");
  expect((await filas("movimientos")).some((m) => m.id === "compra_a1")).toBe(false);
  expect(S.animals.find((a) => a.id === "a1")!.origen).toBe("nacido");
});

test("animal vendido en una venta: el formulario no deja cambiar el estado; guardar lo deja vendido", async () => {
  await conVentasEjemplo();
  await ir("editar-a1");
  expect($("#f-est")).toBeNull();
  expect($("#f-venta")!.textContent).toBe(
    "Vendido en la venta del " +
      new Date(2026, 11, 10).toLocaleDateString("es-CR", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }) +
      ". Para devolverlo a la finca, borra la venta.",
  );
  expect($('a[href="#ver-venta-venta1"]')).not.toBeNull();
  escribir("#f-nombre", "Lucera II");
  await guardarFormulario();
  expect((await filas("animals")).find((a) => a.id === "a1")).toMatchObject({
    nombre: "Lucera II",
    estado: "vendido",
    estadoFecha: "2026-12-10",
  });
});

test("ficha: ganancia del animal comprado, «Sin precio de compra» del nacido, y sin «Vender» si ya se vendió", async () => {
  await conVentasEjemplo();
  await ir("animal-a1");
  const cv = $(".compra-venta")!;
  // 549 788 − 350 000 = 199 788
  expect(cv.textContent).toContain("Ganancia de 199788 colones");
  expect(cv.textContent).toContain("452,5 kilos a 1215 colones por kilo");
  expect($(".vender")).toBeNull();
  await ir("animal-a4");
  expect($(".compra-venta")!.textContent).toContain("Sin precio de compra");
  expect($(".compra-venta")!.textContent).not.toContain("₡0");
  await ir("animal-a3"); // muerta, sin compra ni venta
  expect($(".compra-venta")).toBeNull();
  expect($(".vender")).toBeNull();
});

test("un animal en una venta no se elimina: avisa que primero se borre la venta", async () => {
  await conVentasEjemplo();
  await ir("animal-a1");
  tocar('[data-act="del-animal"]');
  await conHoja("avisar que hay que borrar la venta");
  expect(ultimaHoja()!.textContent).toContain("Para eliminarlo, borra primero la venta.");
  expect((await filas("animals")).some((a) => a.id === "a1")).toBe(true);
});

test("eliminar un animal con precio de compra lo avisa en la confirmación", async () => {
  await put("movimientos", gastoDeCompra("a1", 350000, "2025-06-01", 5));
  await loadAll();
  await ir("animal-a1");
  tocar('[data-act="del-animal"]');
  await conHoja("preguntar antes de eliminar");
  expect(ultimaHoja()!.textContent).toContain(
    "También se borra su precio de compra (₡350\u00a0000).",
  );
  // Termina con recargarDatos() y go(""): hasta que la lista está dibujada (mirar S no basta:
  // loadAll asigna tabla por tabla, y la recarga a medias pisaba S en la prueba siguiente).
  await confirmar(true, () => dibujada(""), "eliminar el animal y volver a la lista");
  expect((await filas("movimientos")).some((m) => m.id === "compra_a1")).toBe(false);
});

test("venta de 3 animales: elegir con búsqueda, aplicar a todos sin pisar, peso sugerido, revisar, guardar", async () => {
  await masAnimales();
  await ir("cuentas");
  tocar('a.vender[href="#venta"]');
  await ir("venta");
  expect($(".top .sub")!.textContent).toBe("Paso 1 de 3: Elegir animales");
  // Solo los de la finca: a1 y los tres nuevos (a2 vendida y a3 muerta no salen).
  expect(document.querySelectorAll(".v-elegir").length).toBe(4);
  escribir("#v-q", "50");
  expect([...document.querySelectorAll(".lista-elegir .tp")].map((e) => e.textContent)).toEqual([
    "Arete 501",
    "Arete 502",
    "Arete 503",
  ]);
  for (const id of ["b1", "b2"]) {
    const c = $<HTMLInputElement>('.v-elegir[data-id="' + id + '"]')!;
    c.checked = true;
    c.dispatchEvent(new Event("change", { bubbles: true }));
  }
  escribir("#v-q", "1234");
  const c = $<HTMLInputElement>('.v-elegir[data-id="a1"]')!;
  c.checked = true;
  c.dispatchEvent(new Event("change", { bubbles: true }));
  expect($("#v-cuenta")!.textContent).toBe("3 animales elegidos");
  tocar('[data-act="venta-paso"][data-v="2"]');
  await enPaso(2);
  expect($(".top .sub")!.textContent).toBe("Paso 2 de 3: Pesos y precios");
  // El de b2 se escribe a mano antes de aplicar el general.
  escribir("#v-precio-b2", "1300");
  escribir("#v-general", "1200");
  tocar('[data-act="venta-aplicar"]');
  expect($<HTMLInputElement>("#v-precio-b1")!.value).toBe("1200");
  expect($<HTMLInputElement>("#v-precio-b2")!.value).toBe("1300");
  expect($<HTMLInputElement>("#v-precio-a1")!.value).toBe("1200");
  // a1 tiene un peso registrado (312,5 kg): se ofrece, y no se pone solo.
  expect($<HTMLInputElement>("#v-peso-a1")!.value).toBe("");
  expect($('[data-act="venta-usar-peso"][data-id="a1"]')!.getAttribute("aria-label")).toBe(
    "Usar 312,5 kilos",
  );
  tocar('[data-act="venta-usar-peso"][data-id="a1"]');
  expect($<HTMLInputElement>("#v-peso-a1")!.value).toBe("312,5");
  expect(document.activeElement!.id).toBe("v-precio-a1");
  escribir("#v-peso-b1", "400.5");
  escribir("#v-peso-b2", "380");
  // Total de cada animal al escribir: 400,5 × 1200 = 480 600.
  expect($("#v-total-b1")!.textContent).toContain("480600 colones");
  tocar('[data-act="venta-paso"][data-v="3"]');
  await enPaso(3);
  expect($(".top .sub")!.textContent).toBe("Paso 3 de 3: Revisar y guardar");
  // 312,5 × 1200 = 375 000; 400,5 × 1200 = 480 600; 380 × 1300 = 494 000.
  expect($(".lista-revisar .total")!.textContent).toContain("1349600 colones");
  expect($<HTMLInputElement>("#v-fecha")!.value).toBe(today());
  escribir("#v-fecha", "2026-03-09");
  escribir("#v-comprador", "Don Juan");
  escribir("#v-notas", "Pagó al contado");
  tocar('[data-act="venta-guardar"]');
  await hastaQue(
    () => location.hash.startsWith("#ver-venta-") && dibujada(location.hash),
    "guardar y abrir la venta",
  );
  const [v] = await filas("ventas");
  expect(location.hash).toBe("#ver-venta-" + v.id);
  expect(v).toMatchObject({ fecha: "2026-03-09", comprador: "Don Juan", total: 1349600 });
  expect(v.lineas.map((l) => [l.animalId, l.pesoDecimas, l.precioKilo, l.monto])).toEqual([
    ["b1", 4005, 1200, 480600],
    ["b2", 3800, 1300, 494000],
    ["a1", 3125, 1200, 375000],
  ]);
  for (const id of ["b1", "b2", "a1"])
    expect((await filas("animals")).find((a) => a.id === id)).toMatchObject({
      estado: "vendido",
      estadoFecha: "2026-03-09",
      estadoNota: "Don Juan",
    });
  expect((await filas("movimientos")).find((m) => m.origen === "venta")).toMatchObject({
    monto: 1349600,
    refId: v.id,
    categoriaId: "fija-venta-animales",
  });
  expect(ui.venta).toBeNull();
  // La venta guardada: cada animal con «Sin precio de compra» (ninguno tiene compra).
  expect(document.querySelectorAll(".lista-revisar .sin-compra").length).toBe(3);
  // En Cuentas: la venta con su total; tocarla abre la venta.
  ui.periodo = { tipo: "rango", desde: "2026-03-01", hasta: "2026-03-31" };
  await ir("cuentas");
  const fila = [...document.querySelectorAll<HTMLElement>(".lista-movs .row")].find((r) =>
    r.textContent.includes("Venta de animales"),
  )!;
  expect(fila.textContent).toContain("3 animales · Don Juan");
  expect(fila.textContent).toContain("ingreso de 1349600 colones");
  fila.click();
  await hastaQue(() => dibujada("#ver-venta-" + v.id), "abrir la venta");
  expect(location.hash).toBe("#ver-venta-" + v.id);
  // Borrar la venta: los 3 vuelven a la finca y se va su ingreso.
  tocar('[data-act="venta-borrar"]');
  await conHoja("preguntar antes de borrar la venta");
  expect(ultimaHoja()!.textContent).toContain(
    "¿Borrar esta venta? Los 3 animales vuelven a la finca y se borra su ingreso de ₡1\u00a0349\u00a0600.",
  );
  await confirmar(true, () => dibujada("#cuentas"), "borrar la venta y volver a Cuentas");
  expect(location.hash).toBe("#cuentas");
  expect(await filas("ventas")).toEqual([]);
  for (const id of ["b1", "b2", "a1"])
    expect((await filas("animals")).find((a) => a.id === id)!.estado).toBe("finca");
  expect((await filas("movimientos")).some((m) => m.origen === "venta")).toBe(false);
});

test("paso 1 sin animales y paso 2 con errores: el error sale debajo, con foco en el campo", async () => {
  await ir("venta-a1");
  expect(ui.venta!.paso).toBe(2);
  escribir("#v-peso-a1", "1.200");
  escribir("#v-precio-a1", "1200,5");
  tocar('[data-act="venta-paso"][data-v="3"]');
  await enPaso(3);
  expect(ui.venta!.paso).toBe(2);
  expect($("#v-peso-a1-error")!.textContent).toBe(ERROR_MILES_PESO);
  expect($("#v-precio-a1-error")!.textContent).toBe(ERROR_CENTIMOS);
  expect(document.activeElement!.id).toBe("v-peso-a1");
  // «Aplicar a todos» sin precio general.
  tocar('[data-act="venta-aplicar"]');
  expect($("#v-general-error")!.textContent).toBe("Escribe el precio por kilo.");
  // Volver al paso 1 y quitar el animal: «Siguiente» avisa que falta elegir.
  tocar('[data-act="venta-paso"][data-v="1"]');
  await enPaso(1);
  const c = $<HTMLInputElement>('.v-elegir[data-id="a1"]')!;
  expect(c.checked).toBe(true);
  c.checked = false;
  c.dispatchEvent(new Event("change", { bubbles: true }));
  tocar('[data-act="venta-paso"][data-v="2"]');
  await hastaQue(errorEnCampo, "avisar que falta elegir");
  expect(ui.venta!.paso).toBe(1);
  expect($("#v-error")!.textContent).toBe("Elige al menos un animal.");
});

test("«Siguiente» del teclado lleva del precio general al peso, al precio y al próximo animal", async () => {
  await masAnimales();
  ui.venta = null;
  await ir("venta");
  for (const id of ["b1", "b2"]) {
    const c = $<HTMLInputElement>('.v-elegir[data-id="' + id + '"]')!;
    c.checked = true;
    c.dispatchEvent(new Event("change", { bubbles: true }));
  }
  tocar('[data-act="venta-paso"][data-v="2"]');
  await enPaso(2);
  const orden = ["v-general", "v-peso-b1", "v-precio-b1", "v-peso-b2", "v-precio-b2"];
  $<HTMLInputElement>("#v-general")!.focus();
  for (const sig of orden.slice(1)) {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    expect(document.activeElement!.id).toBe(sig);
  }
  expect($<HTMLInputElement>("#v-peso-b1")!.getAttribute("inputmode")).toBe("decimal");
  expect($<HTMLInputElement>("#v-precio-b1")!.getAttribute("enterkeyhint")).toBe("next");
});

test("salir de una venta a medias pregunta; Cancelar se queda, Salir la descarta", async () => {
  await ir("venta-a1");
  escribir("#v-peso-a1", "300");
  location.hash = "cuentas";
  await conHoja("preguntar si sale sin guardar");
  expect(ultimaHoja()!.textContent).toContain("¿Salir sin guardar la venta?");
  expect(location.hash).toBe("#venta-a1");
  await confirmar(false, () => !ultimaHoja(), "cerrar la pregunta");
  expect(location.hash).toBe("#venta-a1");
  expect(ui.venta!.lineas.a1.peso).toBe("300");
  location.hash = "cuentas";
  await conHoja("volver a preguntar");
  await confirmar(true, () => dibujada("#cuentas"), "salir a Cuentas");
  expect(location.hash).toBe("#cuentas");
  expect(ui.venta).toBeNull();
});

test("salir de una venta sin haber escrito nada no pregunta", async () => {
  await ir("venta");
  location.hash = "cuentas";
  await hastaQue(() => dibujada("#cuentas"), "ir a Cuentas sin preguntar");
  expect(ultimaHoja()).toBeUndefined();
  expect(ui.venta).toBeNull();
});

test("«Vender» desde la ficha solo con animales en finca; uno vendido o que no existe lo dice", async () => {
  await ir("animal-a1");
  expect($<HTMLAnchorElement>(".vender")!.getAttribute("href")).toBe("#venta-a1");
  await ir("venta-a2"); // vendida a mano
  expect($(".empty")!.textContent).toContain("Este animal no está en la finca");
  await ir("venta-zzz");
  expect($(".empty")!.textContent).toContain("Animal no encontrado");
});

test("si un animal deja de estar en la finca mientras se arma la venta, avisa y no cambia nada", async () => {
  await ir("venta-a1");
  escribir("#v-peso-a1", "300");
  escribir("#v-precio-a1", "1000");
  tocar('[data-act="venta-paso"][data-v="3"]');
  await enPaso(3);
  // Otra pantalla (u otra ventana) la marcó muerta.
  await put("animals", { ...S.animals.find((a) => a.id === "a1")!, estado: "muerto" });
  tocar('[data-act="venta-guardar"]');
  await conHoja("avisar que el animal ya no está disponible");
  expect(ultimaHoja()!.textContent).toContain("ya no está en la finca o ya está en otra venta");
  expect(await filas("ventas")).toEqual([]);
  expect(ui.venta).not.toBeNull();
});

test("el gasto de compra en Cuentas abre la ficha del animal", async () => {
  await put("movimientos", gastoDeCompra("a1", 350000, "2026-12-02", 5));
  await loadAll();
  await ir("cuentas");
  const fila = [...document.querySelectorAll<HTMLElement>(".lista-movs .row")].find((r) =>
    r.textContent.includes("Compra de animales"),
  )!;
  expect(fila.textContent).toContain("1234");
  fila.click();
  await hastaQue(() => dibujada("#animal-a1"), "abrir la ficha");
  expect(location.hash).toBe("#animal-a1");
  expect(ultimaHoja()).toBeUndefined();
});
