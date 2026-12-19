// Esquema de IndexedDB con migraciones numeradas.
// MIGRACIONES[i] lleva la base de la versión i a la i+1; DB_VERSION es cuántas hay.
// Nunca cambiar ni quitar una migración ya publicada: para cambiar algo, agregar otra al final.
// Una migración no borra datos del usuario.
// Cada una llama a `listo` cuando terminó todo lo suyo (las que recorren filas, al final del
// recorrido): la siguiente empieza recién ahí. Si no, al migrar varias versiones de una vez, una
// podría leer filas que otra todavía está cambiando y pisarlas (la v6 pisaba el potreroId de la v4).
// Ese aviso se agregó a las de antes sin cambiar lo que hacen.
import type { Foto } from "../model/types";
import { conPotreroId, PotrerosDeTexto } from "../model/potreros";

export const DB_NAME = "mi-ganado";

/**
 * Recibe la base y la transacción de la actualización (versionchange); todo lo que haga va dentro de
 * ella. Llama a `listo` cuando terminó.
 */
type Migracion = (d: IDBDatabase, tx: IDBTransaction, listo: () => void) => void;

/** v1: las tablas originales. */
const v1: Migracion = (d, _tx, listo) => {
  d.createObjectStore("animals", { keyPath: "id" });
  d.createObjectStore("photos", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("full", { keyPath: "id" });
  d.createObjectStore("events", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("reminders", { keyPath: "id" }).createIndex("animalId", "animalId");
  d.createObjectStore("meta", { keyPath: "k" });
  listo();
};

/**
 * v2: fotos con miniatura pero sin foto completa (un guardado que se cortó antes de que fuera atómico).
 * Se conservan: la miniatura se copia como foto completa, así se ven en el visor y entran al respaldo.
 * Sus ids quedan en meta "fotosSoloMiniatura" para avisarlo en la pantalla Respaldo. No se borra nada.
 */
const v2: Migracion = (_d, tx, listo) => {
  const fotos = tx.objectStore("photos"),
    full = tx.objectStore("full"),
    meta = tx.objectStore("meta");
  const k = full.getAllKeys();
  k.onsuccess = () => {
    const conCompleta = new Set(k.result),
      reparadas: string[] = [];
    const c = fotos.openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (cur) {
        const p = cur.value as Foto;
        if (!conCompleta.has(p.id) && p.thumb instanceof Blob) {
          full.put({ id: p.id, blob: p.thumb });
          reparadas.push(p.id);
        }
        cur.continue();
        return;
      }
      if (reparadas.length) meta.put({ k: "fotosSoloMiniatura", v: reparadas });
      listo();
    };
  };
};

/**
 * v3: tabla `etapa` para restaurar por partes. Las fotos del respaldo se revisan y guardan ahí en tandas;
 * al final una sola transacción las pasa a las tablas reales. Si la app se cierra a mitad, al abrir
 * se vacía y los datos de siempre quedan intactos (ver backup/restore.ts).
 */
const v3: Migracion = (d, _tx, listo) => {
  d.createObjectStore("etapa", { keyPath: "id" });
  listo();
};

/**
 * v4: potreros como tabla propia. Cada nombre distinto que había en `animals.potrero` y en
 * `events.potrero` (sin espacios en los bordes; los vacíos no) pasa a ser un potrero «propio», y cada
 * fila cambia su texto por `potreroId`, en el mismo lugar. Entran todas las filas, también las de
 * animales que ya no existen (datos sueltos): no se pierde ningún nombre. No une nombres que solo
 * cambian en mayúsculas; eso lo decide el usuario con «Unir potreros».
 * Si algo falla, la transacción de la actualización se cancela entera y la base queda en v3.
 */
const v4: Migracion = (d, tx, listo) => {
  const potreros = d.createObjectStore("potreros", { keyPath: "id" });
  const t = new PotrerosDeTexto();
  const pasar = (tabla: "animals" | "events", luego: () => void) => {
    const c = tx.objectStore(tabla).openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (!cur) return luego();
      const f = cur.value as { potrero?: unknown; creado?: unknown };
      cur.update(conPotreroId(f, t.id(f.potrero, f.creado)));
      cur.continue();
    };
  };
  pasar("animals", () =>
    pasar("events", () => {
      for (const p of t.potreros()) potreros.put(p);
      listo();
    }),
  );
};

/**
 * v5: cuentas. Tablas `categorias` (solo las propias; las fijas viven en el código) y `movimientos`
 * (gastos e ingresos, con índices por fecha y por animal). No cambia ninguna fila de antes.
 */
const v5: Migracion = (d, _tx, listo) => {
  d.createObjectStore("categorias", { keyPath: "id" });
  const m = d.createObjectStore("movimientos", { keyPath: "id" });
  m.createIndex("fecha", "fecha");
  m.createIndex("animalId", "animalId");
  listo();
};

/**
 * v6: compras y ventas. Tabla `ventas` (cada una con sus animales adentro), y `origen` "" (no se dijo)
 * en cada animal que no lo tiene, al final de la fila: los demás campos quedan igual y en su lugar.
 * También los animales con datos raros: no se revisa ni se cambia nada más.
 * Si algo falla, la transacción de la actualización se cancela entera y la base queda en v5.
 */
const v6: Migracion = (d, tx, listo) => {
  d.createObjectStore("ventas", { keyPath: "id" });
  const c = tx.objectStore("animals").openCursor();
  c.onsuccess = () => {
    const cur = c.result;
    if (!cur) return listo();
    const a = cur.value as Record<string, unknown>;
    if (!("origen" in a)) cur.update({ ...a, origen: "" });
    cur.continue();
  };
};

/**
 * v7: alquiler de potreros. Tabla `pagosAlquiler` (un período pagado, con la foto del cálculo), y
 * `archivado: false` al final de cada potrero que no lo tiene: todos los de antes quedan «propio» y
 * sin archivar. Los datos del alquiler van en el potrero solo cuando es alquilado. No toca nada más.
 * Si algo falla, la transacción de la actualización se cancela entera y la base queda en v6.
 */
const v7: Migracion = (d, tx, listo) => {
  d.createObjectStore("pagosAlquiler", { keyPath: "id" });
  const c = tx.objectStore("potreros").openCursor();
  c.onsuccess = () => {
    const cur = c.result;
    if (!cur) return listo();
    const p = cur.value as Record<string, unknown>;
    if (!("archivado" in p)) cur.update({ ...p, archivado: false });
    cur.continue();
  };
};

export const MIGRACIONES: readonly Migracion[] = [v1, v2, v3, v4, v5, v6, v7];
export const DB_VERSION = MIGRACIONES.length;

/**
 * Corre, en orden, las migraciones que faltan desde `oldVersion` (0 en una instalación nueva): cada
 * una empieza cuando la anterior avisó que terminó. Si una falla, se cancela la actualización entera
 * y la base queda en la versión que tenía.
 */
export function upgrade(d: IDBDatabase, tx: IDBTransaction, oldVersion: number) {
  const correr = (v: number) => {
    if (v >= MIGRACIONES.length) return;
    try {
      MIGRACIONES[v](d, tx, () => correr(v + 1));
    } catch (e) {
      try {
        tx.abort();
      } catch {
        /* ya se canceló */
      }
      throw e;
    }
  };
  correr(oldVersion);
}
