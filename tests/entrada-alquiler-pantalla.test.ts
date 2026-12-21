// @vitest-environment jsdom
// Entrada anotada al salir, en pantalla (la app de verdad en jsdom): el aviso se ve antes de guardar en
// la hoja de registro, en el formulario del animal y en Revisar de «Registrar a varios», y lo que se
// guarda es lo que dijo. Un cambio HACIA el mismo potrero no la anota (caso no cubierto). Deshacer en
// grupo cuenta y borra la entrada con la salida. «Algo cambió» entre Revisar y Guardar no guarda nada.
// Hoy: 1 mar 2026, la salida del ejemplo del informe (A por días ₡9000 desde el 5 ene → 9000, 7714, 0).
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { dibujada, fallasAxe, ir, marcaDibujo, montarApp, tocar } from "./a11y-entorno";
import { cerrarHojas } from "../src/ui/sheet";
import { loadAll, S, ui } from "../src/state";
import { enTransaccion, put } from "../src/db/idb";
import { calcular, contexto, datosDe, DETALLE_ENTRADA, periodos } from "../src/model/alquiler";
import { fijarDia, filas, hastaQue, hojaAbierta } from "./helpers";
import type { Animal, Potrero, PotreroAlquilado } from "../src/model/types";

const alquilado = (id: string, nombre: string): Potrero => ({
  id,
  creado: 1,
  nombre,
  tipo: "alquilado",
  archivado: false,
  tarifa: 9000,
  diaPago: 5,
  modo: "prorrateo",
  desde: "2026-01-05",
  hasta: "",
  alDiaHasta: "",
});
const AVISO =
  "No tenía fecha de entrada a Potrero alquilado: se anota que entró el 5 ene 2026 (desde ese día ya se cobraba), con el detalle «Entrada anotada al salir (no tenía fecha)». Si sabes la fecha real, corrígela en su historial.";

