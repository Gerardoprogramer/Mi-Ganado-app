// @vitest-environment jsdom
// Pantalla Potreros y la de cada potrero (#potrero-<id>): renombrar (cambia en todos los animales y
// registros, que lo apuntan por id), nombre repetido o vacío, unir dos potreros, borrar solo si nadie
// lo usa, archivar, el aviso de parecidos, y el «Nuevo potrero» de un registro, que usa el que existe
// o crea uno.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { dibujada, ir, marcaDibujo, montarApp, tocar } from "./a11y-entorno";
import { cerrarHojas } from "../src/ui/sheet";
import { S, ui } from "../src/state";
import { put } from "../src/db/idb";
import { borrarPotrero, PotreroEnUso, unirPotreros } from "../src/db/repo";
import { NOMBRE_REPETIDO } from "../src/sheets/potrero";
import { filas, hastaQue, hojaAbierta } from "./helpers";

beforeAll(montarApp);
beforeEach(montarApp);
afterEach(() => {
  cerrarHojas();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const idDe = (nombre: string) => S.potreros.find((p) => p.nombre === nombre)!.id;
/** Hay un error a la vista bajo un campo (en la pantalla o en la hoja). */
const conError = () => $(".error-campo:not([hidden])");
/** Abre la pantalla del potrero con ese nombre, tocándolo en la pantalla Potreros. */
async function abrir(nombre: string) {
  await ir("potreros");
  tocar('[data-act="go"][data-v="potrero-' + idDe(nombre) + '"]');
  await hastaQue(() => dibujada("#potrero-" + idDe(nombre)), "abrir el potrero " + nombre);
  expect(location.hash).toBe("#potrero-" + idDe(nombre));
}
/** Escribe el nombre y guarda: en la pantalla del potrero, o en la hoja «Agregar potrero» si está abierta. */
const enviar = async (nombre: string) => {
  const enHoja = !!$(".sheet");
  const dentro = enHoja ? ".sheet " : "#fp ";
  const campo = $<HTMLInputElement>(dentro + "#p-nom")!;
  campo.value = nombre;
  // Como al escribir: el error anterior se quita, así no se confunde con el de este envío.
  campo.dispatchEvent(new Event("input", { bubbles: true }));
  for (const e of document.querySelectorAll<HTMLElement>(dentro + ".error-campo")) e.hidden = true;
  const r = marcaDibujo();
  $<HTMLFormElement>(enHoja ? ".sheet form" : "#fp")!.requestSubmit();
  // Termina guardado (la hoja se cierra, o la pantalla Potreros ya dibujada) o con un error.
  await hastaQue(
    // En la hoja: cerrada y con S ya recargado (la hoja se cierra antes de recargar; si la prueba
    // terminara antes, esa recarga pisaría S en la prueba siguiente).
    () =>
      conError() ||
      (enHoja
        ? !$(".overlay") && S.potreros.some((p) => p.nombre === nombre.trim()) && r()
        : dibujada("#potreros")),
    "guardar el potrero (o un error)",
  );
};
/** Toca el botón de la hoja de confirmar que está arriba y espera a que pase `listo`. */
const confirmar = async (listo: () => unknown, que: string) => {
  const hojas = document.querySelectorAll(".overlay");
  (hojas[hojas.length - 1].querySelector('[data-x="y"]') as HTMLElement).click();
  await hastaQue(listo, que);
};

test("la lista muestra cada potrero con sus animales en finca, y se llega desde el hato", async () => {
  await ir("");
  expect($<HTMLAnchorElement>('a[href="#potreros"]')!.textContent).toBe("Potreros");
  await ir("potreros");
  const filasP = [...document.querySelectorAll('[data-v^="potrero-"]')].map((b) => b.textContent);
  // El de «Potrero sur» (arete 55) está vendido: cuenta solo los que están en finca.
  expect(filasP).toEqual([
    "Potrero norte1 animal en fincaPropio",
    "Potrero sur0 animales en fincaPropio",
  ]);
});

test("renombrar cambia el nombre en todos lados sin tocar animales ni registros", async () => {
  const antesA = await filas("animals"),
    antesE = await filas("events");
  await abrir("Potrero norte");
  await enviar("  La Loma ");
  expect((await filas("potreros")).find((p) => p.id === idDe("La Loma"))!.nombre).toBe("La Loma");
  expect(location.hash).toBe("#potreros");
  expect(await filas("animals")).toEqual(antesA);
  expect(await filas("events")).toEqual(antesE);
  await ir("animal-a1");
  expect(document.body.textContent).toContain("La Loma");
  expect(document.body.textContent).not.toContain("Potrero norte");
});

test("un nombre exacto que ya existe no se guarda: lo dice en el campo, con aria-invalid", async () => {
  await abrir("Potrero norte");
  await enviar("Potrero sur");
  const err = $("#p-nom-error")!;
  expect(err.hidden).toBe(false);
  expect(err.textContent).toBe(NOMBRE_REPETIDO);
  expect($("#p-nom")!.getAttribute("aria-invalid")).toBe("true");
  expect($("#p-nom")!.getAttribute("aria-describedby")).toBe("p-nom-error");
  expect(document.activeElement).toBe($("#p-nom"));
  expect((await filas("potreros")).map((p) => p.nombre).sort()).toEqual([
    "Potrero norte",
    "Potrero sur",
  ]);
  // Al escribir, el error se quita.
  $<HTMLInputElement>("#p-nom")!.dispatchEvent(new Event("input", { bubbles: true }));
  expect(err.hidden).toBe(true);
  // Vacío tampoco.
  await enviar("   ");
  expect(err.textContent).toBe("Escribe el nombre del potrero.");
});

test("el mismo nombre con otras mayúsculas sí se puede (lo decide el usuario)", async () => {
  await abrir("Potrero norte");
  await enviar("potrero sur");
  expect((await filas("potreros")).map((p) => p.nombre).sort()).toEqual([
    "Potrero sur",
    "potrero sur",
  ]);
});

test("agregar un potrero nuevo, y vacío no se guarda", async () => {
  await ir("potreros");
  tocar('[data-act="pot-nuevo"]');
  await hastaQue(hojaAbierta, "abrir «Agregar potrero»");
  await enviar("   ");
  expect($(".sheet #p-error")!.hidden).toBe(false);
  await enviar("Quebrada");
  expect((await filas("potreros")).map((p) => p.nombre)).toContain("Quebrada");
  expect($(".overlay")).toBeNull();
});

test("unir: animales y registros pasan al otro potrero, el primero desaparece, y el filtro vuelve a todos", async () => {
  const norte = idDe("Potrero norte"),
    sur = idDe("Potrero sur");
  ui.potrero = norte;
  await abrir("Potrero norte");
  $<HTMLSelectElement>("#p-unir")!.value = sur;
  tocar('[data-act="pot-unir"]');
  await hastaQue(hojaAbierta, "preguntar antes de unir");
  expect(document.body.textContent).toContain("¿Unir «Potrero norte» con «Potrero sur»?");
  // La acción termina con recargarDatos() y go("potreros"): hasta que Potreros está dibujada.
  await confirmar(() => dibujada("#potreros"), "unir y volver a Potreros");
  expect((await filas("potreros")).map((p) => p.id)).toEqual([sur]);
  expect((await filas("animals")).filter((a) => a.potreroId === norte)).toEqual([]);
  expect((await filas("events")).filter((e) => e.potreroId === norte)).toEqual([]);
  expect((await filas("animals")).find((a) => a.id === "a1")!.potreroId).toBe(sur);
  await ir("");
  expect(ui.potrero).toBe("");
});

test("un potrero en uso no se puede borrar: lo dice y ofrece unir", async () => {
  await abrir("Potrero norte");
  expect($('[data-act="pot-borrar"]')).toBeNull();
  expect($(".acciones-potrero")!.textContent).toContain(
    "No se puede borrar: lo usan 1 animal y 1 registro. Puedes unirlo con otro.",
  );
  await expect(borrarPotrero(idDe("Potrero norte"))).rejects.toBeInstanceOf(PotreroEnUso);
  expect((await filas("potreros")).length).toBe(2);
});

test("un potrero que nadie usa se borra (con confirmación)", async () => {
  await put("potreros", {
    id: "libre",
    creado: 1,
    nombre: "Libre",
    tipo: "propio",
    archivado: false,
  });
  S.potreros.push({ id: "libre", creado: 1, nombre: "Libre", tipo: "propio", archivado: false });
  await abrir("Libre");
  tocar('[data-act="pot-borrar"]');
  await hastaQue(hojaAbierta, "preguntar antes de borrar");
  await confirmar(() => dibujada("#potreros"), "borrar y volver a Potreros");
  expect((await filas("potreros")).map((p) => p.id)).not.toContain("libre");
  expect(location.hash).toBe("#potreros");
});

test("archivar: solo sin animales en finca; sale aparte en la lista y no se ofrece en el formulario", async () => {
  await abrir("Potrero norte");
  expect($('[data-act="pot-archivar"]')).toBeNull();
  expect($(".acciones-potrero")!.textContent).toContain(
    "Para archivarlo, primero pasa a otro potrero sus 1 animal en finca.",
  );
  await abrir("Potrero sur");
  tocar('[data-act="pot-archivar"]');
  await hastaQue(() => $('[data-act="pot-desarchivar"]'), "archivar (y ofrecer volver a usarlo)");
  expect((await filas("potreros")).find((p) => p.id === idDe("Potrero sur"))!.archivado).toBe(true);
  expect($('[data-act="pot-desarchivar"]')).not.toBeNull();
  await ir("potreros");
  expect($(".sub")!.textContent).toBe("1 potrero · 1 archivado");
  expect(document.body.textContent).toContain("Propio · archivado");
  await ir("editar-a1");
  expect(
    [...document.querySelectorAll("datalist option")].map((o) => o.getAttribute("value")),
  ).not.toContain("Potrero sur");
  // Volver a usarlo.
  await abrir("Potrero sur");
  tocar('[data-act="pot-desarchivar"]');
  await hastaQue(() => $('[data-act="pot-archivar"]'), "volver a usarlo");
  expect((await filas("potreros")).find((p) => p.id === idDe("Potrero sur"))!.archivado).toBe(
    false,
  );
});

test("un potrero que no existe muestra «Potrero no encontrado»", async () => {
  await ir("potrero-no-existe");
  expect($("h1")!.textContent).toBe("Potrero no encontrado");
});

test("unir es una sola operación: si falla a mitad, no cambia nada", async () => {
  const antes = { a: await filas("animals"), e: await filas("events"), p: await filas("potreros") };
  // oxlint-disable-next-line typescript/unbound-method -- se llama con call(this) desde el doble
  const update = IDBCursor.prototype.update;
  let n = 0;
  vi.spyOn(IDBCursor.prototype, "update").mockImplementation(function (this: IDBCursor, v) {
    if (++n === 2) throw new Error("falla a propósito");
    return update.call(this, v);
  });
  await expect(unirPotreros(idDe("Potrero norte"), idDe("Potrero sur"))).rejects.toThrow();
  vi.restoreAllMocks();
  expect(await filas("animals")).toEqual(antes.a);
  expect(await filas("events")).toEqual(antes.e);
  expect(await filas("potreros")).toEqual(antes.p);
  await expect(unirPotreros(idDe("Potrero norte"), "no-existe")).rejects.toThrow();
  expect(await filas("potreros")).toEqual(antes.p);
});

test("aviso de potreros que parecen el mismo (solo cambian mayúsculas o tildes)", async () => {
  await put("potreros", {
    id: "x",
    creado: 1,
    nombre: "potrero norte",
    tipo: "propio",
    archivado: false,
  });
  S.potreros.push({
    id: "x",
    creado: 1,
    nombre: "potrero norte",
    tipo: "propio",
    archivado: false,
  });
  await ir("potreros");
  expect($(".banner")!.textContent).toMatch(
    /^Parecen el mismo potrero: «(Potrero norte» y «potrero norte|potrero norte» y «Potrero norte)»\. Toca uno/,
  );
});

test("registro «Cambio de potrero»: un nombre parecido usa el que existe; uno nuevo crea el potrero", async () => {
  const registrar = async (nombre: string) => {
    await ir("animal-a1");
    tocar('[data-act="ev-new"]');
    await hastaQue(hojaAbierta, "abrir la hoja de registro");
    const tipo = $<HTMLSelectElement>(".sheet #e-tipo")!;
    tipo.value = "Cambio de potrero";
    tipo.dispatchEvent(new Event("change"));
    $<HTMLInputElement>(".sheet #e-pot")!.value = nombre;
    const antes = S.events.length,
      r = marcaDibujo();
    $<HTMLFormElement>(".sheet form")!.requestSubmit();
    await hastaQue(
      () => !$(".overlay") && S.events.length === antes + 1 && r(),
      "guardar el registro",
    );
  };
  await registrar("POTRERO SUR");
  expect((await filas("potreros")).length).toBe(2);
  expect((await filas("animals")).find((a) => a.id === "a1")!.potreroId).toBe(idDe("Potrero sur"));
  await registrar("Potrero del río");
  const rio = (await filas("potreros")).find((p) => p.nombre === "Potrero del río")!;
  expect((await filas("animals")).find((a) => a.id === "a1")!.potreroId).toBe(rio.id);
});
