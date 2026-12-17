// @vitest-environment jsdom
// Formulario de animal sin arete, nombre ni arete oficial: el error queda junto al campo, el foco
// va al arete y VoiceOver lee el error con él; se quita al escribir.
import { beforeEach, expect, test } from "vitest";
import { montarApp, ir, fallasAxe } from "./a11y-entorno";
import { FALTA_IDENTIFICACION } from "../src/views/form";
import { S } from "../src/state";

beforeEach(async () => {
  await montarApp();
  await ir("nuevo");
});
const enviar = () =>
  document
    .querySelector("#fa")!
    .dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;

test("guardar sin identificación muestra el error bajo el arete y lleva el foco ahí", async () => {
  const antes = S.animals.length;
  enviar();
  await new Promise((r) => setTimeout(r, 0));
  const p = $("#f-error");
  expect(p.hidden).toBe(false);
  expect(p.textContent).toBe(FALTA_IDENTIFICACION);
  const arete = $<HTMLInputElement>("#f-arete");
  expect(document.activeElement).toBe(arete);
  for (const id of ["f-arete", "f-nombre", "f-oficial"]) {
    expect($(`#${id}`).getAttribute("aria-invalid"), id).toBe("true");
    expect($(`#${id}`).getAttribute("aria-describedby"), id).toBe("f-error");
  }
  // No se va solo ni sale como mensaje breve; no se guardó nada.
  expect($("#toast").hidden).toBe(true);
  expect(S.animals.length).toBe(antes);
  expect(await fallasAxe()).toEqual([]);
});

test("al escribir el nombre, el error se quita", async () => {
  enviar();
  await new Promise((r) => setTimeout(r, 0));
  const n = $<HTMLInputElement>("#f-nombre");
  n.value = "Pinta";
  n.dispatchEvent(new Event("input", { bubbles: true }));
  expect($("#f-error").hidden).toBe(true);
  expect($("#f-arete").hasAttribute("aria-invalid")).toBe(false);
  expect($("#f-arete").hasAttribute("aria-describedby")).toBe(false);
});

test("el error está debajo del arete y antes del arete oficial", () => {
  const html = $("#fa").innerHTML;
  expect(html.indexOf('id="f-arete"')).toBeLessThan(html.indexOf('id="f-error"'));
  expect(html.indexOf('id="f-error"')).toBeLessThan(html.indexOf('id="f-oficial"'));
});
