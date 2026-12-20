// Las pruebas corren con la hora de Costa Rica (tests/zona-horaria.ts, globalSetup en vite.config.ts).
// Si esto falla, el worker arrancó con otra zona y las pruebas de fechas no prueban la noche de aquí.
import { expect, test } from "vitest";

test("las pruebas corren con la hora de Costa Rica (UTC−6 todo el año)", () => {
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("America/Costa_Rica");
  expect(new Date().getTimezoneOffset()).toBe(360);
  expect(new Date(2026, 0, 15, 12).getTimezoneOffset()).toBe(360);
  expect(new Date(2026, 6, 15, 12).getTimezoneOffset()).toBe(360);
  // 19:00 en Costa Rica ya es el día siguiente en UTC.
  expect(new Date(2026, 11, 17, 19).toISOString()).toBe("2026-12-18T01:00:00.000Z");
});
