// Respaldo v4 (las cuentas): validación estricta de categorías y movimientos, restaurar con cuentas
// (Reemplazar y Combinar), el aviso al reemplazar con un respaldo de antes de las cuentas, y que el
// respaldo nunca salga sin poderse restaurar.
import TEXTO from "./fixtures/respaldo-v1.json?raw";
import ZIP3 from "./fixtures/respaldo-v3.zip?inline";
import ZIP4 from "./fixtures/respaldo-v4.zip?inline";
import { beforeEach, expect, test } from "vitest";
import { put } from "../src/db/idb";
import { S, loadAll } from "../src/state";
import {
  aplicarRespaldo,
  AVISO_ANTES_DE_CUENTAS,
  convieneRespaldoAntes,
  leerArchivoRespaldo,
  leerRespaldo,
  motivoArchivo,
  avisoAlReemplazar,
  AVISO_ANTES_DE_VENTAS,
  preguntaRespaldoHTML,
} from "../src/backup/restore";
import { buildBackup } from "../src/backup/export";
import { crearZip } from "../src/backup/zip";
import { RespaldoInvalido, validarDatos, validarDatosV4, VERSION_MAX } from "../src/backup/validar";
import { baseNueva, filas } from "./helpers";
import { CATEGORIAS_EJEMPLO, MOVIMIENTOS_EJEMPLO } from "./cuentas-ejemplo";

const miniatura = async (full: Blob) => ({
  full,
  thumb: new Blob(["mini"], { type: "image/jpeg" }),
});
const bytes = (u: string) => {
  const b = atob(u.slice(u.indexOf(",") + 1)),
    a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
};
/** datos.json del fixture v4, sin fotos (las fotos se prueban aparte). */
async function datosV4() {
  const r = await leerArchivoRespaldo(new Blob([bytes(ZIP4)]));
  return {
    app: "mi-ganado",
    version: 4,
    fecha: r.fecha,
    // Sin archivado: así venían (al leerlo se agrega archivado false, como la migración v7).
    potreros: r.potreros.map(({ archivado: _, ...p }) => p),
    // Así venían en el archivo: sin origen (al leerlo se agrega origen "", como la migración v6).
    animals: r.animals.map(({ origen: _, ...a }) => a),
    events: r.events,
    reminders: r.reminders,
    categorias: r.categorias,
    movimientos: r.movimientos,
    photos: [],
  } as Record<string, any>; // se rompe a propósito, campo por campo
}
const rechaza = async (cambio: (d: Awaited<ReturnType<typeof datosV4>>) => void, que: RegExp) => {
  const d = await datosV4();
  cambio(d);
  expect(() => validarDatosV4(JSON.parse(JSON.stringify(d)))).toThrow(que);
};
const zipDe = (d: unknown) =>
  crearZip(
    [{ nombre: "datos.json", datos: new TextEncoder().encode(JSON.stringify(d)) }],
    new Date(0),
  );

beforeEach(baseNueva);

test("el fixture v4 pasa la validación tal cual y trae las cuentas de ejemplo", async () => {
  const d = await datosV4();
  expect(validarDatosV4(JSON.parse(JSON.stringify(d)))).toEqual(d);
  expect(d.categorias).toEqual(CATEGORIAS_EJEMPLO);
  expect(d.movimientos).toEqual(MOVIMIENTOS_EJEMPLO);
});

test("un v7 (de una app más nueva) da VERSION", async () => {
  expect(VERSION_MAX).toBe(6);
  const d = await datosV4();
  d.version = 7;
  const e = await leerArchivoRespaldo(new Blob([await zipDe(d)])).catch((x: unknown) => x);
  expect(motivoArchivo(e)).toBe("VERSION");
});

test("monto: entero seguro de 1 a 100 000 000 000; ni texto, ni decimales, ni NaN", async () => {
  for (const malo of [0, -1, 1.5, 100000000001, 2 ** 53, "1500", null, true, "NaN", [1]])
    await rechaza((d) => (d.movimientos[0].monto = malo), /movimientos\[0\]\.monto/);
  // JSON no tiene NaN ni Infinity: JSON.stringify los vuelve null, que también se rechaza.
  await rechaza((d) => (d.movimientos[0].monto = Number.NaN), /movimientos\[0\]\.monto/);
  await rechaza((d) => delete d.movimientos[0].monto, /movimientos\[0\]\.monto/);
  const d = await datosV4();
  d.movimientos[0].monto = 1;
  d.movimientos[1].monto = 100000000000;
  expect(validarDatosV4(JSON.parse(JSON.stringify(d))).movimientos[1].monto).toBe(100000000000);
});

