// Cuentas de la finca: categorías (fijas y propias), montos en colones enteros, períodos y totales.
// Todo aquí es puro (no toca la base ni la pantalla): lo usan las hojas, la pantalla Cuentas, el
// validador del respaldo y las pruebas.
import { norm } from "../lib/text";
import type { Categoria, Movimiento, TipoMovimiento } from "./types";

/** Categoría fija: viene con la app, no se guarda en la base y no se puede cambiar. */
export interface CategoriaFija extends Categoria {
  /** La pone la app sola (las ventas): no sale para elegir a mano. */
  automatica: boolean;
}
const fija = (id: string, nombre: string, tipo: TipoMovimiento, automatica = false) =>
  ({ id: "fija-" + id, creado: 0, nombre, tipo, archivada: false, automatica }) as CategoriaFija;
/** Las fijas, en el orden en que salen. Sus ids no cambian nunca: los guardan los movimientos y los respaldos. */
export const CATEGORIAS_FIJAS: readonly CategoriaFija[] = [
  fija("medicina", "Medicina y veterinario", "gasto"),
  fija("alimento", "Alimento y suplementos", "gasto"),
  fija("mano-obra", "Mano de obra", "gasto"),
  fija("alquiler", "Alquiler de potrero", "gasto"),
  fija("mantenimiento", "Mantenimiento y cercas", "gasto"),
  fija("transporte", "Transporte", "gasto"),
  fija("compra-animales", "Compra de animales", "gasto"),
  fija("otros-gastos", "Otros gastos", "gasto"),
  fija("venta-animales", "Venta de animales", "ingreso", true),
  fija("venta-leche", "Venta de leche", "ingreso"),
  fija("otros-ingresos", "Otros ingresos", "ingreso"),
];
/** Ids reservados para las fijas: una categoría propia no puede empezar así. */
export const PREFIJO_FIJA = "fija-";
const FIJAS = new Map(CATEGORIAS_FIJAS.map((c) => [c.id, c]));
export const esFija = (id: string) => FIJAS.has(id);

/** La categoría con ese id, fija o propia, o undefined si no existe. */
export const categoriaDe = (id: string, propias: Categoria[]): Categoria | undefined =>
  FIJAS.get(id) ?? propias.find((c) => c.id === id);

/**
 * Categorías para elegir en la hoja de un gasto o un ingreso: las del tipo, sin las automáticas ni
 * las archivadas (salvo `actual`, la del movimiento que se edita). Primero las usadas antes, de la
 * más reciente a la más vieja; después las demás, en su orden (las fijas y luego las propias).
 */
export function categoriasParaElegir(
  tipo: TipoMovimiento,
  propias: Categoria[],
  movimientos: Movimiento[],
  actual = "",
) {
  const todas: Categoria[] = [
    ...CATEGORIAS_FIJAS.filter((c) => c.tipo === tipo && !c.automatica),
    ...propias.filter((c) => c.tipo === tipo && (!c.archivada || c.id === actual)),
  ];
  const ultima = new Map<string, string>();
  for (const m of movimientos)
    if (m.tipo === tipo) {
      const k = m.fecha + "\u0000" + String(m.creado).padStart(16, "0");
      if ((ultima.get(m.categoriaId) ?? "") < k) ultima.set(m.categoriaId, k);
    }
  const usadas = todas
    .filter((c) => ultima.has(c.id))
    .sort((a, b) => (ultima.get(b.id)! < ultima.get(a.id)! ? -1 : 1));
  return [...usadas, ...todas.filter((c) => !ultima.has(c.id))];
}

/** ¿Ya hay otra categoría (fija o propia) del mismo tipo con ese nombre? Mayúsculas y tildes no cuentan. */
export const nombreCategoriaUsado = (
  nombre: string,
  tipo: TipoMovimiento,
  propias: Categoria[],
  salvo = "",
) =>
  [...CATEGORIAS_FIJAS, ...propias].some(
    (c) => c.id !== salvo && c.tipo === tipo && norm(c.nombre) === norm(nombre.trim()),
  );

// Montos: colones enteros.

export const MONTO_MAX = 100_000_000_000;
export type LecturaMonto =
  { monto: number; error?: undefined } | { monto?: undefined; error: string };
export const ERROR_CENTIMOS = "Sin céntimos: escribe solo colones enteros.";
/**
 * Lee lo que se escribió en un campo de monto. Se quitan ₡, los espacios, y los puntos o comas que
 * separan miles («1.500.000», «1,500,000», «1 500 000»). Si termina en un separador con 1 o 2 cifras
 * («1500,50», «1,5») son céntimos: error, nunca se lee «1500,50» como 150 050.
 */
