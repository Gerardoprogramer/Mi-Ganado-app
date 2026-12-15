import { beforeEach, expect, test } from "vitest";
import { db } from "../src/db/idb.js";
import { baseNueva } from "./helpers.js";

beforeEach(baseNueva);

test("el esquema v1 no cambia: nombre, versión, tablas, claves e índices", () => {
  expect(db.name).toBe("mi-ganado");
  expect(db.version).toBe(1);
  const tx = db.transaction([...db.objectStoreNames]);
  const esquema = Object.fromEntries([...db.objectStoreNames].map(n => {
    const s = tx.objectStore(n);
    return [n, { keyPath: s.keyPath, indices: [...s.indexNames].map(i => [i, s.index(i).keyPath]) }];
  }));
  expect(esquema).toEqual({
    animals: { keyPath: "id", indices: [] },
    events: { keyPath: "id", indices: [["animalId", "animalId"]] },
    full: { keyPath: "id", indices: [] },
    meta: { keyPath: "k", indices: [] },
    photos: { keyPath: "id", indices: [["animalId", "animalId"]] },
    reminders: { keyPath: "id", indices: [["animalId", "animalId"]] },
  });
});
