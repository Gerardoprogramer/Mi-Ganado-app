// M-1: restaurar valida forma y tipos de cada campo y rechaza el archivo entero ante cualquier error.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import { expect, test } from "vitest";
import { leerRespaldo } from "../src/backup/restore";
import { RespaldoInvalido } from "../src/backup/validar";

const base = () => JSON.parse(TEXTO);
/** Respaldo del fixture con un cambio aplicado. */
const con = (cambio: (d: any) => void) => {
  const d = base();
  cambio(d);
  return JSON.stringify(d);
};
const rechaza = (texto: string, campo: RegExp) => {
  expect(() => leerRespaldo(texto)).toThrow(RespaldoInvalido);
  expect(() => leerRespaldo(texto)).toThrow(campo);
};

test("el respaldo v1 real pasa la validación sin perder ni cambiar nada", () => {
  expect(JSON.stringify(leerRespaldo(TEXTO))).toBe(JSON.stringify(base()));
});

test("exploit: fecha numérica que rompía el render en forma persistente", () => {
  rechaza(
    con((d) => {
      d.reminders[0].fecha = 5;
    }),
    /reminders\[0\]\.fecha/,
  );
});

test('hecho tiene que ser verdadero/falso ("false" en texto contaba como hecho)', () => {
  rechaza(
    con((d) => {
      d.reminders[0].hecho = "false";
    }),
    /reminders\[0\]\.hecho/,
  );
});

test("rechaza ids y fechas que no tienen el formato de la app", () => {
  rechaza(
    con((d) => {
      d.animals[0].id = '"><img src=x onerror=alert(1)>';
    }),
    /animals\[0\]\.id/,
  );
  rechaza(
    con((d) => {
      d.events[0].animalId = "a 1";
    }),
    /events\[0\]\.animalId/,
  );
  rechaza(
    con((d) => {
      d.animals[0].portadaId = 7;
    }),
    /animals\[0\]\.portadaId/,
  );
  rechaza(
    con((d) => {
      d.photos[0].fecha = '2026-01-01"><b>';
    }),
    /photos\[0\]\.fecha/,
  );
  rechaza(
    con((d) => {
      d.events[0].fecha = "2026-02-30";
    }),
    /events\[0\]\.fecha/,
  );
  rechaza(
    con((d) => {
      d.animals[0].nacimiento = null;
    }),
    /animals\[0\]\.nacimiento/,
  );
});

test("rechaza valores fuera de las listas de la app", () => {
  rechaza(
    con((d) => {
      d.animals[0].sexo = "X";
    }),
    /sexo/,
  );
  rechaza(
    con((d) => {
      d.animals[0].estado = "robado";
    }),
    /estado/,
  );
  rechaza(
    con((d) => {
      d.events[0].tipo = "<script>";
    }),
    /tipo/,
  );
  rechaza(
    con((d) => {
      d.version = 2;
    }),
    /version/,
  );
  rechaza(
    con((d) => {
      d.app = "otra";
    }),
    /app/,
  );
});

test("rechaza forma incorrecta: listas que no son listas, filas que no son objetos, ids repetidos", () => {
  rechaza(
    con((d) => {
      d.animals = { length: 1 };
    }),
    /animals/,
  );
  rechaza(
    con((d) => {
      delete d.photos;
    }),
    /photos/,
  );
  rechaza(
    con((d) => {
      d.events[1] = "hola";
    }),
    /events\[1\]/,
  );
  rechaza(
    con((d) => {
      d.reminders[1].id = d.reminders[0].id;
    }),
    /id repetido/,
  );
  rechaza("[]", /respaldo/);
  rechaza("no es json", /JSON/);
});

test("rechaza textos demasiado largos", () => {
  rechaza(
    con((d) => {
      d.animals[0].arete = "9".repeat(201);
    }),
    /arete/,
  );
});

test("descarta campos desconocidos y __proto__ sin contaminar prototipos", () => {
  // Texto a mano: JSON.stringify no escribe "__proto__" como clave propia.
  const texto = TEXTO.replace(
    /"arete":\s*"1234"/,
    '"arete":"1234","__proto__":{"contaminado":true},"extra":"x"',
  );
  expect(texto).not.toBe(TEXTO);
  const a = leerRespaldo(texto).animals[0] as unknown as Record<string, unknown>;
  expect(Object.keys(a)).not.toContain("extra");
  expect(Object.getPrototypeOf(a)).toBe(Object.prototype);
  expect(({} as Record<string, unknown>).contaminado).toBeUndefined();
});

test("respaldos viejos: events y reminders pueden faltar; nota y creado de la foto también", () => {
  const d = leerRespaldo(
    con((d) => {
      delete d.events;
      delete d.reminders;
      delete d.photos[0].nota;
      delete d.photos[0].creado;
    }),
  );
  expect(d.events).toEqual([]);
  expect(d.reminders).toEqual([]);
  expect(d.photos[0].nota).toBe("");
  expect(typeof d.photos[0].creado).toBe("number");
});
