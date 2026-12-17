// ¿Este navegador guarda fotos (Blob) en IndexedDB? La prueba de src/db/blobs.ts: con un IndexedDB que
// sí los guarda dice que sí y no deja la base de prueba; con uno que no (error al guardar, o la
// transacción colgada como en el WebKit de Playwright para Windows) dice que no, sin quedarse esperando.
import { expect, test, vi } from "vitest";
import { BASE_PRUEBA, guardaFotos, probarBlobs, usarPrueba } from "../src/db/blobs";

test("con un IndexedDB que guarda Blob dice que sí, y borra la base de prueba", async () => {
  expect(await probarBlobs(indexedDB, 2000)).toBe(true);
  // El borrado se pide al terminar; se espera a que se cumpla.
  await new Promise((r) => setTimeout(r, 20));
  const bases = await indexedDB.databases();
  expect(bases.map((b) => b.name)).not.toContain(BASE_PRUEBA);
});

/**
 * IndexedDB falso: `open` responde con una base. Al guardar se llama a `tx` con la transacción; al leer
 * se entrega `leido`.
 */
function idbFalso(tx: (t: Record<string, unknown>) => void, leido?: unknown): IDBFactory {
  return {
    open: () => {
      const r: Record<string, unknown> = {};
      queueMicrotask(() => {
        r.result = {
          close: () => {},
          transaction: () => {
            const t: Record<string, unknown> = {};
            t.objectStore = () => ({
              put: () => tx(t),
              get: () => {
                const g: Record<string, unknown> = { result: leido };
                queueMicrotask(() => (g.onsuccess as () => void)());
                return g;
              },
            });
            return t;
          },
        };
        (r.onsuccess as () => void)();
      });
      return r;
    },
    deleteDatabase: () => ({}),
  } as unknown as IDBFactory;
}

test("si la transacción se queda colgada, a los ms pedidos dice que no", async () => {
  const t0 = Date.now();
  expect(
    await probarBlobs(
      idbFalso(() => {}),
      50,
    ),
  ).toBe(false);
  expect(Date.now() - t0).toBeLessThan(1000);
});

test("si el navegador no acepta Blob (DataCloneError) dice que no", async () => {
  const idb = idbFalso(() => {
    throw new DOMException("no", "DataCloneError");
  });
  expect(await probarBlobs(idb, 2000)).toBe(false);
});

test("si la transacción se aborta dice que no", async () => {
  const idb = idbFalso((t) => queueMicrotask(() => (t.onabort as () => void)()));
  expect(await probarBlobs(idb, 2000)).toBe(false);
});

test("si lo que se lee no es el mismo Blob dice que no", async () => {
  // Se guarda "bien", pero al leer vuelve algo que no es un Blob.
  const idb = idbFalso((t) => queueMicrotask(() => (t.oncomplete as () => void)()), { size: 1 });
  expect(await probarBlobs(idb, 2000)).toBe(false);
});

test("sin IndexedDB, o si open falla, dice que no", async () => {
  expect(await probarBlobs(undefined, 2000)).toBe(false);
  const roto = {
    open: () => {
      throw new Error("SecurityError");
    },
    deleteDatabase: () => ({}),
  } as unknown as IDBFactory;
  expect(await probarBlobs(roto, 2000)).toBe(false);
});

/** Prueba falsa que responde, en orden, lo que diga `respuestas`. */
const prueba = (...respuestas: boolean[]) => {
  const p = vi.fn(async () => respuestas.shift() ?? false);
  usarPrueba(p);
  return p;
};

test("guardaFotos no prueba nada hasta que se usa, y recuerda el sí durante la sesión", async () => {
  const p = prueba(true);
  expect(p).not.toHaveBeenCalled();
  expect(await guardaFotos()).toBe(true);
  expect(await guardaFotos()).toBe(true);
  expect(p).toHaveBeenCalledTimes(1);
});

test("si la primera prueba dice que no, reintenta una vez: un celular lento no queda bloqueado", async () => {
  const p = prueba(false, true);
  expect(await guardaFotos()).toBe(true);
  expect(p).toHaveBeenCalledTimes(2);
});

test("si las dos dicen que no, bloquea y lo recuerda sin volver a probar", async () => {
  const p = prueba(false, false, true);
  expect(await guardaFotos()).toBe(false);
  expect(await guardaFotos()).toBe(false);
  expect(p).toHaveBeenCalledTimes(2);
});

test("dos usos a la vez esperan la misma prueba", async () => {
  const p = prueba(true);
  expect(await Promise.all([guardaFotos(), guardaFotos()])).toEqual([true, true]);
  expect(p).toHaveBeenCalledTimes(1);
});
