// A-1: ids y fechas que vienen de un respaldo (o que ya están en la base) no pueden romper
// el HTML. Cada vista o plantilla se arma con datos envenenados y se revisa que la carga
// quede escapada como texto y que no aparezca ningún elemento nuevo.
import { beforeEach, expect, test } from "vitest";
import { S } from "../src/state";
import type { Animal, Evento, Foto, Recordatorio } from "../src/model/types";
import { viewAnimal } from "../src/views/animal";
import { viewForm } from "../src/views/form";
import { animalCard } from "../src/views/list";
import { viewPend } from "../src/views/pendientes";
import { remRow } from "../src/views/common";
import { eventSheetHTML } from "../src/sheets/event";
import { remSheetHTML } from "../src/sheets/reminder";
import { editFotoHTML } from "../src/ui/lightbox";

/** Carga típica: cierra el atributo y mete una imagen con onerror. */
const X = '"><img src=x onerror=alert(document.domain)>';
const FX = "2026-01-01" + X;

const animal = (o: Partial<Animal> = {}): Animal => ({
  id: X,
  creado: 1,
  portadaId: X,
  arete: "1",
  nombre: "Lola",
  areteOficial: "",
  sexo: "H",
  raza: "",
  nacimiento: FX,
  madre: "",
  padre: "",
  potrero: "",
  estado: "finca",
  estadoFecha: FX,
  estadoNota: "",
  notas: "",
  ...o,
});
const foto: Foto = {
  id: X,
  animalId: X,
  fecha: FX,
  nota: X,
  thumb: new Blob(["x"], { type: "image/jpeg" }),
  creado: 1,
};
const evento: Evento = {
  id: X,
  animalId: X,
  tipo: X,
  fecha: FX,
  detalle: X,
  peso: X,
  potrero: X,
  creado: 1,
};
const rec: Recordatorio = {
  id: X,
  animalId: X,
  fecha: FX,
  texto: X,
  hecho: false,
  hechoFecha: FX,
  creado: 1,
};

/** Sin la etiqueta inyectada y con la carga convertida en texto. */
function sinInyeccion(html: string) {
  expect(html).not.toContain("<img src=x");
  expect(html).toContain("&quot;&gt;&lt;img src=x onerror=alert(document.domain)&gt;");
}

beforeEach(() => {
  S.animals = [animal()];
  S.photos = [foto];
  S.events = [evento];
  S.reminders = [rec, { ...rec, hecho: true }];
});

test("lista del hato: id del animal en el href", () => sinInyeccion(animalCard(S.animals[0])));
test("ficha: ids de animal, foto, registro y recordatorio, y fechas", () =>
  sinInyeccion(viewAnimal(X)));
test("ficha sin fotos ni registros", () => {
  S.photos = [];
  S.events = [];
  sinInyeccion(viewAnimal(X));
});
test("formulario de edición: id en el botón de volver", () => sinInyeccion(viewForm(X)));
test("pendientes: animalId e id del recordatorio", () => {
  S.animals = [animal({ estado: "finca" })];
  sinInyeccion(viewPend());
  sinInyeccion(remRow(rec, true));
  sinInyeccion(remRow({ ...rec, hecho: true }));
});
test("hoja de registro: fecha en value", () => sinInyeccion(eventSheetHTML(evento, [X], true)));
test("hoja de recordatorio: fecha en value", () => sinInyeccion(remSheetHTML(rec, true)));
test("hoja de editar foto: fecha en value", () => sinInyeccion(editFotoHTML(foto)));
