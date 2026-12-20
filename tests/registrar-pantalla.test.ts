// @vitest-environment jsdom
// «Registrar a varios» con la app de verdad en jsdom: los dos botones de entrada (lista del hato y
// pantalla de un potrero), elegir con búsqueda, filtros, «Marcar los N que se ven», «Quitar todos» y
// el contador; los errores de cada paso; Revisar (qué, fecha, a cuántos, recordatorio, repetidos,
// quitar a uno); guardar N registros y N recordatorios; el animal que dejó de estar en finca; la
// tarjeta de deshacer; salir a medias con pregunta; axe en cada paso y el texto del usuario escapado.
// Cambio de potrero: a qué potrero van, Revisar con de dónde salen y a dónde entran, los que se saltan,
// los avisos del alquiler, guardar, deshacer con la cuenta, y el nombre del potrero escapado.
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import {
  conAlquilerEjemplo,
  dibujada,
  errorEnCampo,
  fallasAxe,
  ir,
  marcaDibujo,
  montarApp,
  tocar,
} from "./a11y-entorno";
import { cerrarHojas } from "../src/ui/sheet";
import { loadAll, S, ui } from "../src/state";
import { put } from "../src/db/idb";
import { idDeNombre } from "../src/model/potreros";
import { fijarDia, filas, hastaQue } from "./helpers";
import { LOMA } from "./alquiler-ejemplo";
import type { Animal } from "../src/model/types";

const NORTE = idDeNombre("Potrero norte"),
  SUR = idDeNombre("Potrero sur");
const animal = (id: string, o: Partial<Animal>): Animal => ({
  ...S.animals.find((a) => a.id === "a1")!,
  id,
  creado: 5,
  arete: id.toUpperCase(),
  nombre: "",
  notas: "",
  ...o,
});

/** El hato de ejemplo (a1 en finca en Potrero norte) más cinco en finca. */
async function conHato() {
  const nuevos = [
    animal("b1", { arete: "201", potreroId: NORTE, sexo: "H", raza: "Brahman" }),
    animal("b2", { arete: "202", potreroId: NORTE, sexo: "M", raza: "brahmán" }),
    animal("b3", { arete: "203", potreroId: SUR, sexo: "H", raza: "Jersey" }),
    animal("b4", { arete: "204", potreroId: "", sexo: "M", raza: "" }),
    animal("b5", {
      arete: "205",
      nombre: '<img src=x onerror="alert(1)">',
      potreroId: SUR,
      sexo: "M",
      raza: "Gyr",
    }),
  ];
  S.animals = [...S.animals, ...nuevos];
  for (const a of nuevos) await put("animals", a);
}

