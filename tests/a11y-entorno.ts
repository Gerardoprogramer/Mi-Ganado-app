// Entorno para las pruebas de accesibilidad con axe-core: la app de verdad (router, acciones, hojas)
// dentro de jsdom, con los datos de tests/fixtures/respaldo-v1.json y las cuentas de ejemplo en memoria.
// Los archivos que lo usan empiezan con `// @vitest-environment jsdom`.
import axe from "axe-core";
import { vi } from "vitest";
import INDEX from "../index.html?raw";
import FIXTURE from "./fixtures/respaldo-v1.json";
import { S, ui } from "../src/state";
import { baseNueva } from "./helpers";
import { put, clear } from "../src/db/idb";
import { desdeTexto } from "../src/model/potreros";
import type { AnimalConTexto, EventoConTexto, Foto, Recordatorio } from "../src/model/types";
import { CATEGORIAS_EJEMPLO, MOVIMIENTOS_EJEMPLO } from "./cuentas-ejemplo";
import {
  animalesConVentas,
  COMPRAS_EJEMPLO,
  INGRESOS_VENTA,
  VENTAS_EJEMPLO,
} from "./ventas-ejemplo";
import {
  EVENTOS_ALQUILER,
  GASTOS_ALQUILER,
  PAGOS_EJEMPLO,
  potrerosConAlquiler,
} from "./alquiler-ejemplo";

let listo = false;
/** El hash con que se dibujó la pantalla por última vez (por cambio de hash o por requestRender). */
let dibujadaEn: string | null = null;
/** Cuántas veces se dibujó la pantalla. */
let dibujos = 0;
/**
 * Marca para esperar que la pantalla se vuelva a dibujar después de una acción. Las acciones
 * terminan con recargarDatos() y después requestRender o go: el redibujo dice que la recarga
 * terminó. Mirar S no basta: loadAll() asigna tabla por tabla, con un await entre cada una.
 */
export const marcaDibujo = () => {
  const n = dibujos;
  return () => dibujos > n;
};
/**
 * La pantalla de `hash` ya está dibujada: no basta que el hash cambie, el router la dibuja con el
 * evento hashchange. Señal solo de las pruebas: un oyente registrado después del router y un
 * envoltorio de render que cuenta; la app hace lo mismo que siempre.
 */
export const dibujada = (hash: string) => location.hash === hash && dibujadaEn === hash;
/** Hay un error a la vista bajo algún campo de la pantalla. */
export const errorEnCampo = () => document.querySelector("#app .error-campo:not([hidden])");
/** Arma el esqueleto de index.html, los listeners y el router una sola vez, con los datos de ejemplo. */
export async function montarApp() {
  if (!listo) {
    // Lo que jsdom no trae.
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    URL.createObjectURL = () => "blob:prueba";
    URL.revokeObjectURL = () => {};
    Element.prototype.scrollTo = function () {};
    window.scrollTo = () => {};
    const cuerpo = /<body>([\s\S]*)<\/body>/
      .exec(INDEX)![1]
      .replace(/<script[\s\S]*?<\/script>/g, "");
    document.documentElement.lang = /<html lang="([^"]+)"/.exec(INDEX)![1];
    document.title = /<title>([^<]+)<\/title>/.exec(INDEX)![1];
    document.body.innerHTML = cuerpo;
    await baseNueva();
    const { initActions } = await import("../src/actions");
    const { initRouter, startRouter } = await import("../src/router");
    initActions();
    initRouter();
    const { render } = await import("../src/router");
    const { onRender } = await import("../src/state");
    onRender((keep) => {
      render(keep);
      dibujadaEn = location.hash;
      dibujos++;
    });
    window.addEventListener("hashchange", () => {
      dibujadaEn = location.hash;
      dibujos++;
    });
    startRouter();
    dibujadaEn = location.hash;
    listo = true;
  }
  await cargarEjemplo();
}

/** Pone en la base y en S los datos del respaldo de ejemplo (las fotos con una miniatura cualquiera). */
export async function cargarEjemplo() {
  const f = FIXTURE as unknown as {
    animals: AnimalConTexto[];
    events: EventoConTexto[];
    reminders: Recordatorio[];
    photos: (Omit<Foto, "thumb"> & { data: string })[];
  };
  // El fixture es un respaldo v1 (potrero como texto): pasa a potreros como al restaurarlo.
  const d = desdeTexto(structuredClone(f.animals), structuredClone(f.events));
  S.potreros = d.potreros.map((p) => ({ ...p, archivado: false }));
  S.animals = d.animals.map((a) => ({ ...a, origen: "" }));
  S.events = d.events;
  S.reminders = structuredClone(f.reminders);
  S.photos = f.photos.map(({ data: _, ...p }) => ({
    ...p,
    thumb: new Blob(["x"], { type: "image/jpeg" }),
  }));
  S.categorias = structuredClone(CATEGORIAS_EJEMPLO);
  S.movimientos = structuredClone(MOVIMIENTOS_EJEMPLO);
  S.ventas = [];
  S.pagosAlquiler = [];
  ui.alqTodos.clear();
  S.lastBackup = null;
  S.ultimoLote = null;
  for (const t of [
    "animals",
    "events",
    "reminders",
    "photos",
    "full",
    "potreros",
    "categorias",
    "movimientos",
    "ventas",
    "pagosAlquiler",
    "meta",
  ] as const)
    await clear(t);
  for (const c of S.categorias) await put("categorias", c);
  for (const m of S.movimientos) await put("movimientos", m);
  for (const p of S.potreros) await put("potreros", p);
  for (const a of S.animals) await put("animals", a);
  for (const e of S.events) await put("events", e);
  for (const r of S.reminders) await put("reminders", r);
  for (const p of S.photos) await put("photos", p);
  // Las cuentas de ejemplo son de noviembre y diciembre de 2026: un rango fijo, que no dependa de hoy.
  Object.assign(ui, {
    q: "",
    estado: "finca",
    potrero: "",
    periodo: { tipo: "rango", desde: "2026-11-01", hasta: "2026-12-31" },
    venta: null,
    registrar: null,
  });
}

