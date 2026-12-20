// @vitest-environment jsdom
// Lo que la app deja escribir tiene que poder restaurarse después: los topes de los campos (largo de
// los textos, fechas y números) no pueden pasar los del validador del respaldo (backup/validar.ts).
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { montarApp } from "./a11y-entorno";
import { viewForm } from "../src/views/form";
import { eventSheetHTML } from "../src/sheets/event";
import { remSheetHTML } from "../src/sheets/reminder";
import { editFotoHTML } from "../src/ui/lightbox";
import { validarRespaldo } from "../src/backup/validar";
import { addDays, addMonths, today } from "../src/lib/dates";
import type { AnimalConTexto, EventoConTexto, Foto, Recordatorio } from "../src/model/types";
import { fijarDia } from "./helpers";

beforeAll(montarApp);
// «Hoy» fijo: la prueba compara con today() y no depende del reloj real (ni de la medianoche).
beforeEach(() => {
  fijarDia(2026, 12, 15);
});
afterEach(() => vi.useRealTimers());

const caja = (html: string) => {
  const d = document.createElement("div");
  d.innerHTML = html;
  return d;
};
const formAnimal = () => caja(viewForm(null));
const formRegistro = () =>
  caja(
    eventSheetHTML(
      { tipo: "Vacuna", fecha: "2026-03-10", detalle: "", peso: "", potrero: "" },
      [],
      false,
    ),
  );
const formRecordatorio = () => caja(remSheetHTML({ fecha: "2026-03-10", texto: "" }, false));
const formFoto = () =>
  caja(
    editFotoHTML({
      id: "p1",
      animalId: "a1",
      fecha: "2026-03-10",
      nota: "",
      thumb: new Blob(),
      creado: 1,
    }),
  );
const todos = () => [formAnimal(), formRegistro(), formRecordatorio(), formFoto()];

/** Campos de texto libre que se guardan (el buscador no se guarda). */
const camposTexto = (d: HTMLElement) =>
  [
    ...d.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input[name],textarea[name]"),
  ].filter(
    (i) =>
      i.tagName === "TEXTAREA" || ["text", "search", ""].includes(i.getAttribute("type") ?? ""),
  );
/** Largo máximo que deja escribir el campo (falla si no tiene). */
function tope(d: HTMLElement, nombre: string) {
  const i = d.querySelector<HTMLInputElement>('[name="' + nombre + '"]');
  const n = Number(i?.getAttribute("maxlength"));
  if (!i || !Number.isInteger(n) || n <= 0)
    throw new Error("El campo «" + nombre + "» no tiene maxlength");
  return n;
}

test("todo campo de texto que se guarda tiene maxlength", () => {
  for (const d of todos())
    for (const i of camposTexto(d))
      expect(Number(i.getAttribute("maxlength")), i.name).toBeGreaterThan(0);
});

/** Respaldo v1 con un animal, un registro, un recordatorio y una foto, con cada texto de `extra` caracteres más que su tope. */
function respaldoAlTope(extra: number) {
  const a = formAnimal(),
    e = formRegistro(),
    r = formRecordatorio(),
    f = formFoto();
  const x = (d: HTMLElement, n: string) =>
    "🐄".repeat(Math.floor(tope(d, n) / 2)) + "x".repeat((tope(d, n) % 2) + extra);
  const animal: AnimalConTexto = {
    id: "a1",
    creado: 1,
    portadaId: null,
    sexo: "H",
    estado: "vendido",
    nacimiento: "",
    estadoFecha: "2026-01-01",
    arete: x(a, "arete"),
    nombre: x(a, "nombre"),
    areteOficial: x(a, "areteOficial"),
    raza: x(a, "raza"),
    madre: x(a, "madre"),
    padre: x(a, "padre"),
    potrero: x(a, "potrero"),
    estadoNota: x(a, "estadoNota"),
    notas: x(a, "notas"),
  };
  const ev: EventoConTexto = {
    id: "e1",
    animalId: "a1",
    tipo: "Vacuna",
    fecha: "2026-01-01",
    detalle: x(e, "detalle"),
    peso: "",
    potrero: x(e, "potrero"),
    creado: 1,
  };
  const rem: Recordatorio = {
    id: "r1",
    animalId: "a1",
    fecha: "2026-01-01",
    texto: x(r, "texto"),
    hecho: false,
    creado: 1,
  };
  const foto: Omit<Foto, "thumb"> & { data: string } = {
    id: "p1",
    animalId: "a1",
    fecha: "2026-01-01",
    nota: x(f, "nota"),
    creado: 1,
    data: "data:image/jpeg;base64,/9j/",
  };
  return {
    app: "mi-ganado",
    version: 1,
    fecha: "",
    animals: [animal],
    events: [ev],
    reminders: [rem],
    photos: [foto],
  };
}

test("un texto justo en el tope se restaura (con emojis, que cuentan doble), y uno más largo no: el tope es el mismo", () => {
  expect(() => validarRespaldo(respaldoAlTope(0))).not.toThrow();
  expect(() => validarRespaldo(respaldoAlTope(1))).toThrow();
});

test("las fechas solo aceptan años que el respaldo puede restaurar", () => {
  for (const d of todos())
    for (const i of d.querySelectorAll<HTMLInputElement>('input[type="date"]')) {
      expect(i.min, i.name).toBe("1900-01-01");
      expect(i.max, i.name).toBe("9999-12-31");
    }
  const conFecha = (fecha: string) => {
    const r = respaldoAlTope(0);
    r.events[0].fecha = fecha;
    return r;
  };
  expect(() => validarRespaldo(conFecha("1900-01-01"))).not.toThrow();
  expect(() => validarRespaldo(conFecha("9999-12-31"))).not.toThrow();
});

test("los números tienen tope, y en el tope dan una fecha que se puede restaurar", () => {
  const meses = formAnimal().querySelector<HTMLInputElement>('[name="meses"]')!;
  const rep = formRegistro().querySelector<HTMLInputElement>('[name="rep"]')!;
  const peso = formRegistro().querySelector<HTMLInputElement>('[name="peso"]')!;
  expect(rep.max).toBe("3650");
  expect(Number(meses.max)).toBeGreaterThan(0);
  expect(Number(peso.max)).toBeGreaterThan(0);
  // El peso se guarda como texto: en el tope, con un decimal, cabe en el largo que acepta el respaldo.
  expect((peso.max + ".9").length).toBeLessThanOrEqual(20);
  const r = respaldoAlTope(0);
  r.animals[0].nacimiento = addMonths(today(), -Number(meses.max));
  r.reminders[0].fecha = addDays(today(), Number(rep.max));
  expect(() => validarRespaldo(r)).not.toThrow();
});
