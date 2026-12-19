// H9: los datos sueltos solo se avisan en Respaldo (con botón explícito para limpiarlos), y una foto
// sin foto completa entra al respaldo con su miniatura en vez de perderse.
import { beforeEach, expect, test } from "vitest";
import { put } from "../src/db/idb";
import { loadAll } from "../src/state";
import { buildBackup } from "../src/backup/export";
import { sueltosHTML } from "../src/views/ajustes";
import { baseNueva } from "./helpers";
import { leerArchivoRespaldo } from "../src/backup/restore";

const nada = {
  full: [],
  photos: [],
  events: [],
  reminders: [],
  movimientos: [],
  ventasSinIngreso: [],
};

beforeEach(baseNueva);

test("sin datos sueltos no se muestra nada ni el botón", () => {
  expect(sueltosHTML(nada, 0)).toBe("");
});

test("con datos sueltos dice cuántos y de qué tipo, y ofrece limpiarlos (no los borra)", () => {
  const html = sueltosHTML(
    {
      full: ["f"],
      photos: ["p"],
      events: ["e1", "e2"],
      reminders: ["r"],
      movimientos: [],
      ventasSinIngreso: [],
    },
    0,
  );
  expect(html).toContain("animales que ya no existen: 2 fotos, 2 registros, 1 recordatorio");
  expect(html).toContain('data-act="limpiar-sueltos"');
});

test("gastos o ingresos de una categoría que ya no existe también son datos sueltos", () => {
  const solo = sueltosHTML({ ...nada, movimientos: ["m1", "m2"] }, 0);
  expect(solo).toContain("categorías, animales o ventas que ya no existen: 2 gastos e ingresos");
  expect(solo).toContain('data-act="limpiar-sueltos"');
  const mezcla = sueltosHTML({ ...nada, events: ["e"], movimientos: ["m1"] }, 0);
  expect(mezcla).toContain(
    "animales, categorías o ventas que ya no existen: 1 registro, 1 gasto o ingreso",
  );
});

test("avisa las fotos antiguas que se conservaron solo en tamaño pequeño", () => {
  expect(sueltosHTML(nada, 1)).toContain("Una foto antigua se conservó solo en tamaño pequeño");
  expect(sueltosHTML(nada, 3)).toContain("3 fotos antiguas se conservaron");
  expect(sueltosHTML(nada, 3)).not.toContain("limpiar-sueltos");
});

test("exploit: una foto sin foto completa entra al respaldo con su miniatura (antes se perdía)", async () => {
  await put("animals", {
    id: "a1",
    creado: 1,
    portadaId: null,
    arete: "1",
    nombre: "",
    areteOficial: "",
    sexo: "H",
    raza: "",
    nacimiento: "",
    madre: "",
    padre: "",
    potreroId: "",
    estado: "finca",
    estadoFecha: "",
    estadoNota: "",
    notas: "",
    origen: "",
  });
  await put("photos", {
    id: "p1",
    animalId: "a1",
    fecha: "2026-01-01",
    nota: "",
    creado: 1,
    thumb: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1])], { type: "image/jpeg" }),
  });
  await loadAll();
  const r = await leerArchivoRespaldo(await buildBackup());
  expect(r.photos.map((p) => p.id)).toEqual(["p1"]);
  expect([...new Uint8Array(await (await r.leerFoto("p1")).arrayBuffer())]).toEqual([
    0xff, 0xd8, 0xff, 1,
  ]);
});