beforeAll(montarApp);
beforeEach(async () => {
  fijarDia(2026, 3, 1);
  await montarApp();
  await enTransaccion(["potreros", "animals"], (w) => {
    w.put("potreros", alquilado("pa", "Potrero alquilado"));
    w.put("potreros", alquilado("pc", "Potrero C"));
    w.put("animals", {
      ...S.animals.find((a) => a.id === "a1")!,
      id: "z1",
      creado: new Date(2026, 0, 1, 12).getTime(),
      arete: "901",
      nombre: "",
      notas: "",
      potreroId: "pa",
      estado: "finca",
      estadoFecha: "",
      estadoNota: "",
      origen: "",
    } satisfies Animal);
  });
  await loadAll();
  await ir("");
});
afterEach(() => {
  ui.registrar = null;
  cerrarHojas();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const cambiar = (sel: string, v: string, ev: "input" | "change" = "change") => {
  const i = $<HTMLInputElement | HTMLSelectElement>(sel)!;
  i.value = v;
  i.dispatchEvent(new Event(ev, { bubbles: true }));
};
const ultimaHoja = () => {
  const hs = document.querySelectorAll(".overlay");
  return hs[hs.length - 1] as HTMLElement | undefined;
};
/** Montos de los 3 primeros períodos de «Potrero alquilado» al 15 jun, con lo que hay en la base. */
async function montos() {
  await loadAll();
  const p = S.potreros.find((x) => x.id === "pa") as PotreroAlquilado;
  const it = periodos(p, []),
    c = contexto(S.animals, S.events, S.movimientos);
  return [0, 1, 2].map(() => calcular(datosDe(p, it.next().value), c, "2026-06-15").monto);
}
const delAnimal = async () =>
  (await filas("events"))
    .filter((e) => e.animalId === "z1")
    .map((e) => [e.fecha, e.potreroId, e.detalle])
    .sort((x, y) => x.join().localeCompare(y.join()));

test("hoja de registro: el aviso sale al elegir el potrero, y se guarda lo que dijo", async () => {
  await ir("animal-z1");
  tocar('[data-act="ev-new"]');
  await hastaQue(hojaAbierta, "abrir la hoja de registro");
  const aviso = $(".sheet #e-entrada")!;
  expect(aviso.hidden).toBe(true);
  cambiar(".sheet #e-tipo", "Cambio de potrero");
  // Sin potrero escrito es «Sin potrero»: también sale de Potrero alquilado.
  expect(aviso.hidden).toBe(false);
  // Hacia el mismo potrero no es una salida: no se anota (caso no cubierto).
  cambiar(".sheet #e-pot", "Potrero alquilado", "input");
  expect(aviso.hidden).toBe(true);
  cambiar(".sheet #e-pot", "Potrero C", "input");
  expect(aviso.hidden).toBe(false);
  expect(aviso.textContent).toBe(AVISO);
  // El mismo día de la entrada no hay días que salvar: no se anota.
  cambiar(".sheet #e-fecha", "2026-01-05");
  expect(aviso.hidden).toBe(true);
  cambiar(".sheet #e-fecha", "2026-03-01");
  expect(aviso.hidden).toBe(false);
  expect(await fallasAxe(ultimaHoja())).toEqual([]);
  const r = marcaDibujo();
  $<HTMLFormElement>(".sheet form")!.requestSubmit();
  await hastaQue(() => !$(".overlay") && r(), "guardar el registro");
  expect(await delAnimal()).toEqual([
    ["2026-01-05", "pa", DETALLE_ENTRADA],
    ["2026-03-01", "pc", ""],
  ]);
  expect(S.animals.find((a) => a.id === "z1")!.potreroId).toBe("pc");
  expect(await montos()).toEqual([9000, 7714, 0]);
  // La entrada se ve en el historial y se edita como cualquier registro.
  await ir("animal-z1");
  expect($("#app")!.textContent).toContain(DETALLE_ENTRADA);
});

test("hoja: editar un registro que ya existe no anota entrada (caso no cubierto)", async () => {
  await put("events", {
    id: "n1",
    animalId: "z1",
    tipo: "Nota",
    fecha: "2026-02-20",
    detalle: "",
    peso: "",
    potreroId: "",
    creado: 5,
  });
  await loadAll();
  const { eventSheet } = await import("../src/sheets/event");
  eventSheet(
    "z1",
    S.events.find((e) => e.id === "n1"),
  );
  await hastaQue(hojaAbierta, "abrir la hoja de editar");
  expect($(".sheet #e-entrada")).toBeNull();
  cambiar(".sheet #e-tipo", "Cambio de potrero");
  cambiar(".sheet #e-pot", "Potrero C", "input");
  const r = marcaDibujo();
  $<HTMLFormElement>(".sheet form")!.requestSubmit();
  await hastaQue(() => !$(".overlay") && r(), "guardar el registro");
  expect(await delAnimal()).toEqual([["2026-02-20", "pc", ""]]);
});

test("formulario: el aviso sale bajo «Potrero actual» al escribir otro, y se guarda lo que dijo", async () => {
  await ir("editar-z1");
  const aviso = $("#f-entrada")!;
  expect(aviso.hidden).toBe(true);
  cambiar("#f-pot", "Potrero C", "input");
  expect(aviso.hidden).toBe(false);
  expect(aviso.textContent).toBe(AVISO);
  cambiar("#f-pot", "Potrero alquilado", "input");
  expect(aviso.hidden).toBe(true);
  cambiar("#f-pot", "Potrero C", "input");
  expect(await fallasAxe()).toEqual([]);
  $<HTMLFormElement>("#fa")!.requestSubmit();
  await hastaQue(() => dibujada("#animal-z1"), "guardar y abrir la ficha");
  expect(await delAnimal()).toEqual([
    ["2026-01-05", "pa", DETALLE_ENTRADA],
    ["2026-03-01", "pc", ""],
  ]);
  expect(await montos()).toEqual([9000, 7714, 0]);
});

test("formulario de un animal nuevo: no hay aviso (no sale de ningún lado)", async () => {
  await ir("nuevo");
  expect($("#f-entrada")).toBeNull();
});

/** Registrar a varios hasta Revisar: z1 a Potrero C el 1 mar. */
async function hastaRevisar() {
  await ir("registrar");
  const c = $<HTMLInputElement>('.r-elegir[data-id="z1"]')!;
  c.checked = true;
  c.dispatchEvent(new Event("change", { bubbles: true }));
  tocar('[data-act="reg-paso"][data-v="2"]');
  await hastaQue(() => $('input[name="r-tipo"]'), "ir al paso 2");
  const r = $<HTMLInputElement>('input[name="r-tipo"][value="Cambio de potrero"]')!;
  r.checked = true;
  r.dispatchEvent(new Event("change", { bubbles: true }));
  cambiar("#r-destino", "pc");
  tocar('[data-act="reg-paso"][data-v="3"]');
  await hastaQue(() => $('[data-act="reg-guardar"]'), "ir a Revisar");
}

test("grupo: Revisar muestra la entrada; guardar la anota y deshacer la borra con la salida", async () => {
  await hastaRevisar();
  const e = $(".entradas-lote")!;
  expect(e.querySelector("h2")!.textContent).toBe("Entradas que se anotan");
  expect(e.querySelector("p")!.textContent).toBe(
    "1 animal no tenía fecha de entrada a Potrero alquilado: se anota su entrada el día desde el que ya se cobraba, con el detalle «Entrada anotada al salir (no tenía fecha)». Así los días que estuvo ahí se siguen cobrando. Si sabes la fecha real, corrígela en su historial.",
  );
  expect(e.querySelector(".row")!.textContent).toBe(
    "Arete 901Entró a Potrero alquilado el 5 ene 2026",
  );
  expect(await fallasAxe()).toEqual([]);
  tocar('[data-act="reg-guardar"]');
  await hastaQue(() => S.ultimoLote !== null && !location.hash.startsWith("#registrar"), "guardar");
  expect(await delAnimal()).toEqual([
    ["2026-01-05", "pa", DETALLE_ENTRADA],
    ["2026-03-01", "pc", ""],
  ]);
  expect(await montos()).toEqual([9000, 7714, 0]);

  await ir("registrar");
  tocar('[data-act="reg-deshacer"]');
  await hastaQue(ultimaHoja, "pregunta de deshacer");
  expect(ultimaHoja()!.textContent).toContain("También se borra 1 entrada anotada al salir.");
  const r = marcaDibujo();
  (ultimaHoja()!.querySelector('[data-x="y"]') as HTMLElement).click();
  await hastaQue(() => !ultimaHoja() && S.ultimoLote === null && r(), "deshacer");
  expect($("#toast")!.textContent).toBe(
    "Se deshizo: 1 cambio de potrero borrado y 1 entrada anotada al salir, cada animal volvió a su potrero",
  );
  expect(await delAnimal()).toEqual([]);
  expect(S.animals.find((a) => a.id === "z1")!.potreroId).toBe("pa");
  expect(await montos()).toEqual([9000, 9000, 9000]);
});

test("grupo: si algo cambió entre Revisar y Guardar, «Algo cambió: vuelve a Revisar» y nada se guarda", async () => {
  await hastaRevisar();
  // Mientras tanto (otra pestaña), a z1 se le anota su entrada a Potrero alquilado.
  await put("events", {
    id: "ya",
    animalId: "z1",
    tipo: "Cambio de potrero",
    fecha: "2026-01-20",
    detalle: "",
    peso: "",
    potreroId: "pa",
    creado: 5,
  });
  tocar('[data-act="reg-guardar"]');
  await hastaQue(
    () => ultimaHoja()?.textContent?.includes("Algo cambió: vuelve a Revisar."),
    "avisar que algo cambió",
  );
  expect(ultimaHoja()!.textContent).toContain("No se guardó nada.");
  expect(await delAnimal()).toEqual([["2026-01-20", "pa", ""]]);
  expect(S.ultimoLote).toBeNull();
  // Revisar ya no ofrece la entrada: z1 ya tiene una.
  expect(location.hash).toBe("#registrar");
  await hastaQue(() => !$(".entradas-lote"), "Revisar sin la entrada");
});
