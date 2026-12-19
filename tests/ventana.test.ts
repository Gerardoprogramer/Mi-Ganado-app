// @vitest-environment jsdom
// Hojas y visor como ventanas modales: role, aria-modal y nombre; el resto inerte; el foco adentro,
// atrapado con Tab; Escape cierra; al cerrar, el foco vuelve a lo que la abrió.
import { beforeEach, expect, test } from "vitest";
import { montarApp, ir, tocar } from "./a11y-entorno";
import { hastaQue, hojaAbierta } from "./helpers";
import { sheet, confirmBox, closeSheet, fondo } from "../src/ui/sheet";

beforeEach(async () => {
  await montarApp();
  await ir("animal-a1");
});

const tecla = (key: string, shiftKey = false) =>
  (document.activeElement || document.body).dispatchEvent(
    new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true }),
  );
const hoja = () => document.querySelector<HTMLElement>(".overlay .sheet")!;
const abrir = async (sel: string) => {
  const b = document.querySelector<HTMLElement>(sel)!;
  b.focus();
  b.click();
  await hastaQue(hojaAbierta, "abrir la hoja de " + sel);
  return b;
};

test("una hoja es una ventana modal con el nombre de su título y el resto de la página inerte", async () => {
  await abrir("[data-act=ev-new]");
  const s = hoja();
  expect(s.getAttribute("role")).toBe("dialog");
  expect(s.getAttribute("aria-modal")).toBe("true");
  expect(document.getElementById(s.getAttribute("aria-labelledby")!)!.textContent).toBe(
    "Nuevo registro",
  );
  expect(document.querySelector("#app")!.hasAttribute("inert")).toBe(true);
  expect(document.querySelector("#tabs")!.hasAttribute("inert")).toBe(true);
  // Los mensajes breves se siguen anunciando.
  expect(document.querySelector("#toast")!.hasAttribute("inert")).toBe(false);
});

test("al abrir, el foco va al título de la hoja (no a un campo: no abre el teclado)", async () => {
  await abrir("[data-act=ev-new]");
  expect(document.activeElement!.tagName).toBe("H3");
  expect(hoja().contains(document.activeElement)).toBe(true);
});

test("Tab y Mayús+Tab dan la vuelta dentro de la hoja", async () => {
  await abrir("[data-act=rem-new]");
  const botones = [...hoja().querySelectorAll<HTMLElement>("input,button,select,textarea")];
  const primero = botones[0],
    ultimo = botones.at(-1)!;
  ultimo.focus();
  tecla("Tab");
  expect(document.activeElement).toBe(primero);
  tecla("Tab", true);
  expect(document.activeElement).toBe(ultimo);
});

test("Escape cierra la hoja, quita lo inerte y el foco vuelve al botón que la abrió", async () => {
  const b = await abrir("[data-act=ev-new]");
  tecla("Escape");
  expect(document.querySelector(".overlay")).toBeNull();
  expect(document.querySelector("#app")!.hasAttribute("inert")).toBe(false);
  expect(document.activeElement).toBe(b);
});

test("Cancelar también devuelve el foco", async () => {
  const b = await abrir("[data-act=rem-new]");
  tocar("[data-x=cancel]", hoja());
  expect(document.querySelector(".overlay")).toBeNull();
  expect(document.activeElement).toBe(b);
});

test("una pregunta (confirmBox) con Escape responde que no, y vuelve a la hoja de abajo", async () => {
  const base = sheet("<h3>Abajo</h3><button id='x'>Algo</button>"),
    ob = fondo(base);
  const x = base.querySelector<HTMLElement>("#x")!;
  x.focus();
  const r = confirmBox("¿Borrar?", "Borrar", true);
  await hastaQue(() => ob.hasAttribute("inert"), "dejar inerte la hoja de abajo");
  expect(ob.hasAttribute("inert")).toBe(true);
  tecla("Escape");
  expect(await r).toBe(false);
  expect(ob.hasAttribute("inert")).toBe(false);
  expect(document.activeElement).toBe(x);
  closeSheet(ob);
});

test("una hoja fija (progreso de respaldo) no se cierra con Escape", async () => {
  const s = sheet("<h3>Preparando respaldo</h3>", true);
  tecla("Escape");
  expect(s.isConnected).toBe(true);
  closeSheet(fondo(s));
  expect(document.querySelector("#app")!.hasAttribute("inert")).toBe(false);
});

test("la hoja de progreso toma su nombre aunque el título llegue después", async () => {
  const s = sheet("", true);
  s.innerHTML = "<h3>Restaurando</h3>";
  await hastaQue(() => s.getAttribute("aria-labelledby"), "tomar el nombre del título");
  expect(document.getElementById(s.getAttribute("aria-labelledby")!)!.textContent).toBe(
    "Restaurando",
  );
  closeSheet(fondo(s));
});

test("si al guardar la pantalla se vuelve a pintar, el foco vuelve al botón equivalente", async () => {
  await abrir("[data-act=rem-new]");
  const f = hoja().querySelector("form")!;
  (f.querySelector("#r-tx") as HTMLInputElement).value = "Pesar";
  f.dispatchEvent(new Event("submit", { cancelable: true }));
  await hastaQue(
    () =>
      !document.querySelector(".overlay") && (document.activeElement as HTMLElement).dataset.act,
    "guardar, volver a pintar y devolver el foco",
  );
  expect(document.querySelector(".overlay")).toBeNull();
  const b = document.activeElement as HTMLElement;
  expect(b.isConnected).toBe(true);
  expect(b.dataset.act).toBe("rem-new");
});

test("el visor es una ventana con nombre, el foco en Cerrar, Escape cierra y el foco vuelve a la foto que lo abrió", async () => {
  const foto = document.querySelector<HTMLElement>(".grid button")!;
  foto.focus();
  foto.click();
  await hastaQue(
    () => document.activeElement?.textContent === "Cerrar",
    "abrir el visor con el foco en Cerrar",
  );
  const lb = document.querySelector<HTMLElement>(".lb")!;
  expect(lb.getAttribute("role")).toBe("dialog");
  expect(lb.getAttribute("aria-modal")).toBe("true");
  expect(lb.getAttribute("aria-label")).toBe("Fotos de Arete 1234");
  expect(document.activeElement!.textContent).toBe("Cerrar");
  expect(document.querySelector("#app")!.hasAttribute("inert")).toBe(true);
  tecla("Escape");
  expect(document.querySelector(".lb")).toBeNull();
  expect(document.querySelector("#app")!.hasAttribute("inert")).toBe(false);
  expect(document.activeElement).toBe(foto);
});

test("al cerrar el visor abierto desde la portada, el foco vuelve a la portada (ahora es un botón)", async () => {
  const hero = document.querySelector<HTMLElement>(".hero")!;
  hero.focus();
  hero.click();
  await hastaQue(() => document.querySelector(".lb"), "abrir el visor");
  tecla("Escape");
  expect(document.activeElement).toBe(hero);
});
