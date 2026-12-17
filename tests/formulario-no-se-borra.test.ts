// @vitest-environment jsdom
// Lo escrito en el formulario de animal no se borra si la pantalla se vuelve a pintar por datos
// recargados. Pasaba en WebKit (encontrado en e2e/entre-motores.spec.ts): guardar un recordatorio
// recarga la base y después pinta; si IndexedDB tardaba y el ganadero ya estaba en «Nuevo animal»
// escribiendo, ese render tardío armaba el formulario otra vez, vacío.
import { beforeEach, expect, test } from "vitest";
import { ir, montarApp } from "./a11y-entorno";
import { requestRender } from "../src/state";

const campo = (nombre: string) => document.querySelector<HTMLInputElement>(`#fa [name=${nombre}]`)!;

beforeEach(async () => {
  await montarApp();
});

test("en «Nuevo animal», un render de datos recargados no borra lo escrito", async () => {
  await ir("nuevo");
  const form = document.querySelector("#fa");
  campo("arete").value = "702";
  campo("nombre").value = "Ñata";
  requestRender(true);
  requestRender();
  expect(document.querySelector("#fa")).toBe(form);
  expect(campo("arete").value).toBe("702");
  expect(campo("nombre").value).toBe("Ñata");
});

test("al editar un animal tampoco se borra lo escrito", async () => {
  await ir("editar-a1");
  campo("nombre").value = "Nombre nuevo";
  requestRender(true);
  expect(campo("nombre").value).toBe("Nombre nuevo");
});

test("llegar al formulario navegando lo arma de nuevo, vacío", async () => {
  await ir("nuevo");
  campo("arete").value = "702";
  await ir("");
  await ir("nuevo");
  expect(campo("arete").value).toBe("");
  // Volver a entrar a la misma ruta (hashchange sin cambio de hash) también lo arma de nuevo.
  campo("arete").value = "703";
  await ir("nuevo");
  expect(campo("arete").value).toBe("");
});

test("las demás pantallas sí se vuelven a pintar con los datos recargados", async () => {
  await ir("");
  const antes = document.querySelector("#lista");
  requestRender(true);
  expect(document.querySelector("#lista")).not.toBe(antes);
});