test("la categoría del movimiento tiene que existir (fija o del archivo) y ser del mismo tipo", async () => {
  await rechaza(
    (d) => (d.movimientos[0].categoriaId = "cat-otra"),
    /categoriaId: la categoría no existe/,
  );
  await rechaza((d) => (d.movimientos[0].categoriaId = "fija-inventada"), /no existe/);
  await rechaza((d) => (d.movimientos[0].categoriaId = "fija-venta-leche"), /de otro tipo/);
  await rechaza((d) => (d.movimientos[2].categoriaId = "cat-combustible"), /de otro tipo/);
  await rechaza((d) => (d.movimientos[0].categoriaId = "<img>"), /id inválido/);
  // Venta de animales la pone la app sola (desde F3): a mano no.
  await rechaza(
    (d) => (d.movimientos[2].categoriaId = "fija-venta-animales"),
    /la pone la app sola/,
  );
  // Una archivada sí vale: sus movimientos se conservan.
  const d = await datosV4();
  expect(d.categorias[1].archivada).toBe(true);
  expect(d.movimientos[3].categoriaId).toBe(d.categorias[1].id);
});

test("tipo y origen de su lista; animalId y refId vacíos en el v4", async () => {
  await rechaza((d) => (d.movimientos[0].tipo = "prestamo"), /movimientos\[0\]\.tipo/);
  await rechaza((d) => (d.movimientos[0].origen = "venta"), /movimientos\[0\]\.origen/);
  await rechaza((d) => delete d.movimientos[0].origen, /movimientos\[0\]\.origen/);
  await rechaza((d) => (d.movimientos[0].animalId = "a1"), /movimientos\[0\]\.animalId/);
  await rechaza((d) => (d.movimientos[0].refId = "x"), /movimientos\[0\]\.refId/);
  await rechaza((d) => (d.movimientos[0].fecha = "2026-02-30"), /movimientos\[0\]\.fecha/);
  await rechaza((d) => (d.movimientos[0].detalle = "x".repeat(2001)), /movimientos\[0\]\.detalle/);
  await rechaza((d) => (d.movimientos[1].id = d.movimientos[0].id), /id repetido/);
});

test("la categoría propia: nombre limpio de hasta 60, tipo conocido, archivada sí o no, y nunca un id fija-", async () => {
  await rechaza((d) => (d.categorias[0].id = "fija-medicina"), /reservado/);
  await rechaza((d) => (d.categorias[0].id = "fija-nueva"), /reservado/);
  await rechaza((d) => (d.categorias[0].nombre = ""), /categorias\[0\]\.nombre/);
  await rechaza((d) => (d.categorias[0].nombre = " Diésel"), /categorias\[0\]\.nombre/);
  await rechaza((d) => (d.categorias[0].nombre = "x".repeat(61)), /categorias\[0\]\.nombre/);
  await rechaza((d) => (d.categorias[0].tipo = "ambos"), /categorias\[0\]\.tipo/);
  await rechaza((d) => (d.categorias[0].archivada = "no"), /categorias\[0\]\.archivada/);
  await rechaza((d) => (d.categorias[0].creado = -1), /categorias\[0\]\.creado/);
  await rechaza((d) => (d.categorias = {}), /categorias: no es una lista/);
  await rechaza((d) => delete d.movimientos, /movimientos: no es una lista/);
});

test("campos que no conoce se descartan (también «__proto__»)", async () => {
  const d = await datosV4();
  const texto = JSON.stringify(d)
    .replace('"id":"mov1"', '"id":"mov1","__proto__":{"x":1},"raro":"<script>"')
    .replace('"id":"cat-combustible"', '"id":"cat-combustible","color":"rojo"');
  const v = validarDatosV4(JSON.parse(texto));
  expect(Object.keys(v.movimientos[0])).toEqual([
    "id",
    "creado",
    "tipo",
    "fecha",
    "monto",
    "categoriaId",
    "detalle",
    "animalId",
    "origen",
    "refId",
  ]);
  expect(Object.keys(v.categorias[0])).toEqual(["id", "creado", "nombre", "tipo", "archivada"]);
});

test("validarDatos manda cada versión a su validador; un v3 no se lee con las reglas del v4", async () => {
  const r3 = await leerArchivoRespaldo(new Blob([bytes(ZIP3)]));
  expect(r3.version).toBe(3);
  expect(r3.categorias).toEqual([]);
  expect(r3.movimientos).toEqual([]);
  const d = await datosV4();
  expect(validarDatos(JSON.parse(JSON.stringify(d))).version).toBe(4);
  // Un v3 con cuentas pegadas: el validador v3 las descarta (no las conoce), no las mete en la base.
  const v3 = { ...d, version: 3 };
  expect("categorias" in validarDatos(JSON.parse(JSON.stringify(v3)))).toBe(false);
});

test("un movimiento con la categoría que falta, por el camino del archivo, da DANADO", async () => {
  const d = await datosV4();
  d.categorias = [];
  const e = await leerArchivoRespaldo(new Blob([await zipDe(d)])).catch((x: unknown) => x);
  expect(e).toBeInstanceOf(RespaldoInvalido);
  expect(motivoArchivo(e)).toBe("DANADO");
});

test("Reemplazar deja exactamente las cuentas del archivo", async () => {
  await put("categorias", { id: "mia", creado: 1, nombre: "Mía", tipo: "gasto", archivada: false });
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP4)])), "rep", miniatura);
  expect(await filas("categorias")).toEqual(
    [...CATEGORIAS_EJEMPLO].sort((a, b) => a.id.localeCompare(b.id)),
  );
  expect((await filas("movimientos")).length).toBe(MOVIMIENTOS_EJEMPLO.length);
});

