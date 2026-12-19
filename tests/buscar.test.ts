// @vitest-environment jsdom
// Buscar un animal por arete con menos toques: el arete exacto va primero y «Buscar» del teclado abre
// la ficha si queda uno solo.
import { beforeEach, expect, test } from "vitest";
import { dibujada, ir, montarApp } from "./a11y-entorno";
import { hastaQue } from "./helpers";
import { S, ui } from "../src/state";
import { filtrados } from "../src/views/list";
import type { Animal } from "../src/model/types";

const animal = (id: string, arete: string, extra: Partial<Animal> = {}): Animal => ({
  id,
  creado: 1,
  portadaId: null,
  arete,
  nombre: "",
  areteOficial: "",
  sexo: "H",
  raza: "",
  nacimiento: "",
  madre: "",
  padre: "",
  potreroId: "",
  estado: "finca",
  estadoFecha: "",
  estadoNota: "",
  notas: "",
  origen: "",
  ...extra,
});

beforeEach(async () => {
  await montarApp();
  S.animals = [
    animal("x112", "112"),
    animal("x120", "120"),
    animal("x12", "12"),
    animal("x5", "5", { madre: "12" }),
    animal("xo", "77", { areteOficial: "CR-12" }),
  ];
  ui.q = "";
  ui.estado = "finca";
  ui.potrero = "";
});

const ids = () => filtrados().map((a) => a.id);

test("sin búsqueda, la lista sigue en orden de arete", () => {
  expect(ids()).toEqual(["x5", "x12", "xo", "x112", "x120"]);
});

test("el arete escrito tal cual va primero; los demás que lo contienen siguen en orden", () => {
  ui.q = "12";
  expect(ids()[0]).toBe("x12");
  expect(ids().slice(1)).toEqual(["x5", "xo", "x112", "x120"]);
});

test("también cuenta el arete oficial, sin importar mayúsculas ni espacios", () => {
  ui.q = " cr-12 ";
  expect(ids()).toEqual(["xo"]);
  S.animals.push(animal("y", "cr-12x"));
  expect(ids()[0]).toBe("xo");
});

test("«Buscar» del teclado con un solo animal abre su ficha y esconde el teclado", async () => {
  await ir("");
  const q = document.querySelector<HTMLInputElement>("#q")!;
  expect(q.getAttribute("enterkeyhint")).toBe("search");
  q.value = "112";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  q.focus();
  q.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  await hastaQue(() => dibujada("#animal-x112"), "abrir la ficha del único animal");
  expect(location.hash).toBe("#animal-x112");
  ui.q = "";
});

test("con varios animales, «Buscar» solo esconde el teclado y se queda en la lista", async () => {
  await ir("");
  const q = document.querySelector<HTMLInputElement>("#q")!;
  q.value = "12";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  q.focus();
  const ev = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  q.dispatchEvent(ev);
  await hastaQue(() => document.activeElement !== q, "esconder el teclado");
  expect(ev.defaultPrevented).toBe(true);
  expect(location.hash).toBe("");
  expect(document.activeElement).not.toBe(q);
  ui.q = "";
});

test("«123» cambia el teclado a números, se recuerda y no impide escribir letras", async () => {
  localStorage.clear();
  await ir("");
  let q = document.querySelector<HTMLInputElement>("#q")!;
  const boton = () => document.querySelector<HTMLButtonElement>('[data-act="teclado-num"]')!;
  expect(boton().getAttribute("aria-label")).toBe("123, teclado de números");
  expect(boton().getAttribute("aria-pressed")).toBe("false");
  expect(q.inputMode).toBe("search");

  boton().click();
  expect(q.inputMode).toBe("numeric");
  expect(boton().getAttribute("aria-pressed")).toBe("true");
  expect(document.activeElement).toBe(q); // el teclado se vuelve a abrir, ya con números
  // Solo cambia el teclado: sigue siendo un campo de búsqueda sin patrón, y las letras sirven.
  expect(q.type).toBe("search");
  expect(q.hasAttribute("pattern")).toBe(false);
  q.value = "Lucera";
  q.dispatchEvent(new Event("input", { bubbles: true }));
  expect(q.value).toBe("Lucera");
  ui.q = "";
  q.value = "";

  // Al volver a la lista (o abrir la app otra vez) sigue puesto.
  await ir("pendientes");
  await ir("");
  q = document.querySelector<HTMLInputElement>("#q")!;
  expect(q.inputMode).toBe("numeric");
  expect(boton().getAttribute("aria-pressed")).toBe("true");

  boton().click();
  expect(q.inputMode).toBe("search");
  expect(localStorage.getItem("mi-ganado-teclado-numeros")).toBeNull();
});
