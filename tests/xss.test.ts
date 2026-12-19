// A-1: ids y fechas que vienen de un respaldo (o que ya están en la base) no pueden romper
// el HTML. Cada vista o plantilla se arma con datos envenenados y se revisa que la carga
// quede escapada como texto y que no aparezca ningún elemento nuevo.
import { beforeEach, expect, test, vi } from "vitest";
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
import { viewList } from "../src/views/list";
import { viewPotreros } from "../src/views/potreros";
import { viewPotrero } from "../src/views/potrero";
import type { Categoria, Movimiento, Potrero } from "../src/model/types";
import { viewCuentas, movimientoHTML } from "../src/views/cuentas";
import { viewCategorias } from "../src/views/categorias";
import { movimientoSheetHTML, categoriasHTML } from "../src/sheets/movimiento";
import { categoriaHTML } from "../src/sheets/categoria";
import { ui } from "../src/state";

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
  potreroId: "",
  estado: "finca",
  estadoFecha: FX,
  estadoNota: "",
  notas: "",
  origen: "",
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
  potreroId: X,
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
  S.potreros = [];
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
test("hoja de registro: fecha en value", () =>
  sinInyeccion(eventSheetHTML({ ...evento, potrero: X }, [X], true)));
test("hoja de recordatorio: fecha en value", () => sinInyeccion(remSheetHTML(rec, true)));
test("hoja de editar foto: fecha en value", () => sinInyeccion(editFotoHTML(foto)));

// Potreros: el nombre lo escribe el usuario o viene de un respaldo; el id puede venir de un respaldo.
const potrero: Potrero = { id: X, creado: 1, nombre: X, tipo: "propio", archivado: false };
const otro: Potrero = { id: X + "2", creado: 1, nombre: X + "2", tipo: "propio", archivado: false };
test("potrero envenenado (id y nombre) en lista, filtro, ficha, historial, formularios y pantalla Potreros", () => {
  // La lista mira si es una pestaña de iOS: en Node no hay matchMedia ni navigator de verdad.
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
  S.potreros = [potrero, otro];
  S.animals = [animal({ potreroId: X })];
  S.events = [{ ...evento, tipo: "Cambio de potrero", potreroId: X }];
  sinInyeccion(animalCard(S.animals[0]));
  sinInyeccion(viewList());
  sinInyeccion(viewAnimal(X));
  sinInyeccion(viewForm(X));
  sinInyeccion(viewPotreros());
  sinInyeccion(viewPotrero(X));
  sinInyeccion(eventSheetHTML({ ...evento, potrero: X }, [X], true));
});

// Cuentas: el detalle y el nombre de la categoría los escribe el usuario o vienen de un respaldo,
// igual que los ids y la fecha.
const categoria: Categoria = { id: X, creado: 1, nombre: X, tipo: "gasto", archivada: false };
const movimiento: Movimiento = {
  id: X,
  creado: 1,
  tipo: "gasto",
  fecha: "2026-01-01",
  monto: 1500,
  categoriaId: X,
  detalle: X,
  animalId: "",
  origen: "manual",
  refId: "",
};
test("cuentas envenenadas (detalle, nombre e id de categoría, id del movimiento) en Cuentas, Categorías y sus hojas", () => {
  S.categorias = [categoria, { ...categoria, id: X + "2", archivada: true }];
  S.movimientos = [movimiento];
  ui.periodo = { tipo: "rango", desde: "2026-01-01", hasta: "2026-01-31" };
  sinInyeccion(viewCuentas("2026-01-15"));
  sinInyeccion(movimientoHTML(movimiento));
  sinInyeccion(viewCategorias());
  sinInyeccion(movimientoSheetHTML("gasto", movimiento, [categoria]));
  sinInyeccion(categoriasHTML([categoria], X));
  sinInyeccion(categoriaHTML(categoria, 1));
  // El rango también viene de la pantalla: una fecha rara en el value no rompe el campo.
  ui.periodo = { tipo: "rango", desde: FX, hasta: FX };
  sinInyeccion(viewCuentas("2026-01-15"));
});

