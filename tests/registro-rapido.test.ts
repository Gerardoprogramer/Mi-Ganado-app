// @vitest-environment jsdom
// Registrar una vacuna con menos toques: detalles usados antes (tocar llena el campo) y atajos de «repetir en».
import { beforeEach, expect, test } from "vitest";
import { ir, montarApp, tocar } from "./a11y-entorno";
import { hastaQue, hojaAbierta } from "./helpers";
import { detallesUsados, REPETIR } from "../src/sheets/event";
import { S } from "../src/state";
import type { Evento } from "../src/model/types";

const ev = (id: string, tipo: string, fecha: string, detalle: string, creado = 1): Evento => ({
  id,
  animalId: "a1",
  tipo,
  fecha,
  detalle,
  peso: "",
  potreroId: "",
  creado,
});

test("detalles usados: del tipo pedido, el más reciente primero, sin repetir, solo los cortos", () => {
  const L = [
    ev("1", "Vacuna", "2026-01-01", "Aftosa, 2 ml"),
    ev("2", "Vacuna", "2026-03-01", "Ántrax 5 ml"),
    ev("3", "Vacuna", "2026-02-01", " aftosa, 2 ML "),
    ev("4", "Peso", "2026-04-01", "En ayunas"),
    ev("5", "Vacuna", "2026-05-01", ""),
    ev("6", "Vacuna", "2026-05-02", "x".repeat(61)),
    ev("7", "Vacuna", "2026-05-03", "dos\nlíneas"),
    ev("8", "Vacuna", "2026-03-01", "Rabia", 2),
  ];
  expect(detallesUsados("Vacuna", L)).toEqual(["Rabia", "Ántrax 5 ml", "aftosa, 2 ML"]);
  expect(detallesUsados("Vacuna", L, 1)).toEqual(["Rabia"]);
  expect(detallesUsados("Tratamiento", L)).toEqual([]);
});

beforeEach(montarApp);

test("en la hoja de registro nuevo, tocar un detalle usado antes lo pone en Detalle", async () => {
  await ir("animal-a1");
  tocar("[data-act=ev-new]");
  await hastaQue(hojaAbierta, "abrir la hoja de registro");
  const hoja = document.querySelector(".sheet")!;
  const grupo = hoja.querySelector<HTMLElement>("#e-sug")!;
  expect(grupo.hidden).toBe(false);
  expect(grupo.textContent).toContain("Usados antes:");
  const primero = grupo.querySelector<HTMLButtonElement>("[data-x=sug]")!;
  primero.click();
  expect(hoja.querySelector<HTMLTextAreaElement>("#e-det")!.value).toBe(primero.textContent);
});

test("al cambiar el tipo cambian los usados antes; sin ninguno, no se ve el grupo", async () => {
  await ir("animal-a1");
  tocar("[data-act=ev-new]");
  await hastaQue(hojaAbierta, "abrir la hoja de registro");
  const hoja = document.querySelector(".sheet")!;
  const sel = hoja.querySelector<HTMLSelectElement>("#e-tipo")!;
  sel.value = "Servicio / monta";
  sel.dispatchEvent(new Event("change"));
  expect(S.events.some((e) => e.tipo === "Servicio / monta" && e.detalle)).toBe(false);
  expect(hoja.querySelector<HTMLElement>("#e-sug")!.hidden).toBe(true);
});

test("los atajos de «repetir en» llenan los días", async () => {
  await ir("animal-a1");
  tocar("[data-act=ev-new]");
  await hastaQue(hojaAbierta, "abrir la hoja de registro");
  const hoja = document.querySelector(".sheet")!;
  const botones = [...hoja.querySelectorAll<HTMLButtonElement>("[data-x=rep]")];
  expect(botones.map((b) => b.textContent)).toEqual(REPETIR.map((r) => r[0]));
  botones.at(-1)!.click();
  expect(hoja.querySelector<HTMLInputElement>("#e-rep")!.value).toBe("365");
  botones[0].click();
  expect(hoja.querySelector<HTMLInputElement>("#e-rep")!.value).toBe("30");
});

test("al editar un registro no salen usados antes ni «repetir en»", async () => {
  await ir("animal-a1");
  tocar("[data-act=ev-edit]");
  await hastaQue(hojaAbierta, "abrir la hoja del registro");
  const hoja = document.querySelector(".sheet")!;
  expect(hoja.querySelector("#e-sug")).toBeNull();
  expect(hoja.querySelector("[data-x=rep]")).toBeNull();
});
