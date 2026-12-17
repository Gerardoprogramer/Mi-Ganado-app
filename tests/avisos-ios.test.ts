// H10: en iOS, una pestaña de Safari puede borrar los datos sola, y en la app instalada borrar el
// ícono borra los datos. La app lo avisa: fijo en la lista (pestaña) y en Respaldo (ícono).
// H11: al compartir no se sabe si el destino guardó el archivo: dice «Respaldo compartido».
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  entornoActual,
  enPestanaIOS,
  esIOS,
  instaladaIOS,
  type Entorno,
} from "../src/lib/plataforma";
import { avisoPestanaHTML } from "../src/views/list";
import { avisoIconoHTML } from "../src/views/ajustes";
import { entregarRespaldo, RESPALDO_COMPARTIDO } from "../src/backup/export";
import { baseNueva, filas } from "./helpers";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const e = (ua: string, standalone: boolean, toques = 5): Entorno => ({ ua, standalone, toques });

test("reconoce iPhone y iPad (el iPad nuevo se presenta como Mac con pantalla táctil)", () => {
  expect(esIOS(e(IPHONE, false))).toBe(true);
  expect(esIOS(e(IPAD, false, 5))).toBe(true);
  expect(esIOS(e(IPAD, false, 0))).toBe(false); // una Mac de verdad
  expect(esIOS(e(ANDROID, false))).toBe(false);
});

test("instalada en iOS cuenta como instalada aunque (display-mode: standalone) dé false", () => {
  // En iOS, una app de pantalla de inicio con display "standalone" responde fullscreen y no standalone
  // (MDN browser-compat-data, WebKit bug 264218): manda navigator.standalone.
  vi.stubGlobal("navigator", { userAgent: IPHONE, maxTouchPoints: 5, standalone: true });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  expect(entornoActual().standalone).toBe(true);
  vi.stubGlobal("navigator", { userAgent: IPHONE, maxTouchPoints: 5, standalone: false });
  expect(entornoActual().standalone).toBe(false);
  // Android no tiene navigator.standalone: manda la media query.
  vi.stubGlobal("navigator", { userAgent: ANDROID, maxTouchPoints: 5 });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(display-mode: standalone)" }));
  expect(entornoActual().standalone).toBe(true);
  vi.unstubAllGlobals();
});

test("aviso fijo en la lista solo en una pestaña de Safari en iOS", () => {
  const html = avisoPestanaHTML(e(IPHONE, false), false);
  expect(html).toContain(
    "Estás usando Mi Ganado en Safari. Aquí tus datos se pueden borrar solos. Instálala en la pantalla de inicio.",
  );
  expect(html).toContain('class="banner fijo"');
  expect(html).toContain('data-act="go" data-v="ajustes"');
  expect(html).not.toContain("haz un respaldo");
  expect(avisoPestanaHTML(e(IPHONE, true), true)).toBe(""); // instalada
  expect(avisoPestanaHTML(e(ANDROID, false), true)).toBe("");
  expect(enPestanaIOS(e(IPHONE, false))).toBe(true);
});

test("si ya hay datos en la pestaña, pide respaldar antes de instalar (no pasan solos a la app)", () => {
  expect(avisoPestanaHTML(e(IPHONE, false), true)).toContain(
    "Antes, haz un respaldo para pasar tus datos a la app instalada.",
  );
  expect(avisoPestanaHTML(e(IPHONE, false), true, false)).not.toContain("<button");
});

test("en la app instalada en iOS, Respaldo avisa que borrar el ícono borra los datos", () => {
  expect(instaladaIOS(e(IPHONE, true))).toBe(true);
  expect(avisoIconoHTML(e(IPHONE, true))).toContain(
    "Si borras el ícono de Mi Ganado, se borran tus datos. Haz un respaldo antes.",
  );
  expect(avisoIconoHTML(e(IPHONE, false))).toBe("");
  expect(avisoIconoHTML(e(ANDROID, true))).toBe("");
});

// DOM mínimo para el toast.
let toast: { textContent: string; hidden: boolean };
const navOriginal = Object.getOwnPropertyDescriptor(globalThis, "navigator");
beforeEach(async () => {
  await baseNueva();
  toast = { textContent: "", hidden: true };
  vi.stubGlobal("document", { querySelector: (s: string) => (s === "#toast" ? toast : null) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (navOriginal) Object.defineProperty(globalThis, "navigator", navOriginal);
});
const conNavegador = (n: object) =>
  Object.defineProperty(globalThis, "navigator", { value: n, configurable: true });
const archivo = new File(["x"], "mi-ganado-respaldo-2026-12-15.zip", { type: "application/zip" });

test("exploit H11: compartir a un destino que no guarda nada ya no dice «guardado»", async () => {
  const share = vi.fn(async () => {});
  conNavegador({ canShare: () => true, share });
  expect(await entregarRespaldo(archivo)).toBe(true);
  expect(share).toHaveBeenCalledOnce();
  expect(toast.textContent).toBe(RESPALDO_COMPARTIDO);
  expect(toast.textContent).toMatch(/^Respaldo compartido\./);
  expect(toast.textContent).not.toMatch(/guardado\b(?! en)/);
  expect((await filas("meta")).map((m) => m.k)).toEqual(["lastBackup"]);
});

test("si el usuario cancela la hoja de compartir, no se anota el respaldo", async () => {
  conNavegador({
    canShare: () => true,
    share: async () => {
      throw new DOMException("cancelado", "AbortError");
    },
  });
  expect(await entregarRespaldo(archivo)).toBe(false);
  expect(await filas("meta")).toEqual([]);
});
