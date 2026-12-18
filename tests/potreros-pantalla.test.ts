// @vitest-environment jsdom
// Pantalla Potreros: renombrar (cambia en todos los animales y registros, que lo apuntan por id),
// nombre repetido o vacío, unir dos potreros, borrar solo si nadie lo usa, el aviso de parecidos,
// y el «Nuevo potrero» de un registro, que usa el que existe o crea uno.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { ir, montarApp, tanda, tocar } from "./a11y-entorno";
import { cerrarHojas } from "../src/ui/sheet";
import { S, ui } from "../src/state";
import { put } from "../src/db/idb";
import { borrarPotrero, PotreroEnUso, unirPotreros } from "../src/db/repo";
import { NOMBRE_REPETIDO } from "../src/sheets/potrero";
import { filas } from "./helpers";

beforeAll(montarApp);
beforeEach(montarApp);
afterEach(() => {
  cerrarHojas();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const idDe = (nombre: string) => S.potreros.find((p) => p.nombre === nombre)!.id;
const esperar = async () => {
  for (let i = 0; i < 8; i++) await tanda();
};
/** Abre la hoja del potrero con ese nombre en la pantalla Potreros. */
async function abrir(nombre: string) {
  await ir("potreros");
  tocar('[data-act="pot-abrir"][data-id="' + idDe(nombre) + '"]');
  await tanda();
}
const enviar = async (nombre: string) => {
  $<HTMLInputElement>(".sheet #p-nom")!.value = nombre;
  $<HTMLFormElement>(".sheet form")!.requestSubmit();
  await esperar();
};
/** Toca el botón de la hoja de confirmar que está arriba. */
const confirmar = async () => {
  const hojas = document.querySelectorAll(".overlay");
  (hojas[hojas.length - 1].querySelector('[data-x="y"]') as HTMLElement).click();
  await esperar();
};

test("la lista muestra cada potrero con sus animales en finca, y se llega desde el hato", async () => {
  await ir("");
  expect($<HTMLAnchorElement>('a[href="#potreros"]')!.textContent).toBe("Potreros");
  await ir("potreros");
  const filasP = [...document.querySelectorAll('[data-act="pot-abrir"]')].map((b) => b.textContent);
  // El de «Potrero sur» (arete 55) está vendido: cuenta solo los que están en finca.
  expect(filasP).toEqual(["Potrero norte1 animal en finca", "Potrero sur0 animales en finca"]);
});

test("renombrar cambia el nombre en todos lados sin tocar animales ni registros", async () => {
  const antesA = await filas("animals"),
    antesE = await filas("events");
  await abrir("Potrero norte");
  await enviar("  La Loma ");
  expect((await filas("potreros")).find((p) => p.id === idDe("La Loma"))!.nombre).toBe("La Loma");
  expect(await filas("animals")).toEqual(antesA);
  expect(await filas("events")).toEqual(antesE);
  await ir("animal-a1");
  expect(document.body.textContent).toContain("La Loma");
  expect(document.body.textContent).not.toContain("Potrero norte");
});

test("un nombre exacto que ya existe no se guarda: lo dice en el campo, con aria-invalid", async () => {
  await abrir("Potrero norte");
  await enviar("Potrero sur");
  const err = $(".sheet #p-error")!;
  expect(err.hidden).toBe(false);
  expect(err.textContent).toBe(NOMBRE_REPETIDO);
  expect($(".sheet #p-nom")!.getAttribute("aria-invalid")).toBe("true");
  expect($(".sheet #p-nom")!.getAttribute("aria-describedby")).toBe("p-error");
  expect((await filas("potreros")).map((p) => p.nombre).sort()).toEqual([
    "Potrero norte",
    "Potrero sur",
  ]);
  // Al escribir, el error se quita.
  $<HTMLInputElement>(".sheet #p-nom")!.dispatchEvent(new Event("input", { bubbles: true }));
  expect(err.hidden).toBe(true);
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
  await tanda();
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
  $<HTMLSelectElement>(".sheet #p-unir")!.value = sur;
  tocar('.sheet [data-x="unir"]');
  await tanda();
  expect(document.body.textContent).toContain("¿Unir «Potrero norte» con «Potrero sur»?");
  await confirmar();
  expect((await filas("potreros")).map((p) => p.id)).toEqual([sur]);
  expect((await filas("animals")).filter((a) => a.potreroId === norte)).toEqual([]);
  expect((await filas("events")).filter((e) => e.potreroId === norte)).toEqual([]);
  expect((await filas("animals")).find((a) => a.id === "a1")!.potreroId).toBe(sur);
  await ir("");
  expect(ui.potrero).toBe("");
});

test("un potrero en uso no se puede borrar: lo dice y ofrece unir", async () => {
  await abrir("Potrero norte");
  expect($('.sheet [data-x="del"]')).toBeNull();
  expect($(".sheet .zona-borrar")!.textContent).toContain(
    "No se puede borrar: lo usan 1 animal y 1 registro",
  );
  await expect(borrarPotrero(idDe("Potrero norte"))).rejects.toBeInstanceOf(PotreroEnUso);
  expect((await filas("potreros")).length).toBe(2);
});

test("un potrero que nadie usa se borra (con confirmación)", async () => {
  await put("potreros", { id: "libre", creado: 1, nombre: "Libre", tipo: "propio" });
  S.potreros.push({ id: "libre", creado: 1, nombre: "Libre", tipo: "propio" });
  await abrir("Libre");
  tocar('.sheet [data-x="del"]');
  await tanda();
  await confirmar();
  expect((await filas("potreros")).map((p) => p.id)).not.toContain("libre");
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
  await put("potreros", { id: "x", creado: 1, nombre: "potrero norte", tipo: "propio" });
  S.potreros.push({ id: "x", creado: 1, nombre: "potrero norte", tipo: "propio" });
  await ir("potreros");
  expect($(".banner")!.textContent).toMatch(
    /^Parecen el mismo potrero: «(Potrero norte» y «potrero norte|potrero norte» y «Potrero norte)»\. Toca uno/,
  );
});

test("registro «Cambio de potrero»: un nombre parecido usa el que existe; uno nuevo crea el potrero", async () => {
  const registrar = async (nombre: string) => {
    await ir("animal-a1");
    tocar('[data-act="ev-new"]');
    await tanda();
    const tipo = $<HTMLSelectElement>(".sheet #e-tipo")!;
    tipo.value = "Cambio de potrero";
    tipo.dispatchEvent(new Event("change"));
    $<HTMLInputElement>(".sheet #e-pot")!.value = nombre;
    $<HTMLFormElement>(".sheet form")!.requestSubmit();
    await esperar();
  };
  await registrar("POTRERO SUR");
  expect((await filas("potreros")).length).toBe(2);
  expect((await filas("animals")).find((a) => a.id === "a1")!.potreroId).toBe(idDe("Potrero sur"));
  await registrar("Potrero del río");
  const rio = (await filas("potreros")).find((p) => p.nombre === "Potrero del río")!;
  expect((await filas("animals")).find((a) => a.id === "a1")!.potreroId).toBe(rio.id);
});
