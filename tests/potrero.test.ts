import { beforeEach, expect, test } from "vitest";
import { put, del, getOne } from "../src/db/idb";
import { S, loadAll } from "../src/state";
import { sincronizarPotrero } from "../src/db/repo";
import { baseNueva } from "./helpers";
import type { Animal, Evento } from "../src/model/types";

const animal = (potreroId: string) =>
  ({ id: "a1", arete: "1", potreroId, estado: "finca" }) as unknown as Animal;
const cambio = (id: string, fecha: string, potreroId: string, creado = 1): Evento => ({
  id,
  animalId: "a1",
  tipo: "Cambio de potrero",
  fecha,
  detalle: "",
  peso: "",
  potreroId,
  creado,
});
const potreroGuardado = async () => (await getOne("animals", "a1"))!.potreroId;

beforeEach(baseNueva);

test("editar el cambio más reciente actualiza el potrero del animal", async () => {
  await put("animals", animal("Norte"));
  await put("events", cambio("e1", "2026-01-01", "Sur"));
  await put("events", cambio("e2", "2026-02-01", "Norte"));
  await put("events", cambio("e2", "2026-02-01", "Quebrada")); // edición del registro e2
  await loadAll();
  await sincronizarPotrero("a1");
  expect(await potreroGuardado()).toBe("Quebrada");
  expect(S.animals[0].potreroId).toBe("Quebrada");
});

test("borrar el cambio más reciente vuelve al anterior", async () => {
  await put("animals", animal("Norte"));
  await put("events", cambio("e1", "2026-01-01", "Sur"));
  await put("events", cambio("e2", "2026-02-01", "Norte"));
  await del("events", "e2");
  await loadAll();
  await sincronizarPotrero("a1");
  expect(await potreroGuardado()).toBe("Sur");
});

test("manda la fecha, y si empatan, el registrado después", async () => {
  await put("animals", animal(""));
  await put("events", cambio("e1", "2026-03-01", "Viejo", 5));
  await put("events", cambio("e2", "2026-01-01", "Atrasado", 9));
  await put("events", cambio("e3", "2026-03-01", "Mismo día, después", 7));
  await loadAll();
  await sincronizarPotrero("a1");
  expect(await potreroGuardado()).toBe("Mismo día, después");
});

test("sin cambios de potrero en el historial, no toca el potrero", async () => {
  await put("animals", animal("Norte"));
  await put("events", { ...cambio("e1", "2026-01-01", ""), tipo: "Vacuna" });
  await loadAll();
  await sincronizarPotrero("a1");
  expect(await potreroGuardado()).toBe("Norte");
});
