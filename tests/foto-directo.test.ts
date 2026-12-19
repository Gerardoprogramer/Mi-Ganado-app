// @vitest-environment jsdom
// Agregar una foto con menos toques: «Foto» abre la cámara directo, y la galería tiene su botón a la vista.
import { beforeEach, expect, test, vi } from "vitest";
import { ir, montarApp, tocar } from "./a11y-entorno";
import { hastaQue } from "./helpers";
import { ui } from "../src/state";

beforeEach(montarApp);

const espiar = (id: string) => {
  const el = document.getElementById(id)!;
  const f = vi.fn();
  el.addEventListener("click", f);
  return { f, fin: () => el.removeEventListener("click", f) };
};

test("«Foto» abre la cámara sin hoja de por medio", async () => {
  await ir("animal-a1");
  const cam = espiar("inCam"),
    gal = espiar("inGal");
  tocar('[data-act="foto-cam"]');
  await hastaQue(() => cam.f.mock.calls.length, "abrir la cámara");
  expect(cam.f).toHaveBeenCalledTimes(1);
  expect(gal.f).not.toHaveBeenCalled();
  expect(document.querySelector(".overlay")).toBeNull();
  expect(ui.target).toEqual({ type: "animal", id: "a1" });
  cam.fin();
  gal.fin();
});

test("la galería es un botón visible en la sección Fotos", async () => {
  await ir("animal-a1");
  const boton = document.querySelector<HTMLButtonElement>('[data-act="foto-gal"]')!;
  expect(boton.textContent).toBe("Agregar fotos de la galería");
  expect(boton.closest(".overlay")).toBeNull();
  const cam = espiar("inCam"),
    gal = espiar("inGal");
  boton.click();
  await hastaQue(() => gal.f.mock.calls.length, "abrir la galería");
  expect(gal.f).toHaveBeenCalledTimes(1);
  expect(cam.f).not.toHaveBeenCalled();
  expect(ui.target).toEqual({ type: "animal", id: "a1" });
  cam.fin();
  gal.fin();
});

test("sin fotos, tocar la portada vacía abre la cámara", async () => {
  const { S } = await import("../src/state");
  S.photos = S.photos.filter((p) => p.animalId !== "a1");
  await ir("animal-a1");
  const hero = document.querySelector<HTMLButtonElement>(".hero")!;
  expect(hero.dataset.act).toBe("foto-cam");
  expect(hero.textContent).toContain("Toca para tomar la primera foto");
  const cam = espiar("inCam");
  hero.click();
  await hastaQue(() => cam.f.mock.calls.length, "abrir la cámara");
  expect(cam.f).toHaveBeenCalledTimes(1);
  cam.fin();
});
