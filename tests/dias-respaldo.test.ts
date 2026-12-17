// @vitest-environment jsdom
// «Último respaldo» cuenta días del calendario de aquí, no de UTC: en Costa Rica (UTC−6) un respaldo
// de las 7 p. m. ya es «mañana» en UTC, y salía «hace -1 días».
import { afterEach, beforeAll, expect, test, vi } from "vitest";
vi.hoisted(() => {
  (globalThis as unknown as { process: { env: Record<string, string> } }).process.env.TZ =
    "America/Costa_Rica";
});
import { montarApp } from "./a11y-entorno";
import { S } from "../src/state";
import { diasDesde } from "../src/lib/dates";
import { viewAjustes } from "../src/views/ajustes";
import { nag } from "../src/views/list";
import { convieneRespaldoAntes, preguntaRespaldoHTML } from "../src/backup/restore";

beforeAll(montarApp);
afterEach(() => vi.useRealTimers());

/** Hora local de Costa Rica como instante. */
const cr = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h);

test("la zona horaria de la prueba es la de Costa Rica", () => {
  expect(cr(2026, 12, 17, 19).toISOString()).toBe("2026-12-18T01:00:00.000Z");
});

test("días desde el respaldo, contados en fecha local", () => {
  const noche = cr(2026, 12, 17, 19).toISOString();
  expect(diasDesde(noche, "2026-12-17")).toBe(0);
  expect(diasDesde(noche, "2026-12-18")).toBe(1);
  expect(diasDesde(cr(2026, 12, 17, 8).toISOString(), "2026-12-17")).toBe(0);
});

test("Respaldo dice «hoy» con un respaldo de esta noche, y «ayer» al día siguiente", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  S.lastBackup = cr(2026, 12, 17, 19).toISOString();
  vi.setSystemTime(cr(2026, 12, 17, 21));
  expect(viewAjustes()).toContain("Último respaldo: hoy.");
  vi.setSystemTime(cr(2026, 12, 18, 7));
  expect(viewAjustes()).toContain("Último respaldo: ayer.");
});

test("el aviso de la lista y la pregunta antes de reemplazar también cuentan en fecha local", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  S.lastBackup = cr(2026, 12, 1, 20).toISOString(); // ya es 2 de diciembre en UTC
  vi.setSystemTime(cr(2026, 12, 16, 9));
  expect(nag()).toContain("Hace 15 días");
  const s = { animals: [{}], photos: [], lastBackup: S.lastBackup };
  expect(convieneRespaldoAntes(s, "2026-12-02")).toBe(true);
  expect(preguntaRespaldoHTML(s, "2026-12-02")).toContain("Tu último respaldo es de ayer.");
});
