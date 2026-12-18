// Los respaldos nuevos se llaman mi-ganado-respaldo-AAAA-MM-DD.ganado (por dentro, el mismo ZIP) y
// van con tipo application/octet-stream. Restaurar acepta .ganado, los .zip de antes y los .json v1:
// mira los bytes, no la extensión.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import ZIP from "./fixtures/respaldo-v2.zip?inline";
import HTML from "../index.html?raw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { S, loadAll } from "../src/state";
import { buildBackup, entregarRespaldo, nombreRespaldo, TIPO_RESPALDO } from "../src/backup/export";
import { aplicarRespaldo, leerArchivoRespaldo, leerRespaldo } from "../src/backup/restore";
import { baseNueva, filas } from "./helpers";

const miniatura = async (full: Blob) => ({
  full,
  thumb: new Blob(["mini"], { type: "image/jpeg" }),
});
const bytesZip = () => {
  const b = atob(ZIP.slice(ZIP.indexOf(",") + 1)),
    a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
};
/** Lo que hay en la base, sin los Blob (se comparan aparte). */
const contenido = async () => ({
  animals: await filas("animals"),
  events: await filas("events"),
  reminders: await filas("reminders"),
  photos: (await filas("photos")).map(({ thumb: _, ...p }) => p),
});

beforeEach(baseNueva);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("el nombre nuevo es mi-ganado-respaldo-AAAA-MM-DD.ganado, con tipo genérico", async () => {
  expect(nombreRespaldo("2026-12-18")).toBe("mi-ganado-respaldo-2026-12-18.ganado");
  expect(TIPO_RESPALDO).toBe("application/octet-stream");
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  await loadAll();
  const f = await buildBackup(new Date("2026-12-18T15:00:00Z"));
  expect(f.name).toMatch(/^mi-ganado-respaldo-\d{4}-\d{2}-\d{2}\.ganado$/);
  expect(f.type).toBe("application/octet-stream");
  // Por dentro, un ZIP: empieza con PK\x03\x04.
  expect([...new Uint8Array(await f.slice(0, 4).arrayBuffer())]).toEqual([0x50, 0x4b, 3, 4]);
});

test("un respaldo .ganado nuevo y un .zip viejo se restauran igual", async () => {
  // El .zip viejo: el respaldo congelado de tests/fixtures, con su nombre y tipo de antes.
  const viejo = new File([bytesZip()], "mi-ganado-respaldo-2026-12-15.zip", {
    type: "application/zip",
  });
  await aplicarRespaldo(await leerArchivoRespaldo(viejo), "rep", miniatura);
  await loadAll();
  const desdeZip = await contenido();
  expect(desdeZip.animals).toHaveLength(3);
  expect(desdeZip.photos).toHaveLength(3);

  // Con esos datos se arma un .ganado nuevo, y se restaura en un celular vacío.
  const nuevo = await buildBackup(new Date("2026-12-18T15:00:00Z"));
  expect(nuevo.name.endsWith(".ganado")).toBe(true);
  await baseNueva();
  await loadAll();
  expect(S.animals).toHaveLength(0);
  await aplicarRespaldo(await leerArchivoRespaldo(nuevo), "rep", miniatura);
  await loadAll();
  expect(await contenido()).toEqual(desdeZip);
  // Las fotos completas, byte a byte.
  const fulls = async () =>
    Promise.all(
      (await filas("full")).map(async (f) => [
        f.id,
        [...new Uint8Array(await f.blob.arrayBuffer())],
      ]),
    );
  const deGanado = await fulls();
  await baseNueva();
  await aplicarRespaldo(await leerArchivoRespaldo(viejo), "rep", miniatura);
  expect(await fulls()).toEqual(deGanado);
});

test("un .json v1 de antes también se restaura", async () => {
  const v1 = new File([TEXTO], "mi-ganado-respaldo.json", { type: "application/json" });
  await aplicarRespaldo(await leerArchivoRespaldo(v1), "rep", miniatura);
  expect(await filas("animals")).toHaveLength(3);
});

test("el campo de restaurar acepta .ganado, .zip y .json, y en iOS deja elegir un .ganado", () => {
  const accept = /id="inRestore"[^>]*accept="([^"]*)"/.exec(HTML)?.[1];
  expect(accept?.split(",")).toEqual([".ganado", ".zip", ".json", "application/octet-stream"]);
  // iOS (WebKit, WKFileUploadPanel.mm) no conoce .ganado: esa extensión no aporta nada. Si quedaran
  // solo tipos que iOS sí conoce (application/zip, application/json), el selector dejaría el .ganado
  // en gris. application/octet-stream es el tipo genérico de datos. En Android (Chrome,
  // SelectFileDialog.java) ese tipo genérico quita el filtro: se ve cualquier archivo.
  expect(accept).not.toMatch(/application\/(zip|json)/);
});

test("Chrome de Android no comparte .ganado (NotAllowedError): el respaldo se descarga con su nombre", async () => {
  const enlaces: { href: string; download: string; click: () => void; remove: () => void }[] = [];
  const toast = { textContent: "", hidden: true };
  vi.stubGlobal("document", {
    querySelector: (s: string) => (s === "#toast" ? toast : null),
    createElement: () => {
      const a = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
      enlaces.push(a);
      return a;
    },
    body: { appendChild: () => {} },
  });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:respaldo");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  // Como Chrome: canShare dice que sí (no revisa tipos) y share() rechaza la extensión.
  const share = vi.fn(async () => {
    throw new DOMException("Permission denied", "NotAllowedError");
  });
  vi.stubGlobal("navigator", { canShare: () => true, share });
  const f = new File(["x"], nombreRespaldo("2026-12-18"), { type: TIPO_RESPALDO });
  expect(await entregarRespaldo(f)).toBe(true);
  expect(share).toHaveBeenCalledTimes(1);
  expect(enlaces).toHaveLength(1);
  expect(enlaces[0].download).toBe("mi-ganado-respaldo-2026-12-18.ganado");
  expect(toast.textContent).toBe("Respaldo descargado");
});
