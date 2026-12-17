// Borrar va aparte de Guardar y de los botones de todos los días: con guantes, un toque que se
// corre no debe caer en Borrar. (La confirmación sigue, pero no hace falta llegar a ella.)
import { expect, test } from "vitest";
import { eventSheetHTML } from "../src/sheets/event";
import { remSheetHTML } from "../src/sheets/reminder";
import { visorHTML } from "../src/ui/lightbox";
import { hojaRestaurarHTML } from "../src/backup/restore";

/** Contenido de la primera fila de botones `.btns` del HTML. */
const filaBotones = (html: string) => /<div class="btns[^"]*">([\s\S]*?)<\/div>/.exec(html)![1];

const ev = { tipo: "Vacuna", fecha: "2026-12-16", detalle: "", peso: "", potrero: "" };
const rem = { fecha: "2026-12-16", texto: "Vacunar" };

test.each([
  ["registro", eventSheetHTML(ev, [], true)],
  ["recordatorio", remSheetHTML(rem, true)],
])("al editar un %s, Borrar no está en la fila de Guardar sino abajo y aparte", (_, html) => {
  const fila = filaBotones(html);
  expect(fila).toContain('data-x="cancel"');
  expect(fila).toContain('type="submit"');
  expect(fila).not.toContain('data-x="del"');
  expect(html).toMatch(
    /<div class="zona-borrar"><button type="button" class="btn danger block" data-x="del">Borrar este \w+<\/button><\/div><\/form>$/,
  );
  expect(html.indexOf('data-x="del"')).toBeGreaterThan(html.indexOf('type="submit"'));
});

test.each([
  ["registro", eventSheetHTML(ev, [], false)],
  ["recordatorio", remSheetHTML(rem, false)],
])("al crear un %s no hay Borrar", (_, html) => {
  expect(html).not.toContain('data-x="del"');
});

test("en el visor, Borrar está arriba, en el lado opuesto a Cerrar, y no junto a las flechas", () => {
  const html = visorHTML(["blob:a"]);
  const arriba = /<div class="lb-top">([\s\S]*?)<\/div>/.exec(html)![1];
  const abajo = /<div class="lb-bar">([\s\S]*?)<\/div>/.exec(html)![1];
  expect(arriba).toMatch(
    /^<button data-lb="close">Cerrar<\/button><span id="lbn"><\/span><button class="del" data-lb="del" aria-label="Borrar esta foto">Borrar<\/button>$/,
  );
  expect(abajo).not.toContain("del");
  expect(abajo).toMatch(
    /data-lb="prev"[\s\S]*data-lb="cover"[\s\S]*data-lb="edit"[\s\S]*data-lb="next"/,
  );
});

test("al restaurar, «Reemplazar todo» se ve de peligro, no como el botón principal", () => {
  const html = hojaRestaurarHTML({ animals: [], photos: [], fecha: "2026-12-16T00:00:00Z" });
  expect(html).toContain(
    '<button class="btn danger" data-x="rep">Reemplazar todo lo que hay ahora</button>',
  );
  expect(html).not.toMatch(/class="btn primary"[^>]*data-x="rep"/);
});
