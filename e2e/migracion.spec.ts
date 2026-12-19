// Migración v3 → v4 en un navegador de verdad: un celular con la base de la versión publicada hoy
// (v3, el potrero como texto) abre la versión nueva. La base v3 se arma antes de abrir la app, con el
// esquema congelado y sin el código de la app, desde otra página del mismo sitio (manifest.json).
// Después: la app migra, cada animal sigue en su potrero, la foto se sigue viendo, nada quedó con el
// texto de antes, y «Unir potreros» junta los que solo cambian en mayúsculas.
import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { FOTO_1, HOY, irALista, sinUpgradeEnWebKit } from "./ayudas";

test("un celular con la base v3 abre la versión nueva: migra sin perder nada", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await sinUpgradeEnWebKit(page);
  await page.clock.install({ time: HOY });
  const jpeg = [...(await readFile(FOTO_1))];

  await page.goto("./manifest.json");
  await page.evaluate(async (bytes) => {
    // Esquema v3 tal como se publicó (congelado aquí).
    const d = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open("mi-ganado", 3);
      r.onupgradeneeded = () => {
        const b = r.result;
        b.createObjectStore("animals", { keyPath: "id" });
        b.createObjectStore("photos", { keyPath: "id" }).createIndex("animalId", "animalId");
        b.createObjectStore("full", { keyPath: "id" });
        b.createObjectStore("events", { keyPath: "id" }).createIndex("animalId", "animalId");
        b.createObjectStore("reminders", { keyPath: "id" }).createIndex("animalId", "animalId");
        b.createObjectStore("meta", { keyPath: "k" });
        b.createObjectStore("etapa", { keyPath: "id" });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const animal = (id: string, arete: string, potrero: string) => ({
      id,
      creado: 1,
      portadaId: id === "a1" ? "f1" : null,
      arete,
      nombre: "",
      areteOficial: "",
      sexo: "H",
      raza: "",
      nacimiento: "",
      madre: "",
      padre: "",
      potrero,
      estado: "finca",
      estadoFecha: "",
      estadoNota: "",
      notas: "",
    });
    const foto = new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });
    await new Promise<void>((res, rej) => {
      const tx = d.transaction(["animals", "events", "photos", "full", "meta"], "readwrite");
      tx.objectStore("animals").put(animal("a1", "101", " Norte "));
      tx.objectStore("animals").put(animal("a2", "102", "norte"));
      tx.objectStore("animals").put(animal("a3", "103", ""));
      tx.objectStore("events").put({
        id: "e1",
        animalId: "a1",
        tipo: "Cambio de potrero",
        fecha: "2026-01-15",
        detalle: "",
        peso: "",
        potrero: "Norte",
        creado: 2,
      });
      tx.objectStore("photos").put({
        id: "f1",
        animalId: "a1",
        fecha: "2026-01-15",
        nota: "",
        thumb: foto,
        creado: 3,
      });
      tx.objectStore("full").put({ id: "f1", blob: foto });
      tx.objectStore("meta").put({ k: "lastBackup", v: new Date().toISOString() });
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    d.close();
  }, jpeg);

  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1, name: "Mi Ganado" })).toBeVisible();
  const tarjeta = (arete: string) =>
    page.locator("#lista .card").filter({ hasText: "Arete " + arete });
  await expect(tarjeta("101")).toContainText("Norte");
  await expect(tarjeta("102")).toContainText("norte");
  await expect(tarjeta("103")).not.toContainText("orte");

  // La base quedó en v4: ningún animal ni registro con el texto de antes, y un potrero por nombre.
  const base = await page.evaluate(async () => {
    const d = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open("mi-ganado");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const todo = (t: string) =>
      new Promise<Record<string, unknown>[]>((res) => {
        const r = d.transaction(t).objectStore(t).getAll();
        r.onsuccess = () => res(r.result as Record<string, unknown>[]);
      });
    const out = {
      version: d.version,
      potreros: (await todo("potreros")).map((p) => p.nombre as string).sort(),
      conTexto: [...(await todo("animals")), ...(await todo("events"))].filter(
        (f) => "potrero" in f,
      ).length,
      fotos: (await todo("full")).map((f) => (f.blob as Blob).size),
      // De v3 sigue de largo hasta la actual (v7): las cuentas, las ventas y los pagos llegan vacíos.
      cuentas: (await todo("categorias")).length + (await todo("movimientos")).length,
      ventas: (await todo("ventas")).length,
      pagos: (await todo("pagosAlquiler")).length,
      // v7: cada potrero (los que creó la v4) propio y sin archivar, archivado al final.
      archivado: (await todo("potreros")).map((p) => [Object.keys(p).at(-1), p.archivado, p.tipo]),
      // v6: cada animal con origen "" al final (después de que la v4 cambió potrero por potreroId).
      origen: (await todo("animals")).map((a) => [
        Object.keys(a).at(-1),
        a.origen,
        typeof a.potreroId,
      ]),
    };
    d.close();
    return out;
  });
  expect(base).toEqual({
    version: 7,
    potreros: ["norte", "Norte"].sort(),
    conTexto: 0,
    fotos: [jpeg.length],
    cuentas: 0,
    ventas: 0,
    pagos: 0,
    archivado: [
      ["archivado", false, "propio"],
      ["archivado", false, "propio"],
    ],
    origen: base.origen.map(() => ["origen", "", "string"]),
  });

  await test.step("la foto se sigue viendo y el historial dice a qué potrero entró", async () => {
    await tarjeta("101").click();
    const portada = page.locator(".hero img");
    await expect(portada).toBeVisible();
    expect(
      await portada.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth)),
    ).toBeGreaterThan(0);
    await expect(page.locator("#app")).toContainText("→ Norte");
  });

  await test.step("Potreros avisa los parecidos y «Unir» los junta", async () => {
    await irALista(page);
    await page.getByRole("link", { name: "Potreros" }).click();
    await expect(page.locator(".banner")).toContainText("Parecen el mismo potrero");
    await page
      .locator('[data-v^="potrero-"]')
      .filter({ hasText: /^norte/ })
      .click();
    await expect(page.locator("#app h1")).toHaveText("norte");
    await expect(page.getByLabel("Unir con otro potrero").locator("option")).toHaveText(["Norte"]);
    await page.locator("#app").getByRole("button", { name: "Unir", exact: true }).click();
    await expect(page.locator(".overlay .sheet").last()).toContainText(
      "¿Unir «norte» con «Norte»?",
    );
    await page.locator(".overlay .sheet").last().getByRole("button", { name: "Unir" }).click();
    await expect(page.locator('[data-v^="potrero-"]')).toHaveCount(1);
    await expect(page.locator(".banner")).toHaveCount(0);
    await irALista(page);
    await expect(tarjeta("102")).toContainText("Norte");
  });

  expect(errores, "Errores de JavaScript en la página").toEqual([]);
});