test("Reemplazar con un respaldo de antes de las cuentas las borra (por eso se avisa antes)", async () => {
  await put("movimientos", { ...MOVIMIENTOS_EJEMPLO[0] });
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP3)])), "rep", miniatura);
  expect(await filas("movimientos")).toEqual([]);
});

test("Combinar conserva las cuentas del celular, junta categorías por nombre exacto y tipo, y no repite", async () => {
  // En el celular: «Combustible» con otro id y un gasto propio.
  await put("categorias", {
    id: "mia",
    creado: 1,
    nombre: "Combustible",
    tipo: "gasto",
    archivada: false,
  });
  await put("movimientos", { ...MOVIMIENTOS_EJEMPLO[1], id: "mio", categoriaId: "mia" });
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP4)])), "mez", miniatura);
  const cats = await filas("categorias");
  expect(cats.map((c) => c.id).sort()).toEqual(["cat-queso", "mia"]);
  const ms = await filas("movimientos");
  expect(ms.map((m) => m.id).sort()).toEqual(["mio", "mov1", "mov2", "mov3", "mov4", "mov5"]);
  // El gasto del archivo en «Combustible» pasa a la del celular.
  expect(ms.find((m) => m.id === "mov2")!.categoriaId).toBe("mia");
  // Combinar un respaldo de antes de las cuentas no toca las del celular.
  await aplicarRespaldo(await leerArchivoRespaldo(new Blob([bytes(ZIP3)])), "mez", miniatura);
  expect((await filas("movimientos")).length).toBe(6);
});

test("el aviso de «antes de las cuentas» sale solo si el archivo no las trae y el celular tiene alguna", () => {
  expect(AVISO_ANTES_DE_CUENTAS).toBe(
    "Este respaldo es de antes de las cuentas: si reemplazas, se borran tus gastos, ingresos, ventas, alquileres y pagos.",
  );
  const manual = { origen: "manual" as const },
    compra = { origen: "compra" as const };
  const nada = { movimientos: [], categorias: [], ventas: [] };
  for (const version of [1, 2, 3]) {
    expect(avisoAlReemplazar({ version }, nada)).toBeNull();
    expect(avisoAlReemplazar({ version }, { ...nada, movimientos: [manual] })).toBe(
      AVISO_ANTES_DE_CUENTAS,
    );
    expect(avisoAlReemplazar({ version }, { ...nada, categorias: [1] })).toBe(
      AVISO_ANTES_DE_CUENTAS,
    );
    expect(avisoAlReemplazar({ version }, { ...nada, ventas: [1] })).toBe(AVISO_ANTES_DE_CUENTAS);
  }
  // Un v4 trae las cuentas: solo se avisa si el celular tiene ventas o precios de compra.
  expect(
    avisoAlReemplazar({ version: 4 }, { ...nada, movimientos: [manual], categorias: [1] }),
  ).toBeNull();
  expect(AVISO_ANTES_DE_VENTAS).toBe(
    "Este respaldo es de antes de las ventas: si reemplazas, se borran tus ventas, precios de compra, alquileres y pagos.",
  );
  expect(avisoAlReemplazar({ version: 4 }, { ...nada, ventas: [1] })).toBe(AVISO_ANTES_DE_VENTAS);
  expect(avisoAlReemplazar({ version: 4 }, { ...nada, movimientos: [manual, compra] })).toBe(
    AVISO_ANTES_DE_VENTAS,
  );
  expect(
    avisoAlReemplazar({ version: 5 }, { movimientos: [compra], categorias: [1], ventas: [1] }),
  ).toBeNull();
});

test("con solo cuentas (sin animales) también se ofrece guardar un respaldo antes de reemplazar, y se cuentan", () => {
  const s = { animals: [], photos: [], movimientos: [1, 2], lastBackup: null };
  expect(convieneRespaldoAntes(s)).toBe(true);
  expect(preguntaRespaldoHTML(s)).toContain("0 animales, 0 fotos y 2 gastos e ingresos");
  expect(
    convieneRespaldoAntes({ animals: [], photos: [], movimientos: [], lastBackup: null }),
  ).toBe(false);
});

test("exploit: un gasto de una categoría perdida no deja un respaldo sin poder restaurar", async () => {
  await aplicarRespaldo(leerRespaldo(TEXTO), "rep", miniatura);
  await put("movimientos", { ...MOVIMIENTOS_EJEMPLO[1], categoriaId: "ya-no-existe" });
  await loadAll();
  const r = await leerArchivoRespaldo(await buildBackup(new Date(0)));
  expect(r.movimientos.map((m) => m.categoriaId)).toEqual(["ya-no-existe"]);
  expect(r.categorias).toEqual([
    {
      id: "ya-no-existe",
      creado: MOVIMIENTOS_EJEMPLO[1].creado,
      nombre: "Categoría recuperada",
      tipo: "gasto",
      archivada: true,
    },
  ]);
  expect(S.categorias).toEqual([]); // el celular no cambia: solo el archivo la lleva
});