/**
 * Suma las compras y ventas de ejemplo (tests/ventas-ejemplo.ts): a1 comprada y vendida con a4 (nueva)
 * en la venta «venta1»; a3 nacida en finca. En la base y en S.
 */
export async function conVentasEjemplo() {
  S.animals = animalesConVentas(S.animals);
  S.movimientos = [
    ...S.movimientos,
    ...structuredClone(COMPRAS_EJEMPLO),
    ...structuredClone(INGRESOS_VENTA),
  ];
  S.ventas = structuredClone(VENTAS_EJEMPLO);
  for (const a of S.animals) await put("animals", a);
  for (const m of S.movimientos) await put("movimientos", m);
  for (const v of S.ventas) await put("ventas", v);
}

/**
 * Suma los alquileres de ejemplo (tests/alquiler-ejemplo.ts): «Potrero norte» alquilado por días con
 * un pago, «Finca <i>La Loma</i>» archivado por cabezas con otro, y Pinta que entra y sale a «Sin
 * potrero». En la base y en S.
 */
export async function conAlquilerEjemplo() {
  S.potreros = potrerosConAlquiler(S.potreros);
  S.events = [...S.events, ...structuredClone(EVENTOS_ALQUILER)];
  S.pagosAlquiler = structuredClone(PAGOS_EJEMPLO);
  S.movimientos = [...S.movimientos, ...structuredClone(GASTOS_ALQUILER)];
  for (const p of S.potreros) await put("potreros", p);
  for (const e of S.events) await put("events", e);
  for (const pg of S.pagosAlquiler) await put("pagosAlquiler", pg);
  for (const m of S.movimientos) await put("movimientos", m);
}

/** Cierra hojas y visor que hayan quedado abiertos y va a `hash`. */
export async function ir(hash: string) {
  const { cerrarHojas } = await import("../src/ui/sheet");
  const { cerrarVisor } = await import("../src/ui/lightbox");
  cerrarHojas();
  cerrarVisor();
  // jsdom avisa el cambio de hash solo si el hash cambia; si es el mismo, se avisa a mano (como volver a entrar).
  if (location.hash.slice(1) === hash) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else {
    const listo = new Promise((r) => window.addEventListener("hashchange", r, { once: true }));
    location.hash = hash;
    await listo;
  }
  await new Promise((r) => setTimeout(r, 0));
}

/** Toca un elemento como lo haría el dedo (click que sube por el documento). */
export function tocar(sel: string, dentro: ParentNode = document) {
  const el = dentro.querySelector<HTMLElement>(sel);
  if (!el) throw new Error("No está: " + sel);
  el.click();
  return el;
}

/** Espera a que terminen las promesas pendientes (hojas que se abren tras un await). */
export const tanda = () => new Promise((r) => setTimeout(r, 0));

/**
 * Fallas de axe (WCAG 2.0, 2.1 y 2.2, niveles A y AA) en el documento, como texto legible.
 * El contraste y el tamaño de toque necesitan un navegador que dibuje: se miden en
 * tests/contraste.test.ts y tests/estilos.test.ts.
 */
export async function fallasAxe(raiz: Element | Document = document) {
  const r = await axe.run(raiz as Element, {
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"],
    },
    rules: { "color-contrast": { enabled: false }, "target-size": { enabled: false } },
    resultTypes: ["violations"],
  });
  return r.violations.flatMap((v) =>
    v.nodes.map(
      (n) => v.id + ": " + n.target.join(" ") + " — " + n.failureSummary?.split("\n")[1]?.trim(),
    ),
  );
}

/**
 * Sin cuentas en el celular: para las pruebas de restaurar de antes de las cuentas, que restauran un
 * respaldo v1 o v2 y no esperan el aviso «Este respaldo es de antes de las cuentas».
 */
export async function sinCuentas() {
  S.categorias = [];
  S.movimientos = [];
  S.ventas = [];
  await clear("categorias");
  await clear("movimientos");
  await clear("ventas");
}
