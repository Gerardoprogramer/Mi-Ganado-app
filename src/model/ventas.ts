// Compras y ventas de animales: pesos en décimas de kg, montos de cada animal y del lote, el gasto de
// compra (`compra_<animalId>`) y el ingreso de cada venta (`venta_<ventaId>`), y la ganancia o
// pérdida de cada animal vendido. Todo aquí es puro (no toca la base ni la pantalla): lo usan las
// pantallas, el repositorio, el validador del respaldo y las pruebas.
import type { Animal, Evento, Movimiento, Venta } from "./types";
import { categoriasParaRespaldo, leerMonto, resultado } from "./cuentas";
import type { Categoria } from "./types";

/** Categorías fijas de las compras y las ventas (ver CATEGORIAS_FIJAS). */
export const CAT_COMPRA = "fija-compra-animales";
export const CAT_VENTA = "fija-venta-animales";
/** Ids fijos: el gasto de compra de un animal y el ingreso de una venta. `uid()` nunca da "_". */
export const PREFIJO_COMPRA = "compra_";
export const PREFIJO_VENTA = "venta_";
export const idCompra = (animalId: string) => PREFIJO_COMPRA + animalId;
export const idIngresoVenta = (ventaId: string) => PREFIJO_VENTA + ventaId;

// Pesos: kg con un decimal, guardados como entero en décimas (452,5 kg = 4525).

/** Peso máximo: 3000 kg, en décimas. */
export const PESO_MAX = 30000;
export type LecturaPeso =
  { decimas: number; error?: undefined } | { decimas?: undefined; error: string };
export const ERROR_MILES_PESO = "Escribe el peso sin punto de miles: por ejemplo, 1200 o 452,5.";
export const ERROR_DECIMALES_PESO = "Escribe el peso con un solo decimal: por ejemplo, 452,5.";
/**
 * Lee un peso escrito: «452», «452,5» o «452.5» (coma o punto, un decimal). Con 3 cifras después del
 * separador («1.200») no se adivina si es mil doscientos o uno coma dos: error. Con 2 decimales, error.
 */
