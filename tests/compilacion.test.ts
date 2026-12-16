// La compilación apunta a Safari 16 (iPhone) y no depende del valor por defecto de Vite,
// que puede subir de una versión a otra.
import { expect, test } from "vitest";
import config, { NAVEGADORES } from "../vite.config";

test("el objetivo de compilación está fijo e incluye Safari 16 de iPhone", () => {
  expect((config as { build?: { target?: unknown } }).build?.target).toBe(NAVEGADORES);
  expect(NAVEGADORES).toContain("safari16");
  expect(NAVEGADORES).toContain("ios16");
});