export function leerMonto(texto: string): LecturaMonto {
  const t = texto.replace(/[₡\s\u00a0\u202f]/g, "");
  if (!t) return { error: "Escribe el monto." };
  if (t.startsWith("-")) return { error: "El monto tiene que ser mayor que cero." };
  if (/[.,]\d{1,2}$/.test(t)) return { error: ERROR_CENTIMOS };
  if (!/^(\d+|\d{1,3}([.,]\d{3})+)$/.test(t)) return { error: "Escribe solo números." };
  const n = Number(t.replace(/[.,]/g, ""));
  if (n < 1) return { error: "El monto tiene que ser mayor que cero." };
  if (n > MONTO_MAX)
    return { error: "El monto es demasiado grande (el máximo es ₡100 000 000 000)." };
  return { monto: n };
}
const FORMATO = new Intl.NumberFormat("es-CR", {
  style: "currency",
  currency: "CRC",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
/** «₡1 500 000». Siempre se muestra positivo: si es gasto o pérdida, lo dice una palabra. */
export const formatoMonto = (n: number) => FORMATO.format(Math.abs(n));
/** Para el lector de pantalla: «1500000 colones» (VoiceOver lee bien el número sin separadores). */
export const montoParaLector = (n: number) =>
  Math.abs(n) + (Math.abs(n) === 1 ? " colón" : " colones");

/** Ganancia, pérdida o ninguna, con palabras (no solo color ni signo). */
export function resultado(ingresos: number, gastos: number) {
  const r = ingresos - gastos;
  return {
    valor: r,
    palabra: r > 0 ? "Ganancia" : r < 0 ? "Pérdida" : "Sin ganancia ni pérdida",
    clase: r > 0 ? "ganancia" : r < 0 ? "perdida" : "",
  };
}

// Períodos.

export type Periodo =
  { tipo: "mes" } | { tipo: "anio" } | { tipo: "rango"; desde: string; hasta: string };
/** Primer y último día del período, ambos incluidos, como "YYYY-MM-DD". null si el rango está al revés o incompleto. */
export function limites(p: Periodo, hoy: string): { desde: string; hasta: string } | null {
  const [a, m] = hoy.split("-");
  if (p.tipo === "mes") {
    const ult = new Date(+a, +m, 0).getDate();
    return { desde: a + "-" + m + "-01", hasta: a + "-" + m + "-" + String(ult).padStart(2, "0") };
  }
  if (p.tipo === "anio") return { desde: a + "-01-01", hasta: a + "-12-31" };
  if (!p.desde || !p.hasta || p.desde > p.hasta) return null;
  return { desde: p.desde, hasta: p.hasta };
}
/** Movimientos con fecha dentro del período (los dos bordes cuentan), del más nuevo al más viejo. */
export const delPeriodo = (ms: Movimiento[], l: { desde: string; hasta: string }) =>
  ms
    .filter((m) => m.fecha >= l.desde && m.fecha <= l.hasta)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado - a.creado);

/** Totales de una lista de movimientos: ingresos, gastos y por categoría (de mayor a menor). */
export function totales(ms: Movimiento[]) {
  let ingresos = 0,
    gastos = 0;
  const porCat = new Map<
    string,
    { categoriaId: string; tipo: TipoMovimiento; total: number; n: number }
  >();
  for (const m of ms) {
    if (m.tipo === "ingreso") ingresos += m.monto;
    else gastos += m.monto;
    const x = porCat.get(m.categoriaId) ?? {
      categoriaId: m.categoriaId,
      tipo: m.tipo,
      total: 0,
      n: 0,
    };
    x.total += m.monto;
    x.n++;
    porCat.set(m.categoriaId, x);
  }
  return {
    ingresos,
    gastos,
    categorias: [...porCat.values()].sort((a, b) => b.total - a.total),
  };
}

/**
 * Categorías para el respaldo: las propias y, por cada categoría que un movimiento usa pero ya no
 * existe (dato suelto), una archivada «Categoría recuperada» con ese id. Sin ella el archivo no se
 * podría restaurar (el validador exige que la categoría exista) y esos movimientos se perderían.
 */
export function categoriasParaRespaldo(propias: Categoria[], movimientos: Movimiento[]) {
  const ids = new Set(propias.map((c) => c.id));
  const extra: Categoria[] = [];
  for (const m of movimientos)
    if (!FIJAS.has(m.categoriaId) && !ids.has(m.categoriaId)) {
      ids.add(m.categoriaId);
      extra.push({
        id: m.categoriaId,
        creado: m.creado,
        nombre: "Categoría recuperada",
        tipo: m.tipo,
        archivada: true,
      });
    }
  return extra.length ? [...propias, ...extra] : propias;
}

/**
 * Al combinar un respaldo: una categoría del archivo con un id que ya está en el celular lo
 * sobrescribe; una con otro id pero el mismo nombre exacto y el mismo tipo que una que queda usa
 * esa (no se repite), y sus movimientos pasan a ella. Devuelve las categorías que hay que guardar y
 * los movimientos ya con su categoría.
 */
export function combinarCategorias(
  existentes: Categoria[],
  r: { categorias: Categoria[]; movimientos: Movimiento[] },
) {
  const final = new Map(existentes.map((c) => [c.id, c]));
  const guardar: Categoria[] = [];
  const cambio = new Map<string, string>();
  for (const c of r.categorias)
    if (final.has(c.id)) {
      final.set(c.id, c);
      guardar.push(c);
    }
  for (const c of r.categorias) {
    if (guardar.includes(c)) continue;
    const igual = [...final.values()].find((x) => x.nombre === c.nombre && x.tipo === c.tipo);
    if (igual) cambio.set(c.id, igual.id);
    else {
      final.set(c.id, c);
      guardar.push(c);
    }
  }
  return {
    categorias: guardar,
    movimientos: r.movimientos.map((m) =>
      cambio.has(m.categoriaId) ? { ...m, categoriaId: cambio.get(m.categoriaId)! } : m,
    ),
  };
}
