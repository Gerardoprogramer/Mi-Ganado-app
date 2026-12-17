// @vitest-environment jsdom
// Doble toque en los botones del respaldo. «Guardar / compartir»: el segundo share() fallaba
// (InvalidStateError) y, como no es «cancelado», además descargaba el archivo. «Preparar respaldo»:
// un segundo toque antes de que saliera la hoja de progreso armaba dos respaldos.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";

const armados = vi.hoisted(() => ({ n: 0 }));
vi.mock("../src/backup/export", async (orig) => {
  const o = await orig<typeof import("../src/backup/export")>();
  return {
    ...o,
    buildBackup: (...a: Parameters<typeof o.buildBackup>) => {
      armados.n++;
      return o.buildBackup(...a);
    },
  };
});

import { ir, montarApp, tanda } from "./a11y-entorno";
import { entregarRespaldo } from "../src/backup/export";
import { cerrarHojas } from "../src/ui/sheet";
import { S } from "../src/state";

const archivo = new File(["x"], "mi-ganado-respaldo-2026-12-15.zip", { type: "application/zip" });

beforeAll(montarApp);
beforeEach(async () => {
  await montarApp();
  armados.n = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  cerrarHojas();
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "canShare");
});

test("compartir dos veces seguidas: una sola hoja de compartir y ninguna descarga", async () => {
  // Como el navegador: mientras la hoja de compartir está abierta, otro share() falla.
  let terminar = () => {},
    abierta = false;
  const share = vi.fn(() =>
    abierta
      ? Promise.reject(new DOMException("ya hay una", "InvalidStateError"))
      : new Promise<void>((r) => {
          abierta = true;
          terminar = () => {
            abierta = false;
            r();
          };
        }),
  );
  Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
  Object.defineProperty(navigator, "share", { configurable: true, value: share });
  const descargas = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const primera = entregarRespaldo(archivo);
  const segunda = entregarRespaldo(archivo);
  await tanda();
  terminar();
  expect(await primera).toBe(true);
  expect(await segunda).toBe(false);
  expect(share).toHaveBeenCalledTimes(1);
  expect(descargas).not.toHaveBeenCalled();
});

test("preparar respaldo con doble toque: se arma uno solo", async () => {
  // En jsdom el ZIP no se llega a armar (sale «No se pudo preparar»): aquí solo importa cuántas veces se intenta.
  S.photos = [];
  await ir("ajustes");
  const b = document.querySelector<HTMLElement>('[data-act="bk-prepare"]')!;
  b.click();
  b.click();
  for (let i = 0; i < 100 && !document.querySelector("#bkout p"); i++)
    await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 50));
  expect(document.querySelector("#bkout p")).not.toBeNull();
  expect(armados.n).toBe(1);
});
