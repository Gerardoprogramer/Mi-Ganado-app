import { expect, test } from "vitest";
import { ymd, parse, addDays, addMonths, daysDiff, edad, fmt } from "../src/lib/dates";

test("ymd y parse usan la fecha local", () => {
  expect(ymd(new Date(2026, 0, 5))).toBe("2026-01-05");
  expect(ymd(parse("2026-12-31"))).toBe("2026-12-31");
});

test("sumar días y meses", () => {
  expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  expect(addMonths("2026-10-15", 3)).toBe("2027-01-15");
  expect(addMonths("2026-12-14", -7)).toBe("2026-05-14");
});

test("diferencia en días", () => {
  expect(daysDiff("2026-12-14", "2026-12-01")).toBe(13);
  expect(daysDiff("2026-03-01", "2026-03-08")).toBe(-7);
});

test("edad legible", () => {
  expect(edad("", "2026-12-14")).toBe("");
  expect(edad("2026-12-20", "2026-12-14")).toBe("");
  expect(edad("2026-12-13", "2026-12-14")).toBe("1 día");
  expect(edad("2026-12-01", "2026-12-14")).toBe("13 días");
  expect(edad("2026-11-14", "2026-12-14")).toBe("1 mes");
  expect(edad("2025-01-14", "2026-12-14")).toBe("23 meses");
  expect(edad("2024-12-14", "2026-12-14")).toBe("2 años");
  expect(edad("2024-03-15", "2026-11-30")).toBe("2 años y 8 m");
});

test("formato de fecha es-CR", () => {
  expect(fmt("")).toBe("");
  expect(fmt("2026-11-30")).toBe("30 nov 2026");
});

test("sumar meses a fin de mes se queda en el último día del mes, no salta al siguiente", () => {
  expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
  expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
  expect(addMonths("2026-05-31", 1)).toBe("2026-06-30");
  expect(addMonths("2026-12-31", 2)).toBe("2027-02-28");
  expect(addMonths("2026-01-15", 1)).toBe("2026-02-15");
  expect(addMonths("2026-03-10", -14)).toBe("2025-01-10");
});