// Compras y ventas: comprador, notas, arete y nombre copiados en la venta, ids de la venta y del
// animal, y el precio de compra en la ficha y el formulario.
test("ventas envenenadas (comprador, notas, arete, nombre, ids) en la venta, la ficha, el formulario y Cuentas", async () => {
  const { viewVenta, viewVerVenta, listaElegirHTML, gananciaHTML } =
    await import("../src/views/venta");
  const { borradorVenta } = await import("../src/model/ventas");
  const a = animal({ arete: X, nombre: X, estado: "vendido", origen: "comprado" });
  const venta = {
    id: X,
    creado: 1,
    fecha: "2026-01-01",
    comprador: X,
    notas: X,
    total: 549788,
    movimientoId: "venta_" + X,
    lineas: [
      { animalId: X, arete: X, nombre: X, pesoDecimas: 4525, precioKilo: 1215, monto: 549788 },
    ],
  };
  const compra = {
    ...movimiento,
    id: "compra_" + X,
    categoriaId: "fija-compra-animales",
    animalId: X,
    origen: "compra" as const,
    detalle: "",
  };
  const ingreso = {
    ...movimiento,
    id: "venta_" + X,
    tipo: "ingreso" as const,
    categoriaId: "fija-venta-animales",
    origen: "venta" as const,
    refId: X,
    detalle: X,
  };
  S.animals = [a, animal({ id: "b" + X, arete: X, nombre: X })];
  S.events = [{ ...evento, animalId: "b" + X, tipo: "Peso", peso: "452,5", fecha: "2026-01-01" }];
  S.ventas = [venta];
  S.movimientos = [compra, ingreso];
  S.categorias = [];
  sinInyeccion(viewVerVenta(X));
  sinInyeccion(viewAnimal(X));
  sinInyeccion(viewForm(X));
  sinInyeccion(movimientoHTML(compra));
  sinInyeccion(movimientoHTML(ingreso));
  expect(gananciaHTML(549788, X)).not.toContain("<img");
  const b = borradorVenta("2026-01-01", ["b" + X]);
  b.q = X;
  b.general = X;
  b.comprador = X;
  b.notas = X;
  b.fecha = FX;
  b.lineas["b" + X] = { peso: X, precio: X, tocado: true };
  for (const paso of [1, 2, 3] as const) sinInyeccion(viewVenta({ ...b, paso }, X));
  sinInyeccion(listaElegirHTML({ ...b, q: "" }));
  b.lineas["b" + X] = { peso: "452,5", precio: "1215", tocado: true };
  sinInyeccion(viewVenta({ ...b, paso: 3 }, X));
  S.ventas = [];
  S.movimientos = [];
  S.events = [];
});

// Alquiler: nombre e id del potrero (en Pendientes, la hoja de pagar, la del pago, Cuentas y la
// pantalla del potrero), arete y nombre de los animales en el detalle y las marcas, y el detalle del gasto.
test("alquiler envenenado (potrero, animales, detalle del gasto, fechas) en Pendientes, las hojas de pago, Cuentas y el potrero", async () => {
  const { pagarHTML, pagoHTML, buscarPorPagar, avisoDaria } = await import("../src/sheets/pago");
  const { gastoDeAlquiler, armarPago } = await import("../src/model/alquiler");
  const alquilado: Potrero = {
    id: X,
    creado: 1,
    nombre: X,
    tipo: "alquilado",
    archivado: false,
    tarifa: 10000,
    diaPago: 31,
    modo: "prorrateo",
    desde: "2026-01-01",
    hasta: FX,
    alDiaHasta: FX,
  };
  // Uno sin fecha de entrada (se marca con enlace a su ficha) y uno vendido sin fecha de salida
  // (enlace al formulario).
  S.potreros = [{ ...alquilado, hasta: "", alDiaHasta: "" }];
  S.animals = [
    animal({ arete: X, nombre: X, potreroId: X, nacimiento: "", estadoFecha: "" }),
    animal({ id: "b" + X, arete: X, nombre: X, potreroId: X, estado: "vendido", estadoFecha: "" }),
  ];
  S.events = [
    { ...evento, animalId: "b" + X, tipo: "Cambio de potrero", potreroId: X, fecha: "2026-01-05" },
    { ...evento, animalId: "b" + X, tipo: "Nota", potreroId: "", fecha: "2026-01-20" },
  ];
  S.reminders = [];
  S.movimientos = [];
  S.pagosAlquiler = [];
  S.categorias = [];
  const hoy = "2026-03-05";
  sinInyeccion(viewPend(hoy));
  const x = buscarPorPagar("alq_" + X + "_20260131", hoy)!;
  expect(x).not.toBeNull();
  const html = pagarHTML(x, hoy);
  sinInyeccion(html);
  expect(html).toContain('href="#animal-&quot;&gt;&lt;img');
  expect(html).toContain('href="#editar-b&quot;&gt;&lt;img');
  const pg = armarPago(x, 9000, "2026-02-01", 1);
  const m = { ...gastoDeAlquiler(pg), detalle: X };
  S.pagosAlquiler = [pg];
  S.movimientos = [m];
  sinInyeccion(pagoHTML(pg, m, 1234));
  // El aviso «daría» solo lleva montos (números de la app).
  expect(avisoDaria(1234, 9000)).not.toContain("<img");
  ui.periodo = { tipo: "rango", desde: "2026-01-01", hasta: "2026-12-31" };
  sinInyeccion(viewCuentas(hoy));
  S.potreros = [alquilado];
  sinInyeccion(viewPotrero(X));
  sinInyeccion(viewPotreros());
});