beforeAll(montarApp);
beforeEach(async () => {
  await montarApp();
  await conHato();
  await ir("");
});
afterEach(() => {
  ui.registrar = null;
  cerrarHojas();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const ultimaHoja = () => {
  const hs = document.querySelectorAll(".overlay");
  return hs[hs.length - 1] as HTMLElement | undefined;
};
const enPaso = (n: number) =>
  hastaQue(
    () => $(".top .sub")?.textContent?.startsWith("Paso " + n + " de 3") || errorEnCampo(),
    "ir al paso " + n + " (o un error)",
  );
const marcados = () =>
  [...document.querySelectorAll<HTMLInputElement>(".r-elegir:checked")].map((i) => i.dataset.id);
const visiblesEnLista = () =>
  [...document.querySelectorAll<HTMLInputElement>(".r-elegir")].map((i) => i.dataset.id);
const cambiar = (sel: string, v: string, ev: "input" | "change" = "change") => {
  const i = $<HTMLInputElement | HTMLSelectElement>(sel)!;
  i.value = v;
  i.dispatchEvent(new Event(ev, { bubbles: true }));
};
const marcarRadio = (name: string, v: string) => {
  const r = $<HTMLInputElement>('input[name="' + name + '"][value="' + v + '"]')!;
  r.checked = true;
  r.dispatchEvent(new Event("change", { bubbles: true }));
};
const siguiente = async (n: number) => {
  tocar('[data-act="reg-paso"][data-v="' + n + '"]');
  await enPaso(n);
};

test("los dos botones de entrada: «Registrar a varios» en la lista y «Registrar a todos» en el potrero", async () => {
  await ir("");
  expect($('a[href="#registrar"]')!.textContent).toBe("Registrar a varios");
  await ir("potrero-" + NORTE);
  expect($(".registrar-todos")!.textContent).toBe("Registrar a todos (3 animales en finca)");
  // Un potrero sin animales en finca no lo ofrece.
  await put("potreros", { ...S.potreros[0], id: "vacio", nombre: "Vacío" });
  S.potreros = [...S.potreros, { ...S.potreros[0], id: "vacio", nombre: "Vacío" }];
  await ir("potrero-vacio");
  expect($(".registrar-todos")).toBeNull();
});

test("desde un potrero: sus animales en finca ya marcados, el filtro puesto, y salir no pregunta", async () => {
  await ir("potrero-" + NORTE);
  tocar(".registrar-todos");
  await hastaQue(() => dibujada("#registrar-" + NORTE), "abrir Registrar a varios");
  expect($("h1")!.textContent).toBe("Registrar a varios");
  expect(marcados()).toEqual(["b1", "b2", "a1"]);
  expect($("#r-cuenta")!.textContent).toBe("3 animales elegidos");
  expect($<HTMLSelectElement>("#r-fpot")!.value).toBe(NORTE);
  expect(await fallasAxe()).toEqual([]);
  tocar('.top [data-act="go"]');
  await hastaQue(() => dibujada("#potrero-" + NORTE), "volver al potrero sin preguntar");
});

test("paso 1: buscar, filtrar, marcar los que se ven, quitar todos y el contador", async () => {
  await ir("registrar");
  expect(visiblesEnLista()).toEqual(["b1", "b2", "b3", "b4", "b5", "a1"]);
  expect($("#r-marcar")!.textContent).toBe("Marcar los 6 que se ven");
  // Sin elegir a nadie no se pasa.
  tocar('[data-act="reg-paso"][data-v="2"]');
  expect($("#r-error")!.textContent).toBe("Elige al menos un animal.");
  // Filtro por sexo y raza (brahmán = Brahman): b1 y a1 son hembras Brahman.
  cambiar("#r-fsexo", "H");
  cambiar("#r-fraza", "brahman");
  expect(visiblesEnLista()).toEqual(["b1", "a1"]);
  tocar("#r-marcar");
  expect(ui.registrar!.ids).toEqual(["b1", "a1"]);
  expect($("#r-error")!.hidden).toBe(true);
  expect($("#r-cuenta")!.textContent).toBe("2 animales elegidos");
  // Sin potrero.
  cambiar("#r-fsexo", "");
  cambiar("#r-fraza", "");
  cambiar("#r-fpot", "~sin");
  expect(visiblesEnLista()).toEqual(["b4"]);
  expect($("#r-cuenta")!.textContent).toBe("2 animales elegidos (2 no se ven aquí)");
  tocar("#r-marcar");
  expect($("#r-cuenta")!.textContent).toBe("3 animales elegidos (2 no se ven aquí)");
  // Búsqueda por arete.
  cambiar("#r-fpot", "");
  cambiar("#r-q", "203", "input");
  expect(visiblesEnLista()).toEqual(["b3"]);
  const c = $<HTMLInputElement>('.r-elegir[data-id="b3"]')!;
  c.checked = true;
  c.dispatchEvent(new Event("change", { bubbles: true }));
  expect(ui.registrar!.ids).toEqual(["b1", "a1", "b4", "b3"]);
  cambiar("#r-q", "nadie", "input");
  expect($("#r-lista")!.textContent).toContain("Ningún animal en finca coincide");
  expect($<HTMLButtonElement>("#r-marcar")!.disabled).toBe(true);
  tocar('[data-act="reg-quitar"]');
  expect($("#r-cuenta")!.textContent).toBe("Ningún animal elegido");
  // El nombre con HTML se ve como texto.
  cambiar("#r-q", "", "input");
  expect(document.querySelector("#r-lista img")).toBeNull();
  expect($("#r-lista")!.textContent).toContain('<img src=x onerror="alert(1)">');
  expect(await fallasAxe()).toEqual([]);
});

test("vacunar a los 3 de un potrero con recordatorio: 3 registros y 3 recordatorios", async () => {
  await ir("potrero-" + NORTE);
  tocar(".registrar-todos");
  await hastaQue(() => dibujada("#registrar-" + NORTE), "abrir Registrar a varios");
  await siguiente(2);
  expect($(".registrar .v-cuenta")!.textContent).toBe("3 animales elegidos");
  expect($<HTMLInputElement>('input[name="r-tipo"]:checked')!.value).toBe("Vacuna");
  expect(await fallasAxe()).toEqual([]);
  // «Usados antes» del tipo, y el detalle.
  cambiar("#r-det", "Aftosa", "input");
  marcarRadio("r-rec", "dias");
  expect($("#r-diasw")!.hidden).toBe(false);
  tocar('[data-act="reg-rep"][data-v="365"]');
  expect($<HTMLInputElement>("#r-dias")!.value).toBe("365");
  const hoy = ui.registrar!.fecha;
  await siguiente(3);
  const resumen = $(".resumen-lote")!.textContent;
  expect(resumen).toContain("Se registraVacunaAftosa");
  expect(resumen).toContain("A cuántos3 animales");
  expect(resumen).toContain("uno para cada animal«Vacuna: Aftosa (repetir)»");
  expect($('[data-act="reg-guardar"]')!.textContent).toBe("Guardar 3 registros");
  expect(await fallasAxe()).toEqual([]);
  const antes = (await filas("events")).length;
  tocar('[data-act="reg-guardar"]');
  await hastaQue(() => dibujada("#potrero-" + NORTE), "guardar y volver al potrero");
  const nuevos = (await filas("events"))
    .filter((e) => e.detalle === "Aftosa")
    .sort((x, y) => x.animalId.localeCompare(y.animalId));
  expect(nuevos.map((e) => [e.animalId, e.tipo, e.fecha])).toEqual([
    ["a1", "Vacuna", hoy],
    ["b1", "Vacuna", hoy],
    ["b2", "Vacuna", hoy],
  ]);
  expect((await filas("events")).length).toBe(antes + 3);
  const rems = (await filas("reminders")).filter((r) => r.texto === "Vacuna: Aftosa (repetir)");
  expect(rems.map((r) => r.animalId).sort()).toEqual(["a1", "b1", "b2"]);
  expect($("#toast")!.textContent).toBe("Registrado a 3 animales, con 3 recordatorios");
  // La tarjeta de deshacer sale al volver.
  await ir("registrar");
  expect($(".ultimo-lote")!.textContent).toContain("Vacuna del " /* fecha */);
  expect($(".ultimo-lote")!.textContent).toContain("a 3 animales, con 3 recordatorios.");
  expect(await fallasAxe()).toEqual([]);
});

test("paso 2: los errores van debajo de cada campo y Nota pide texto", async () => {
  await ir("registrar");
  tocar("#r-marcar");
  await siguiente(2);
  marcarRadio("r-tipo", "Nota");
  expect($('label[for="r-det"]')!.textContent).toBe("Nota");
  cambiar("#r-fecha", "", "input");
  marcarRadio("r-rec", "fecha");
  cambiar("#r-fecharec", "", "input");
  tocar('[data-act="reg-paso"][data-v="3"]');
  expect($("#r-fecha-error")!.textContent).toBe("Elige la fecha del registro.");
  expect($("#r-det-error")!.textContent).toBe("Escribe la nota.");
  expect($("#r-fecharec-error")!.textContent).toBe("Elige la fecha del recordatorio.");
  expect($("#r-fecha")!.getAttribute("aria-describedby")).toBe("r-fecha-error");
  expect(document.activeElement).toBe($("#r-fecha"));
  expect(await fallasAxe()).toEqual([]);
  cambiar("#r-fecha", "2026-03-10", "input");
  expect($("#r-fecha-error")!.hidden).toBe(true);
  marcarRadio("r-rec", "dias");
  cambiar("#r-dias", "0", "input");
  cambiar("#r-det", "Revisar cerca", "input");
  tocar('[data-act="reg-paso"][data-v="3"]');
  expect($("#r-dias-error")!.textContent).toContain("entre 1 y");
  marcarRadio("r-rec", "no");
  await siguiente(3);
  expect($(".resumen-lote")!.textContent).toContain("Sin recordatorio");
});

test("Revisar avisa los repetidos y deja quitar a uno; sin nadie, vuelve a elegir", async () => {
  await ir("registrar");
  cambiar("#r-fpot", SUR);
  tocar("#r-marcar");
  await siguiente(2);
  await siguiente(3);
  expect($(".registrar .aviso-fijo")).toBeNull();
  // Ya hay una Vacuna hoy para b3.
  const hoy = ui.registrar!.fecha;
  const ev = {
    id: "ya",
    animalId: "b3",
    tipo: "Vacuna",
    fecha: hoy,
    detalle: "",
    peso: "",
    potreroId: "",
    creado: 1,
  };
  await put("events", ev);
  S.events = [...S.events, ev];
  await ir("registrar"); // la misma pantalla, dibujada otra vez (sigue en Revisar)
  expect($(".registrar .aviso-fijo")!.textContent).toBe(
    "1 de estos animales ya tiene un registro de Vacuna el " +
      $(".resumen-lote dd:nth-of-type(2)")!.textContent +
      ".",
  );
  const r = marcaDibujo();
  tocar('[data-act="reg-quitar-uno"][data-id="b3"]');
  await hastaQue(r, "quitar a b3");
  expect($('[data-act="reg-guardar"]')!.textContent).toBe("Guardar 1 registro");
  expect($(".registrar .aviso-fijo")).toBeNull();
  const r2 = marcaDibujo();
  tocar('[data-act="reg-quitar-uno"][data-id="b5"]');
  await hastaQue(r2, "quitar a b5");
  expect($(".registrar .empty h2")!.textContent).toBe("Ningún animal elegido");
  await siguiente(1);
});

test("si un animal se vendió mientras tanto, no se guarda nada y dice cuál", async () => {
  await ir("registrar");
  cambiar("#r-fpot", NORTE);
  tocar("#r-marcar");
  await siguiente(2);
  await siguiente(3);
  // Se vendió en la base (S todavía lo tiene en finca).
  await put("animals", { ...S.animals.find((a) => a.id === "b2")!, estado: "vendido" });
  const antes = (await filas("events")).length;
  tocar('[data-act="reg-guardar"]');
  await hastaQue(ultimaHoja, "aviso de error");
  expect(ultimaHoja()!.textContent).toContain("El animal Arete 202 ya no está en la finca.");
  expect(ultimaHoja()!.textContent).toContain("Quítalo y vuelve a guardar. No se guardó nada.");
  expect((await filas("events")).length).toBe(antes);
  expect(dibujada("#registrar")).toBe(true);
});

test("deshacer el último grupo: confirma, borra y la tarjeta ya no sale", async () => {
  await ir("registrar");
  tocar("#r-marcar");
  await siguiente(2);
  marcarRadio("r-tipo", "Desparasitación");
  marcarRadio("r-rec", "dias");
  cambiar("#r-dias", "90", "input");
  await siguiente(3);
  const antesEv = (await filas("events")).length,
    antesRem = (await filas("reminders")).length;
  tocar('[data-act="reg-guardar"]');
  await hastaQue(() => dibujada(""), "guardar y volver a la lista");
  expect((await filas("events")).length).toBe(antesEv + 6);
  await ir("registrar");
  tocar('[data-act="reg-deshacer"]');
  await hastaQue(ultimaHoja, "pregunta de deshacer");
  expect(ultimaHoja()!.textContent).toContain(
    "¿Deshacer el registro en grupo? Se borran 6 registros de Desparasitación del ",
  );
  expect(ultimaHoja()!.textContent).toContain("y 6 recordatorios.");
  // «No» no cambia nada.
  (ultimaHoja()!.querySelector('[data-x="n"]') as HTMLElement).click();
  await hastaQue(() => !ultimaHoja(), "cerrar la pregunta");
  expect((await filas("events")).length).toBe(antesEv + 6);
  tocar('[data-act="reg-deshacer"]');
  await hastaQue(ultimaHoja, "pregunta de deshacer");
  const r = marcaDibujo();
  (ultimaHoja()!.querySelector('[data-x="y"]') as HTMLElement).click();
  await hastaQue(() => !ultimaHoja() && S.ultimoLote === null && r(), "deshacer");
  expect((await filas("events")).length).toBe(antesEv);
  expect((await filas("reminders")).length).toBe(antesRem);
  expect($(".ultimo-lote")).toBeNull();
  expect($("#toast")!.textContent).toBe("Se deshizo: 6 registros borrados y 6 recordatorios");
});

test("salir a medias pregunta «¿Salir sin guardar los registros?»", async () => {
  await ir("registrar");
  tocar("#r-marcar");
  location.hash = "";
  await hastaQue(ultimaHoja, "la pregunta");
  expect(ultimaHoja()!.textContent).toContain("¿Salir sin guardar los registros?");
  expect(location.hash).toBe("#registrar");
  (ultimaHoja()!.querySelector('[data-x="n"]') as HTMLElement).click();
  await hastaQue(() => !ultimaHoja(), "cerrar la pregunta");
  expect(ui.registrar!.ids).toHaveLength(6);
  location.hash = "";
  await hastaQue(ultimaHoja, "la pregunta otra vez");
  (ultimaHoja()!.querySelector('[data-x="y"]') as HTMLElement).click();
  await hastaQue(() => dibujada(""), "salir a la lista");
  expect(ui.registrar).toBeNull();
});

test("#registrar-<id> de un potrero que ya no existe", async () => {
  await ir("registrar-noexiste");
  expect($(".empty h2")!.textContent).toBe("Potrero no encontrado");
});

test("detalles: «Usados antes», Enter en la búsqueda, un solo animal a la vista y la fecha con el selector", async () => {
  // Un detalle de Vacuna usado antes sale como botón y llena el detalle.
  const ev = {
    id: "usado",
    animalId: "a1",
    tipo: "Vacuna",
    fecha: "2026-01-05",
    detalle: "Clostridiales",
    peso: "",
    potreroId: "",
    creado: 1,
  };
  await put("events", ev);
  S.events = [...S.events, ev];
  await ir("registrar");
  cambiar("#r-q", "205", "input");
  expect($("#r-marcar")!.textContent).toBe("Marcar el que se ve");
  const q = $<HTMLInputElement>("#r-q")!;
  q.focus();
  q.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  expect(document.activeElement).not.toBe(q);
  tocar("#r-marcar");
  tocar("#r-marcar");
  expect(ui.registrar!.ids).toEqual(["b5"]);
  await siguiente(2);
  expect($("#r-sug")!.hidden).toBe(false);
  tocar('[data-act="reg-sug"][data-v="Clostridiales"]');
  expect($<HTMLTextAreaElement>("#r-det")!.value).toBe("Clostridiales");
  expect(ui.registrar!.detalle).toBe("Clostridiales");
  // Otro tipo sin detalles usados: sin botones; Nota cambia la etiqueta y vuelve.
  marcarRadio("r-tipo", "Tratamiento");
  expect($("#r-sug")!.hidden).toBe(true);
  marcarRadio("r-tipo", "Nota");
  marcarRadio("r-tipo", "Vacuna");
  expect($('label[for="r-det"]')!.textContent).toBe("Detalle (opcional)");
  // El selector de fecha avisa con «change».
  cambiar("#r-fecha", "2026-03-01");
  marcarRadio("r-rec", "fecha");
  cambiar("#r-fecharec", "2026-09-01");
  expect(ui.registrar!.fecha).toBe("2026-03-01");
  expect(ui.registrar!.fechaRec).toBe("2026-09-01");
  await siguiente(3);
  expect($(".resumen-lote")!.textContent).toContain("Recordatorio");
  expect($('[data-act="reg-guardar"]')!.textContent).toBe("Guardar 1 registro");
  // Volver al paso anterior con «‹».
  tocar('.top [data-act="reg-paso"]');
  await enPaso(2);
  expect($<HTMLInputElement>("#r-fecharec")!.value).toBe("2026-09-01");
});

test("un fallo inesperado al guardar avisa y no cambia nada", async () => {
  const repo = await import("../src/db/repo");
  await ir("registrar");
  tocar("#r-marcar");
  await siguiente(2);
  await siguiente(3);
  const antes = (await filas("events")).length;
  const espia = vi.spyOn(repo, "guardarLote").mockRejectedValue(new Error("disco lleno"));
  tocar('[data-act="reg-guardar"]');
  await hastaQue(ultimaHoja, "aviso de error");
  expect(espia).toHaveBeenCalled();
  expect(ultimaHoja()!.textContent).toContain("No se guardó nada.");
  expect((await filas("events")).length).toBe(antes);
  expect(ui.registrar).not.toBeNull();
});

test("pesar a los del potrero: un campo por animal, sugerencia sin ponerse sola, vacíos saltados, Revisar y guardar", async () => {
  // b1 tiene un peso registrado: se ofrece, no se pone.
  const ev = {
    id: "p-b1",
    animalId: "b1",
    tipo: "Peso",
    fecha: "2026-01-05",
    detalle: "",
    peso: "412.5",
    potreroId: "",
    creado: 1,
  };
  await put("events", ev);
  S.events = [...S.events, ev];
  await ir("potrero-" + NORTE);
  tocar(".registrar-todos");
  await hastaQue(() => dibujada("#registrar-" + NORTE), "abrir Registrar a varios");
  await siguiente(2);
  expect($("#r-pesosw")!.hidden).toBe(true);
  marcarRadio("r-tipo", "Peso");
  // Sin recordatorio; un campo por animal, en el orden de los elegidos.
  expect($("#r-recw")!.hidden).toBe(true);
  expect($("#r-pesosw")!.hidden).toBe(false);
  const campos = () => [...document.querySelectorAll<HTMLInputElement>(".r-peso")];
  expect(campos().map((i) => i.dataset.id)).toEqual(["b1", "b2", "a1"]);
  expect($('label[for="r-peso-a1"]')!.textContent).toBe("Arete 1234 · Lucera (kg)");
  expect(campos().every((i) => i.value === "")).toBe(true);
  expect($('[data-act="reg-usar-peso"][data-id="b1"]')!.getAttribute("aria-label")).toBe(
    "Usar 412,5 kilos para Arete 201",
  );
  expect($(".peso-lote .sugerencia")!.textContent).toContain("Último: 412,5 kg (");
  expect($('[data-act="reg-usar-peso"][data-id="b2"]')).toBeNull();
  expect(await fallasAxe()).toEqual([]);
  // Todos vacíos: no deja seguir.
  tocar('[data-act="reg-paso"][data-v="3"]');
  expect($("#r-pesos-error")!.textContent).toBe("Escribe al menos un peso.");
  expect(document.activeElement).toBe($("#r-peso-b1"));
  expect($("#r-peso-b1")!.getAttribute("aria-describedby")).toBe("r-pesos-error");
  // Usar el último peso (solo al tocarlo) quita el error.
  tocar('[data-act="reg-usar-peso"][data-id="b1"]');
  expect($<HTMLInputElement>("#r-peso-b1")!.value).toBe("412,5");
  expect($("#r-pesos-error")!.hidden).toBe(true);
  expect($("#r-peso-b1")!.hasAttribute("aria-describedby")).toBe(false);
  // Uno mal escrito: su error, en su campo; el foco va ahí.
  cambiar("#r-peso-a1", "4,55", "input");
  tocar('[data-act="reg-paso"][data-v="3"]');
  expect($("#r-peso-a1-error")!.textContent).toBe(
    "Escribe el peso con un solo decimal: por ejemplo, 452,5.",
  );
  expect($("#r-peso-a1")!.getAttribute("aria-describedby")).toBe("r-peso-a1-error");
  expect(document.activeElement).toBe($("#r-peso-a1"));
  expect(await fallasAxe()).toEqual([]);
  cambiar("#r-peso-a1", "455.5", "input");
  expect($("#r-peso-a1-error")!.hidden).toBe(true);
  // Cambiar de tipo y volver no pierde lo escrito.
  marcarRadio("r-tipo", "Vacuna");
  expect($("#r-recw")!.hidden).toBe(false);
  marcarRadio("r-tipo", "Peso");
  expect($<HTMLInputElement>("#r-peso-a1")!.value).toBe("455.5");
  await siguiente(3);
  const r = $(".resumen-lote")!.textContent;
  expect(r).toContain("Se registraPeso");
  expect(r).toContain("A cuántos2 pesos, uno por animal");
  expect(r).not.toContain("Recordatorio");
  expect($(".registrar .aviso-fijo")!.textContent).toBe("1 sin peso, no se registra.");
  expect($<HTMLDetailsElement>(".lote-animales")!.open).toBe(true);
  const filasRev = [...document.querySelectorAll(".lista-revisar .row")].map((f) => f.textContent);
  expect(filasRev).toEqual([
    "Arete 201412,5 kg412,5 kilosQuitar",
    "Arete 1234455,5 kg455,5 kilos · LuceraQuitar",
  ]);
  expect($('[data-act="reg-guardar"]')!.textContent).toBe("Guardar 2 pesos");
  expect(await fallasAxe()).toEqual([]);
  const hoy = ui.registrar!.fecha;
  tocar('[data-act="reg-guardar"]');
  await hastaQue(() => dibujada("#potrero-" + NORTE), "guardar y volver al potrero");
  const pesos = (await filas("events"))
    .filter((e) => e.tipo === "Peso" && e.fecha === hoy)
    .map((e) => [e.animalId, e.peso])
    .sort((x, y) => x[0].localeCompare(y[0]));
  expect(pesos).toEqual([
    ["a1", "455.5"],
    ["b1", "412.5"],
  ]);
  expect($("#toast")!.textContent).toBe("Registrado a 2 animales");
});

test("pesos: «siguiente» del teclado pasa al peso que sigue y en el último esconde el teclado", async () => {
  await ir("registrar");
  cambiar("#r-fpot", NORTE);
  tocar("#r-marcar");
  await siguiente(2);
  marcarRadio("r-tipo", "Peso");
  const enter = (el: Element) =>
    el.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
  const [p1, p2, p3] = [...document.querySelectorAll<HTMLInputElement>(".r-peso")];
  p1.focus();
  enter(p1);
  expect(document.activeElement).toBe(p2);
  enter(p2);
  expect(document.activeElement).toBe(p3);
  enter(p3);
  expect(document.activeElement).not.toBe(p3);
  // Revisar sin ningún peso (todos quitados del paso 2 por vacíos) pide escribir pesos.
  cambiar("#r-peso-b1", "300", "input");
  await siguiente(3);
  tocar('[data-act="reg-quitar-uno"][data-id="b1"]');
  await hastaQue(() => $(".registrar .empty h2"), "sin pesos");
  expect($(".registrar .empty h2")!.textContent).toBe("Ningún peso escrito");
  await siguiente(2);
});

test("guardar con un peso que quedó mal (desde Revisar) vuelve al paso 2 con el error", async () => {
  await ir("registrar");
  cambiar("#r-fpot", NORTE);
  tocar("#r-marcar");
  await siguiente(2);
  marcarRadio("r-tipo", "Peso");
  cambiar("#r-peso-b1", "300", "input");
  await siguiente(3);
  ui.registrar!.pesos.b2 = "abc"; // como si se hubiera escrito antes de un cambio
  tocar('[data-act="reg-guardar"]');
  await enPaso(2);
  expect($("#r-peso-b2-error")!.textContent).toBe("Escribe solo números.");
  expect(document.activeElement).toBe($("#r-peso-b2"));
});

describe("cambio de potrero en grupo", () => {
  beforeEach(async () => {
    // Hoy, 15 dic 2026. «Potrero norte» alquilado por días, con el período del 31 oct al 30 nov pagado;
    // «Finca <i>La Loma</i>» alquilado, archivado, hasta el 5 mar 2026.
    fijarDia(2026, 12, 15);
    await conAlquilerEjemplo();
  });
  afterEach(() => vi.useRealTimers());

  test("mover a los de Potrero sur a Potrero norte (alquilado): Revisar, avisos, guardar y deshacer", async () => {
    await ir("potrero-" + SUR);
    tocar(".registrar-todos");
    await hastaQue(() => dibujada("#registrar-" + SUR), "abrir Registrar a varios");
    const elegidos = [...ui.registrar!.ids].sort();
    expect(elegidos).toEqual(expect.arrayContaining(["b3", "b5"]));
    await siguiente(2);
    marcarRadio("r-tipo", "Cambio de potrero");
    expect($("#r-potw")!.hidden).toBe(false);
    expect($("#r-recw")!.hidden).toBe(true);
    // Sin elegir el potrero no sigue: el error va debajo del campo.
    tocar('[data-act="reg-paso"][data-v="3"]');
    await hastaQue(errorEnCampo, "marcar el potrero");
    expect($("#r-destino-error")!.textContent).toBe("Elige a qué potrero van.");
    expect($("#r-destino")!.getAttribute("aria-describedby")).toBe("r-destino-error");
    expect(await fallasAxe()).toEqual([]);
    cambiar("#r-destino", NORTE);
    expect($("#r-destino-error")!.hidden).toBe(true);
    // El 15 nov cae en el período ya pagado de Potrero norte.
    cambiar("#r-fecha", "2026-11-15", "input");
    await siguiente(3);
    expect($(".resumen-lote")!.textContent).toContain("Van aPotrero norte (alquilado, por días)");
    expect($(".efecto-cambio p")!.textContent).toBe(
      "Salen de Potrero sur (propio): " +
        elegidos.length +
        " → Entran a Potrero norte (alquilado, por días)",
    );
    expect($(".registrar")!.textContent).toContain(
      "La fecha cae en un período ya pagado de Potrero norte: lo pagado no cambia. En Cuentas, ese pago dirá «Con el historial de hoy daría…».",
    );
    expect($('[data-act="reg-guardar"]')!.textContent).toBe(
      "Guardar " + elegidos.length + " cambios de potrero",
    );
    expect(await fallasAxe()).toEqual([]);
    tocar('[data-act="reg-guardar"]');
    await hastaQue(() => dibujada("#potrero-" + SUR), "guardar y volver al potrero");
    expect($("#toast")!.textContent).toBe(
      "Cambio de potrero de " + elegidos.length + " animales a Potrero norte",
    );
    const animales = await filas("animals");
    for (const id of elegidos) expect(animales.find((a) => a.id === id)!.potreroId).toBe(NORTE);
    const cambios = (await filas("events")).filter(
      (e) => e.tipo === "Cambio de potrero" && e.fecha === "2026-11-15",
    );
    expect(cambios.map((e) => e.animalId).sort()).toEqual(elegidos);
    // Deshacer: la tarjeta lo dice y la pregunta lleva la cuenta.
    await ir("registrar");
    expect($(".ultimo-lote")!.textContent).toContain(
      "Cambio de potrero a Potrero norte del 15 nov 2026, a " + elegidos.length + " animales.",
    );
    tocar('[data-act="reg-deshacer"]');
    await hastaQue(ultimaHoja, "pregunta de deshacer");
    expect(ultimaHoja()!.textContent).toContain(
      "¿Deshacer el cambio de potrero en grupo? Se borran " +
        elegidos.length +
        " cambios a Potrero norte del 15 nov 2026 y esos animales vuelven al potrero que dice su historial.",
    );
    const r = marcaDibujo();
    (ultimaHoja()!.querySelector('[data-x="y"]') as HTMLElement).click();
    await hastaQue(() => !ultimaHoja() && S.ultimoLote === null && r(), "deshacer");
    expect($("#toast")!.textContent).toBe(
      "Se deshizo: " +
        elegidos.length +
        " cambios de potrero borrados, cada animal volvió a su potrero",
    );
    const despues = await filas("animals");
    for (const id of elegidos) expect(despues.find((a) => a.id === id)!.potreroId).toBe(SUR);
  });

  test("la confirmación de deshacer cuenta los cambios editados después, que se quedan", async () => {
    await ir("registrar");
    for (const id of ["b3", "b4"]) {
      const c = $<HTMLInputElement>('.r-elegir[data-id="' + id + '"]')!;
      c.checked = true;
      c.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await siguiente(2);
    marcarRadio("r-tipo", "Cambio de potrero");
    cambiar("#r-destino", NORTE);
    await siguiente(3);
    tocar('[data-act="reg-guardar"]');
    await hastaQue(() => S.ultimoLote !== null, "guardar");
    const ev = S.ultimoLote!.eventos.find((e) => e.animalId === "b4")!;
    await put("events", { ...ev, detalle: "Por la quebrada" });
    await loadAll();
    await ir("registrar");
    tocar('[data-act="reg-deshacer"]');
    await hastaQue(ultimaHoja, "pregunta de deshacer");
    expect(ultimaHoja()!.textContent).toContain(
      "Se borra 1 cambio a Potrero norte del 15 dic 2026 y ese animal vuelve",
    );
    expect(ultimaHoja()!.textContent).toContain(
      "1 cambio que editaste después se queda, y ese animal sigue donde dice su historial.",
    );
  });

  test("los que ya están en el destino se saltan y Revisar los lista aparte; si todos, nadie cambia", async () => {
    await ir("registrar");
    tocar("#r-marcar");
    await siguiente(2);
    marcarRadio("r-tipo", "Cambio de potrero");
    // Escrito con otras mayúsculas: usa «Potrero norte».
    cambiar("#r-destino", "~escrito");
    expect($("#r-escritow")!.hidden).toBe(false);
    cambiar("#r-potnuevo", "potrero NORTE", "input");
    await siguiente(3);
    const enNorte = S.animals.filter((a) => a.estado === "finca" && a.potreroId === NORTE).length;
    expect(enNorte).toBeGreaterThan(0);
    expect($(".lote-saltan summary")!.textContent).toBe(
      enNorte + " ya estaban en Potrero norte el 15 dic 2026: no se registran",
    );
    expect($(".registrar")!.textContent).not.toContain("es un potrero nuevo");
    expect(await fallasAxe()).toEqual([]);
    // Solo los que ya están ahí: nadie cambia.
    await siguiente(2);
    await siguiente(1);
    tocar('[data-act="reg-quitar"]');
    for (const a of S.animals.filter((x) => x.estado === "finca" && x.potreroId === NORTE)) {
      const c = $<HTMLInputElement>('.r-elegir[data-id="' + a.id + '"]')!;
      c.checked = true;
      c.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await siguiente(2);
    await siguiente(3);
    expect($(".registrar .empty h2")!.textContent).toBe("Nadie cambia de potrero");
    expect($('[data-act="reg-guardar"]')).toBeNull();
    expect(await fallasAxe()).toEqual([]);
  });

  test("destino archivado y fuera del alquiler: avisa sin impedir, y el nombre va escapado", async () => {
    await ir("registrar");
    const c = $<HTMLInputElement>('.r-elegir[data-id="b4"]')!;
    c.checked = true;
    c.dispatchEvent(new Event("change", { bubbles: true }));
    await siguiente(2);
    marcarRadio("r-tipo", "Cambio de potrero");
    // Un archivado no sale en la lista: se escribe.
    expect($('#r-destino option[value="' + LOMA + '"]')).toBeNull();
    cambiar("#r-destino", "~escrito");
    cambiar("#r-potnuevo", "finca <i>la loma</i>", "input");
    await siguiente(3);
    const texto = $(".registrar")!.textContent;
    expect(texto).toContain("Finca <i>La Loma</i> estaba archivado: vuelve a usarse.");
    expect(texto).toContain(
      "La fecha es después de que termina el alquiler de Finca <i>La Loma</i> (hasta el 5 mar 2026): esos días no se cobran.",
    );
    expect($(".efecto-cambio p")!.textContent).toBe(
      "Salen de Sin potrero: 1 → Entran a Finca <i>La Loma</i> (alquilado, cabezas presentes)",
    );
    expect(document.querySelector(".registrar i")).toBeNull();
    expect(await fallasAxe()).toEqual([]);
    tocar('[data-act="reg-guardar"]');
    await hastaQue(() => S.ultimoLote !== null, "guardar");
    expect((await filas("potreros")).find((p) => p.id === LOMA)!.archivado).toBe(false);
  });

  test("escribir un potrero nuevo: se crea al guardar, uno solo", async () => {
    await ir("registrar");
    const c = $<HTMLInputElement>('.r-elegir[data-id="b4"]')!;
    c.checked = true;
    c.dispatchEvent(new Event("change", { bubbles: true }));
    await siguiente(2);
    marcarRadio("r-tipo", "Cambio de potrero");
    cambiar("#r-destino", "~escrito");
    // Vacío no sigue.
    tocar('[data-act="reg-paso"][data-v="3"]');
    await hastaQue(errorEnCampo, "marcar el nombre");
    expect($("#r-potnuevo-error")!.textContent).toBe("Escribe el nombre del potrero.");
    expect(await fallasAxe()).toEqual([]);
    cambiar("#r-potnuevo", "Potrero <b>Nuevo</b>", "input");
    await siguiente(3);
    expect($(".registrar")!.textContent).toContain(
      "Potrero <b>Nuevo</b> es un potrero nuevo: se crea al guardar.",
    );
    expect(document.querySelector(".registrar b")).toBeNull();
    tocar('[data-act="reg-guardar"]');
    await hastaQue(() => S.ultimoLote !== null, "guardar");
    const nuevos = (await filas("potreros")).filter((p) => p.nombre === "Potrero <b>Nuevo</b>");
    expect(nuevos).toHaveLength(1);
    expect((await filas("animals")).find((a) => a.id === "b4")!.potreroId).toBe(nuevos[0].id);
  });
});
