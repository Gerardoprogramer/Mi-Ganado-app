// @vitest-environment jsdom
// Las hojas de restaurar pueden cerrarse sin tocar un botón: Escape, o cerrarHojas() cuando otra
// ventana actualiza la base. La restauración tiene que terminar igual (como Cancelar), sin cambiar
// nada; si se queda esperando, la app cree que sigue restaurando y el aviso de versión no vuelve.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { montarApp, sinCuentas } from "./a11y-entorno";
import { filas } from "./helpers";
import { S } from "../src/state";
import { restaurar } from "../src/backup/restore";
import { cerrarHojas } from "../src/ui/sheet";

const hoja = () => [...document.querySelectorAll<HTMLElement>(".overlay .sheet")].at(-1) ?? null;
async function esperar(f: () => boolean, que: string) {
  for (let i = 0; i < 200; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error("No pasó: " + que);
}
/** ¿Terminó la promesa en ese rato? */
const termina = (p: Promise<unknown>) =>
  Promise.race([p.then(() => true), new Promise((r) => setTimeout(() => r(false), 300))]);
const archivo = () => {
  const d = JSON.parse(TEXTO);
  d.animals[0].arete = "otro";
  return new File([JSON.stringify(d)], "respaldo.json", { type: "application/json" });
};

beforeAll(montarApp);
beforeEach(async () => {
  await montarApp();
  await sinCuentas();
  cerrarHojas();
});
afterEach(() => cerrarHojas());

test("Escape en «Reemplazar / Combinar»: termina sin cambiar nada", async () => {
  const fin = restaurar(archivo());
  await esperar(() => !!hoja()?.querySelector('[data-x="rep"]'), "hoja de restaurar");
  hoja()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(await termina(fin)).toBe(true);
  expect((await filas("animals")).find((a) => a.id === "a1")!.arete).toBe("1234");
});

test("cerrarHojas() en «Reemplazar / Combinar»: termina sin cambiar nada", async () => {
  const fin = restaurar(archivo());
  await esperar(() => !!hoja()?.querySelector('[data-x="rep"]'), "hoja de restaurar");
  cerrarHojas();
  expect(await termina(fin)).toBe(true);
  expect((await filas("animals")).find((a) => a.id === "a1")!.arete).toBe("1234");
});

test("cerrarHojas() en «¿Guardar primero un respaldo?»: termina sin reemplazar", async () => {
  S.lastBackup = null;
  const fin = restaurar(archivo());
  await esperar(() => !!hoja()?.querySelector('[data-x="rep"]'), "hoja de restaurar");
  hoja()!.querySelector<HTMLElement>('[data-x="rep"]')!.click();
  await esperar(
    () => !!hoja()?.querySelector('[data-x="guardar"]'),
    "«¿Guardar primero un respaldo?»",
  );
  cerrarHojas();
  expect(await termina(fin)).toBe(true);
  expect((await filas("animals")).find((a) => a.id === "a1")!.arete).toBe("1234");
});