export function leerPeso(texto: string): LecturaPeso {
  const t = texto.replace(/[\s\u00a0\u202f]/g, "").replace(/kg$/i, "");
  if (!t) return { error: "Escribe el peso." };
  if (t.startsWith("-")) return { error: "El peso tiene que ser mayor que cero." };
  let d: number;
  if (/^\d+$/.test(t)) d = Number(t) * 10;
  else if (/^\d+[.,]\d$/.test(t)) d = Number(t.replace(/[.,]/, ""));
  else if (/^\d+[.,]\d{3}$/.test(t)) return { error: ERROR_MILES_PESO };
  else if (/^\d+[.,]\d{2,}$/.test(t)) return { error: ERROR_DECIMALES_PESO };
  else return { error: "Escribe solo números." };
  if (d < 1) return { error: "El peso tiene que ser mayor que cero." };
  if (d > PESO_MAX) return { error: "El peso es demasiado grande (el máximo es 3000 kg)." };
  return { decimas: d };
}
const FORMATO_PESO = new Intl.NumberFormat("es-CR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});
/** «452,5 kg». */
export const formatoPeso = (decimas: number) => FORMATO_PESO.format(decimas / 10) + " kg";
/** Para escribirlo en un campo: «452,5» (sin separador de miles, que leerPeso rechaza). */
export const pesoParaCampo = (decimas: number) =>
  String(Math.floor(decimas / 10)) + (decimas % 10 ? "," + (decimas % 10) : "");
/** Para el lector de pantalla: «452,5 kilos». */
export const pesoParaLector = (decimas: number) =>
  pesoParaCampo(decimas) + (decimas === 10 ? " kilo" : " kilos");

/** Monto de un animal: el peso por el precio por kilo, redondeado al colón (0,5 sube). */
export const montoLinea = (pesoDecimas: number, precioKilo: number) =>
  Math.round((pesoDecimas * precioKilo) / 10);

/**
 * Último peso registrado del animal que se puede leer como peso («Peso» del historial, por fecha y
 * hora de creación), o null. Es solo una sugerencia: el ganadero la acepta o escribe otro.
 */
export function ultimoPeso(animalId: string, events: Evento[]) {
  const pesos = events
    .filter((e) => e.animalId === animalId && e.tipo === "Peso" && e.peso)
    .sort((x, y) => y.fecha.localeCompare(x.fecha) || y.creado - x.creado);
  for (const e of pesos) {
    const l = leerPeso(e.peso);
    if (l.decimas !== undefined) return { decimas: l.decimas, fecha: e.fecha };
  }
  return null;
}

// Borrador de una venta (la pantalla #venta): lo escrito, tal cual, hasta guardar.

export interface BorradorLinea {
  peso: string;
  precio: string;
  /** El precio de este animal se escribió a mano: «Aplicar a todos» no lo pisa. */
  tocado: boolean;
}
export interface BorradorVenta {
  paso: 1 | 2 | 3;
  /** Animales elegidos, en el orden en que se eligieron. */
  ids: string[];
  /** Búsqueda del paso 1. */
  q: string;
  /** Precio por kilo general. */
  general: string;
  lineas: Record<string, BorradorLinea>;
  fecha: string;
  comprador: string;
  notas: string;
}
export const borradorVenta = (hoy: string, ids: string[] = []): BorradorVenta => ({
  paso: ids.length ? 2 : 1,
  ids,
  q: "",
  general: "",
  lineas: Object.fromEntries(ids.map((id) => [id, { peso: "", precio: "", tocado: false }])),
  fecha: hoy,
  comprador: "",
  notas: "",
});
/** ¿Ya se eligió o escribió algo? (para preguntar antes de salir sin guardar). */
export const borradorConDatos = (b: BorradorVenta | null) =>
  !!b &&
  (b.ids.length > 0 ||
    !!b.general.trim() ||
    !!b.comprador.trim() ||
    !!b.notas.trim() ||
    Object.values(b.lineas).some((l) => l.peso.trim() || l.precio.trim()));
/** Pone o quita un animal del borrador. */
export function elegir(b: BorradorVenta, id: string, si: boolean) {
  if (si && !b.ids.includes(id)) {
    b.ids.push(id);
    b.lineas[id] ??= { peso: "", precio: b.general, tocado: false };
  } else if (!si) b.ids = b.ids.filter((x) => x !== id);
}
/** «Aplicar a todos»: el precio general va a cada animal cuyo precio no se escribió a mano. */
export function aplicarATodos(b: BorradorVenta) {
  for (const id of b.ids) {
    const l = (b.lineas[id] ??= { peso: "", precio: "", tocado: false });
    if (!l.tocado) l.precio = b.general;
  }
}
/** Se escribió el precio de un animal: queda «tocado» salvo que se haya borrado. */
export function escribirPrecio(l: BorradorLinea, valor: string) {
  l.precio = valor;
  l.tocado = valor.trim() !== "";
}

/** Lo leído de una línea del borrador: peso y precio, o el error de cada uno. */
export function leerLinea(l: BorradorLinea | undefined) {
  const p = leerPeso(l?.peso ?? ""),
    m = leerMonto(l?.precio ?? "");
  const monto =
    p.decimas !== undefined && m.monto !== undefined ? montoLinea(p.decimas, m.monto) : null;
  return { peso: p, precio: m, monto };
}

/** Ingreso «Venta de animales» de una venta. El repositorio y el respaldo usan este mismo armado. */
export const ingresoDeVenta = (v: Venta): Movimiento => ({
  id: v.movimientoId,
  creado: v.creado,
  tipo: "ingreso",
  fecha: v.fecha,
  monto: v.total,
  categoriaId: CAT_VENTA,
  detalle: "",
  animalId: "",
  origen: "venta",
  refId: v.id,
});
/** Gasto de compra de un animal. Al editarlo se conserva su `creado`. */
export const gastoDeCompra = (
  animalId: string,
  monto: number,
  fecha: string,
  creado: number,
): Movimiento => ({
  id: idCompra(animalId),
  creado,
  tipo: "gasto",
  fecha,
  monto,
  categoriaId: CAT_COMPRA,
  detalle: "",
  animalId,
  origen: "compra",
  refId: "",
});

/**
 * Arma la venta del borrador, ya revisado (cada línea con peso y precio válidos). Lanza si alguno
 * falta: la pantalla no deja llegar aquí sin revisar.
 */
export function armarVenta(b: BorradorVenta, animals: Animal[], id: string, creado: number): Venta {
  const lineas = b.ids.map((aid) => {
    const a = animals.find((x) => x.id === aid);
    const l = leerLinea(b.lineas[aid]);
    if (!a || l.monto === null) throw new Error("línea sin revisar: " + aid);
    return {
      animalId: aid,
      arete: a.arete,
      nombre: a.nombre,
      pesoDecimas: l.peso.decimas!,
      precioKilo: l.precio.monto!,
      monto: l.monto,
    };
  });
  return {
    id,
    creado,
    fecha: b.fecha,
    comprador: b.comprador.trim(),
    notas: b.notas.trim(),
    total: lineas.reduce((n, l) => n + l.monto, 0),
    movimientoId: idIngresoVenta(id),
    lineas,
  };
}

/** La venta en la que está el animal, o undefined. */
export const ventaDe = (animalId: string, ventas: Venta[]) =>
  ventas.find((v) => v.lineas.some((l) => l.animalId === animalId));
/** El gasto de compra del animal, o undefined. */
export const compraDe = (animalId: string, movimientos: Movimiento[]) =>
  movimientos.find((m) => m.id === idCompra(animalId));
/** El animal de dos ventas distintas (con las dos ventas), o null si cada animal está en una sola. */
export function animalEnDosVentas(ventas: Venta[]) {
  const donde = new Map<string, Venta>();
  for (const v of ventas)
    for (const l of v.lineas) {
      const otra = donde.get(l.animalId);
      if (otra && otra.id !== v.id) return { linea: l, ventas: [otra, v] as const };
      donde.set(l.animalId, v);
    }
  return null;
}
/**
 * Ganancia o pérdida de un animal vendido: lo que se vendió menos lo que costó. Sin precio de compra
 * no se inventa ₡0: `sinCompra`.
 */
export function gananciaDe(montoVenta: number, compra: Movimiento | undefined) {
  if (!compra) return { sinCompra: true as const };
  return { sinCompra: false as const, ...resultado(montoVenta, compra.monto) };
}

/**
 * Animales del respaldo que están en una venta: quedan vendidos con la fecha de la venta (gana la
 * venta). Si ya decían «vendido», conservan su detalle; si no, el detalle es el comprador.
 */
export function conVentas<T extends Pick<Animal, "id" | "estado" | "estadoFecha" | "estadoNota">>(
  animals: T[],
  ventas: Venta[],
): T[] {
  return animals.map((a) => {
    const v = ventaDe(a.id, ventas);
    if (!v || (a.estado === "vendido" && a.estadoFecha === v.fecha)) return a;
    return {
      ...a,
      estado: "vendido",
      estadoFecha: v.fecha,
      estadoNota: a.estado === "vendido" ? a.estadoNota : v.comprador,
    };
  });
}

/** Prefijo de los movimientos que el respaldo tuvo que recuperar (ver cuentasParaRespaldo). */
export const PREFIJO_RECUPERADO = "rec-";
/**
 * Cuentas para el respaldo, siempre restaurables:
 * - el ingreso de cada venta se arma de la venta (si faltaba, se rehace);
 * - un ingreso de venta sin su venta pasa a «Otros ingresos», anotado a mano;
 * - un gasto de compra de un animal que ya no existe pasa a «Compra de animales», anotado a mano;
 * - las categorías perdidas van como «Categoría recuperada» (categoriasParaRespaldo).
 * Sin esto el validador rechazaría el archivo y esa plata se perdería.
 */
export function cuentasParaRespaldo(
  categorias: Categoria[],
  movimientos: Movimiento[],
  ventas: Venta[],
  animalIds: Set<string>,
) {
  const porId = new Map(ventas.map((v) => [v.id, v]));
  const conIngreso = new Set<string>();
  const ms: Movimiento[] = movimientos.map((m) => {
    if (m.origen === "venta") {
      const v = porId.get(m.refId);
      if (v && m.id === v.movimientoId) {
        conIngreso.add(v.id);
        return ingresoDeVenta(v);
      }
      return recuperado(m, "fija-otros-ingresos", "Venta de animales (recuperada)");
    }
    if (m.origen === "compra" && !(animalIds.has(m.animalId) && m.id === idCompra(m.animalId)))
      return recuperado(m, CAT_COMPRA, "Compra de un animal que ya no está (recuperada)");
    return m;
  });
  for (const v of ventas) if (!conIngreso.has(v.id)) ms.push(ingresoDeVenta(v));
  return { categorias: categoriasParaRespaldo(categorias, ms), movimientos: ms, ventas };
}
export const recuperado = (m: Movimiento, categoriaId: string, detalle: string): Movimiento => ({
  ...m,
  id: PREFIJO_RECUPERADO + m.id,
  categoriaId,
  detalle: m.detalle || detalle,
  animalId: "",
  origen: "manual",
  refId: "",
});
