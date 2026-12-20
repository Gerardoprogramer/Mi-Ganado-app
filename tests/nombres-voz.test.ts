// @vitest-environment jsdom
// Lo que VoiceOver lee de cada control: nombres claros, estado de filtros y pestañas, números con
// contexto, íconos callados.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { montarApp, ir } from "./a11y-entorno";
import { fijarDia, hastaQue } from "./helpers";
import { progresoHTML, montarProgreso } from "../src/ui/progreso";
import INDEX from "../index.html?raw";

// Los recordatorios del ejemplo tienen fechas fijas (r1 vence el 20 dic 2026): con el reloj real,
// el conteo y los grupos de Pendientes cambiaban solos ese día. El 15 dic, r3 y r4 están vencidos
// y r1 cae en «Próximos 7 días».
beforeEach(async () => {
  fijarDia(2026, 12, 15);
  await montarApp();
});
afterEach(() => vi.useRealTimers());
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
/** Nombre accesible sencillo: aria-label, o el texto (con lo solo-lector incluido). */
const nombre = (el: HTMLElement) =>
  el.getAttribute("aria-label") ?? el.textContent.replace(/\s+/g, " ").trim();

test("la página está en español de Costa Rica y las pestañas son navegación con nombre", () => {
  expect(INDEX).toContain('<html lang="es-CR">');
  expect(INDEX).toContain('<nav id="tabs" class="tabs" aria-label="Secciones" hidden>');
});

test("el buscador tiene etiqueta (no solo el texto de ejemplo)", async () => {
  await ir("");
  expect(document.querySelector<HTMLLabelElement>('label[for="q"]')!.textContent).toBe(
    "Buscar animal",
  );
});

test("los filtros dicen cuál está puesto", async () => {
  await ir("");
  expect($("[data-v=finca][data-act=estado]").getAttribute("aria-pressed")).toBe("true");
  expect($("[data-v=todos][data-act=estado]").getAttribute("aria-pressed")).toBe("false");
  expect($(".chips").getAttribute("aria-label")).toBe("Filtrar");
});

test("la insignia de la lista y el punto de Pendientes dicen qué cuentan", async () => {
  await ir("");
  expect(nombre($(".badge"))).toBe("2 recordatorios pendientes, con alguno para hoy o vencido");
  expect(nombre($(".tabs .dot"))).toBe("1 para hoy o vencido");
  expect($('.tabs a[href="#"]').getAttribute("aria-current")).toBe("page");
  expect($('.tabs a[href="#pendientes"]').hasAttribute("aria-current")).toBe(false);
});

test("el círculo de un recordatorio dice qué hace y con cuál", async () => {
  await ir("animal-a1");
  const nombres = [...document.querySelectorAll<HTMLElement>("[data-act=rem-toggle]")].map(nombre);
  expect(nombres).toContain("Marcar como hecho: Vacuna contra aftosa");
  expect(nombres.some((n) => n.startsWith("Marcar como pendiente: "))).toBe(true);
});

test("portada, fotos y botón de volver tienen nombre", async () => {
  await ir("animal-a1");
  expect(nombre($(".hero"))).toMatch(/^Ver fotos: Arete 1234, 30 nov 2026/);
  expect([...document.querySelectorAll<HTMLElement>(".grid button")].map(nombre)).toEqual([
    "Foto del 30 nov 2026",
    "Foto del 10 ene 2025",
  ]);
  await ir("animal-zzz");
  expect(nombre($(".back"))).toBe("Volver");
});

test("los íconos no se leen", async () => {
  await ir("animal-a1");
  const svgs = [...document.querySelectorAll("svg")];
  expect(svgs.length).toBeGreaterThan(3);
  for (const s of svgs) expect(s.getAttribute("aria-hidden")).toBe("true");
});

test("Pendientes: los grupos son títulos (VoiceOver salta entre ellos)", async () => {
  await ir("pendientes");
  expect([...document.querySelectorAll("h2.grp")].map((h) => h.textContent)).toEqual([
    "Vencidos",
    "Próximos 7 días",
  ]);
});

test("visor: cada foto tiene nombre, el contador dice «1 de 2» y el pie se anuncia", async () => {
  await ir("animal-a1");
  $(".hero").click();
  await hastaQue(
    () => document.querySelectorAll(".lb-slide img").length === 2,
    "abrir el visor con las fotos",
  );
  expect([...document.querySelectorAll(".lb-slide img")].map((i) => i.getAttribute("alt"))).toEqual(
    ["Foto del 10 ene 2025", "Foto del 30 nov 2026"],
  );
  expect($("#lbn").textContent).toBe("2 de 2");
  expect($("#lbc").getAttribute("aria-live")).toBe("polite");
  expect(nombre($('[data-lb="del"]'))).toBe("Borrar esta foto");
});

test("la barra de progreso tiene nombre", () => {
  expect(progresoHTML("Preparando respaldo")).toContain('aria-label="Preparando respaldo"');
});

test("el avance del respaldo se anuncia cada 25 %, no con cada foto", async () => {
  const el = document.createElement("div"),
    v = $("#avisos"),
    dichos: string[] = [];
  const p = montarProgreso(el, "Preparando respaldo");
  for (let h = 0; h <= 100; h++) {
    p.avance("Fotos", h, 100);
    await new Promise((r) => setTimeout(r, 70));
    if (v.textContent && dichos.at(-1) !== v.textContent) dichos.push(v.textContent);
  }
  p.terminar();
  expect(dichos).toEqual([
    "Fotos: 0 de 100 (0 %)",
    "Fotos: 25 de 100 (25 %)",
    "Fotos: 50 de 100 (50 %)",
    "Fotos: 75 de 100 (75 %)",
    "Fotos: 100 de 100 (100 %)",
  ]);
}, 20000);
