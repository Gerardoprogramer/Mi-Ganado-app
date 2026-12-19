import { beforeEach, expect, test } from "vitest";
import { baseNueva, conexion } from "./helpers";

beforeEach(baseNueva);

test("el esquema no cambia: nombre, versión, tablas, claves e índices", () => {
  const db = conexion();
  expect(db.name).toBe("mi-ganado");
  expect(db.version).toBe(7);
  const tx = db.transaction([...db.objectStoreNames]);
  const esquema = Object.fromEntries(
    [...db.objectStoreNames].map((n) => {
      const s = tx.objectStore(n);
      return [
        n,
        { keyPath: s.keyPath, indices: [...s.indexNames].map((i) => [i, s.index(i).keyPath]) },
      ];
    }),
  );
  expect(esquema).toEqual({
    animals: { keyPath: "id", indices: [] },
    categorias: { keyPath: "id", indices: [] },
    etapa: { keyPath: "id", indices: [] },
    events: { keyPath: "id", indices: [["animalId", "animalId"]] },
    full: { keyPath: "id", indices: [] },
    meta: { keyPath: "k", indices: [] },
    movimientos: {
      keyPath: "id",
      indices: [
        ["animalId", "animalId"],
        ["fecha", "fecha"],
      ],
    },
    photos: { keyPath: "id", indices: [["animalId", "animalId"]] },
    potreros: { keyPath: "id", indices: [] },
    reminders: { keyPath: "id", indices: [["animalId", "animalId"]] },
    ventas: { keyPath: "id", indices: [] },
    pagosAlquiler: { keyPath: "id", indices: [] },
  });
});
