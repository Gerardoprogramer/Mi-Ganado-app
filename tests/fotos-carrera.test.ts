// @vitest-environment jsdom
// Preparar fotos tarda: mientras tanto el usuario puede editar el animal, borrarlo o salir de
// «Nuevo animal». Al terminar, las fotos no pueden pisar la edición, ni revivir al animal borrado,
// ni dar un error engañoso.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";

const pausa = vi.hoisted(() => ({ soltar: () => {}, lista: Promise.resolve() }));
vi.mock("../src/photos/process", async (orig) => ({
  ...(await orig<typeof import("../src/photos/process")>()),
  procesarFoto: async (f: Blob) => {
    await pausa.lista;
    return { full: f, thumb: new Blob(["mini"], { type: "image/jpeg" }) };
  },
}));

import { ir, montarApp } from "./a11y-entorno";
import { filas } from "./helpers";
import { ui } from "../src/state";
import { initPhotoInputs } from "../src/photos/intake";
import { borrarAnimal, guardarAnimal } from "../src/db/repo";
import { cerrarHojas } from "../src/ui/sheet";

const hoja = () => [...document.querySelectorAll<HTMLElement>(".overlay .sheet")].at(-1) ?? null;
const toast = () => document.querySelector<HTMLElement>("#toast")!;
const esperar = async (f: () => boolean) => {
  for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 5));
};
/** Elige una foto con la cámara; la preparación queda en pausa hasta `pausa.soltar()`. */
function elegirFoto() {
  pausa.lista = new Promise<void>((r) => {
    pausa.soltar = r;
  });
  const input = document.querySelector<HTMLInputElement>("#inCam")!;
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [new File([new Uint8Array([1])], "vaca.jpg", { type: "image/jpeg" })],
  });
  input.dispatchEvent(new Event("change"));
}
/** Espera a que termine: sale un aviso o se va «Guardando foto…». */
const terminar = async () => {
  pausa.soltar();
  await esperar(() => !!hoja() || toast().textContent !== "Guardando foto…");
};

beforeAll(async () => {
  await montarApp();
  initPhotoInputs();
});
beforeEach(async () => {
  await montarApp();
  cerrarHojas();
});
afterEach(() => cerrarHojas());

test("editar el animal mientras se prepara su primera portada: la edición no se pierde", async () => {
  await ir("animal-a2");
  ui.target = { type: "animal", id: "a2" };
  elegirFoto();
  const a2 = (await filas("animals")).find((a) => a.id === "a2")!;
  await guardarAnimal({ ...a2, nombre: "Editada" });
  await terminar();
  const ahora = (await filas("animals")).find((a) => a.id === "a2")!;
  expect(ahora.nombre).toBe("Editada");
  const nueva = (await filas("photos"))
    .filter((p) => p.animalId === "a2")
    .sort((x, y) => y.creado - x.creado)[0];
  expect(ahora.portadaId).toBe(nueva.id);
});

test("borrar el animal mientras se preparan sus fotos: no vuelve a aparecer ni quedan fotos sueltas", async () => {
  await ir("animal-a2");
  ui.target = { type: "animal", id: "a2" };
  elegirFoto();
  await borrarAnimal("a2");
  await terminar();
  expect((await filas("animals")).map((a) => a.id)).not.toContain("a2");
  expect((await filas("photos")).filter((p) => p.animalId === "a2")).toEqual([]);
  expect(hoja()?.textContent).toContain("Este animal ya no está.");
});

test("salir de «Nuevo animal» mientras se preparan las fotos: lo dice claro, sin error engañoso", async () => {
  await ir("nuevo");
  ui.target = { type: "draft" };
  elegirFoto();
  await ir("");
  await terminar();
  expect(hoja()?.textContent ?? "").not.toContain("No se pudo guardar la foto");
  expect(hoja()?.textContent).toContain("Saliste de «Nuevo animal»");
});
