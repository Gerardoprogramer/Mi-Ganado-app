// @vitest-environment jsdom
// «Cambio de potrero» automático desde el formulario de animal: se registra solo si el potrero cambió
// (animal nuevo con potrero, o uno distinto al que tenía), con fecha de hoy, y nunca si no cambió.
// Así el historial dice desde cuándo está cada animal en su potrero (lo usarán los alquileres).
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { dibujada, ir, montarApp } from "./a11y-entorno";
import { cerrarHojas } from "../src/ui/sheet";
import { S } from "../src/state";
import { today } from "../src/lib/dates";
import { potreroAlGuardar } from "../src/db/repo";
import { fijarDia, filas, hastaQue } from "./helpers";
import type { Animal, Evento } from "../src/model/types";

beforeAll(montarApp);
// «Hoy» fijo: la prueba compara con today() y no depende del reloj real (ni de la medianoche).
beforeEach(() => {
  fijarDia(2026, 12, 15);
});
afterEach(() => vi.useRealTimers());
beforeEach(montarApp);
afterEach(() => cerrarHojas());

const idPotrero = (nombre: string) => S.potreros.find((p) => p.nombre === nombre)?.id;
const cambiosDe = async (animalId: string) =>
  (await filas("events")).filter((e) => e.animalId === animalId && e.tipo === "Cambio de potrero");

/** Llena el formulario que está en pantalla y toca Guardar. */
async function guardar(campos: Record<string, string>) {
  for (const [id, v] of Object.entries(campos))
    document.querySelector<HTMLInputElement>("#" + id)!.value = v;
  document.querySelector<HTMLFormElement>("#fa")!.requestSubmit();
  // Guardar termina en la ficha del animal, ya dibujada (con los datos recargados).
  await hastaQue(
    () => location.hash.startsWith("#animal-") && dibujada(location.hash),
    "guardar y abrir la ficha",
  );
}
const nuevo = async (potrero: string) => {
  await ir("nuevo");
  await guardar({ "f-arete": "9001", "f-pot": potrero });
  return (await filas("animals")).find((a) => a.arete === "9001")!;
};

test("animal nuevo con potrero: un «Cambio de potrero» con fecha de hoy a ese potrero", async () => {
  const a = await nuevo("Potrero sur");
  const sur = idPotrero("Potrero sur")!;
  expect(a.potreroId).toBe(sur);
  const c = await cambiosDe(a.id);
  expect(c).toHaveLength(1);
  expect(c[0]).toMatchObject({ fecha: today(), potreroId: sur, detalle: "", peso: "" });
});

test("animal nuevo sin potrero (o con solo espacios): no se registra ningún cambio", async () => {
  const a = await nuevo("   ");
  expect(a.potreroId).toBe("");
  expect(await cambiosDe(a.id)).toHaveLength(0);
});

test("animal nuevo con un potrero que no existía: se crea el potrero y el cambio apunta a él", async () => {
  const antes = (await filas("potreros")).length;
  const a = await nuevo("  Potrero nuevo ");
  const ps = await filas("potreros");
  expect(ps).toHaveLength(antes + 1);
  const p = ps.find((x) => x.nombre === "Potrero nuevo")!;
  expect(a.potreroId).toBe(p.id);
  expect((await cambiosDe(a.id))[0].potreroId).toBe(p.id);
});

test("editar el animal sin tocar el potrero: no se registra ningún cambio", async () => {
  const antes = await cambiosDe("a1");
  await ir("editar-a1");
  await guardar({ "f-notas": "otra nota" });
  expect((await filas("animals")).find((a) => a.id === "a1")!.notas).toBe("otra nota");
  expect(await cambiosDe("a1")).toEqual(antes);
});

test("editar con el mismo potrero escrito con otras mayúsculas: es el mismo, no hay cambio", async () => {
  const antes = await cambiosDe("a1");
  await ir("editar-a1");
  await guardar({ "f-pot": " POTRERO NORTE " });
  expect((await filas("animals")).find((a) => a.id === "a1")!.potreroId).toBe(
    idPotrero("Potrero norte"),
  );
  expect(await cambiosDe("a1")).toEqual(antes);
  expect((await filas("potreros")).length).toBe(2);
});

test("editar a otro potrero: un cambio nuevo con fecha de hoy, y el animal queda en ese potrero", async () => {
  const antes = await cambiosDe("a1");
  await ir("editar-a1");
  await guardar({ "f-pot": "Potrero sur" });
  const despues = await cambiosDe("a1");
  expect(despues).toHaveLength(antes.length + 1);
  const nuevoCambio = despues.find((e) => !antes.some((x) => x.id === e.id))!;
  expect(nuevoCambio).toMatchObject({ fecha: today(), potreroId: idPotrero("Potrero sur") });
  expect((await filas("animals")).find((a) => a.id === "a1")!.potreroId).toBe(
    idPotrero("Potrero sur"),
  );
});

test("editar dejando el potrero vacío: queda sin potrero con un «Cambio de potrero» a «Sin potrero» de hoy", async () => {
  // Decisión 6 de F4: así el animal deja de contar en un potrero alquilado.
  const antes = await cambiosDe("a1");
  await ir("editar-a1");
  await guardar({ "f-pot": "" });
  expect((await filas("animals")).find((a) => a.id === "a1")!.potreroId).toBe("");
  const despues = await cambiosDe("a1");
  expect(despues.length).toBe(antes.length + 1);
  expect(despues.find((e) => !antes.some((x) => x.id === e.id))).toMatchObject({
    potreroId: "",
    tipo: "Cambio de potrero",
  });
});

test("con un cambio de fecha futura en el historial, manda el historial (como siempre)", () => {
  const a = { id: "a1", potreroId: "n" } as Animal;
  const futuro = {
    id: "e9",
    animalId: "a1",
    tipo: "Cambio de potrero",
    fecha: "2099-01-01",
    potreroId: "f",
    creado: 1,
  } as Evento;
  const ps = [
    { id: "n", creado: 1, nombre: "Norte", tipo: "propio" as const, archivado: false },
    { id: "s", creado: 1, nombre: "Sur", tipo: "propio" as const, archivado: false },
  ];
  const r = potreroAlGuardar(a, a, "Sur", ps, [futuro], "2026-12-18", 5);
  expect(r.evento).toMatchObject({ fecha: "2026-12-18", potreroId: "s", creado: 5 });
  expect(r.potreroId).toBe("f");
  expect(r.potrero).toBeNull();
});
