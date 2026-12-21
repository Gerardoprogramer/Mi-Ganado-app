// Alquiler de potreros: fechas de pago, períodos, cuántos días estuvo cada animal y cuánto se paga.
// Todo aquí es puro (no toca la base ni la pantalla): lo usan Pendientes, la hoja de pagar, Cuentas,
// el repositorio, el validador del respaldo y las pruebas.
//
// Reglas (plan de cuentas, sección 2, y decisiones de F4):
// - Estancia de un animal en un potrero: [entrada, salida), como noches de hotel. Cada «Cambio de
//   potrero» abre una el día del cambio (cuenta) y el cambio siguiente la cierra (ese día ya no cuenta
//   para el de antes). Un cambio a «Sin potrero» (potreroId "") también la cierra. La salida final es
//   la fecha de venta o muerte (no cuenta). Dos cambios el mismo día (A→B→C): B suma 0 días.
// - Pago a mes vencido. La fecha de pago del mes es min(diaPago, días del mes): con día 31, 31 ene,
//   28 o 29 feb, 31 mar (no se corre). El período [pago anterior, pago) vence en el pago.
// - El primer período empieza en «desde». «Hasta» es el último día que cuenta: el último período
//   termina ahí y vence en la fecha de pago normal siguiente.
// - Los días ya pagados nunca se cobran dos veces (si se cambió el día de pago, el primer período sin
//   pagar empieza donde terminó el último pagado).
// - Modo presentes: cabezas presentes el día del pago (entrada ≤ día < salida) × tarifa. En el último
//   período, el día «hasta». Antes de ese día, se cuentan las de hoy: «estimado».
// - Modo prorrateo: cada animal paga round(tarifa × días / días del período) (como mucho una tarifa);
//   el total es la suma de esos montos ya redondeados.
import { addDays, daysDiff, pad, ymd } from "../lib/dates";
import type {
  Alquiler,
  Animal,
  DetallePago,
  Evento,
  Movimiento,
  PagoAlquiler,
  Potrero,
  PotreroAlquilado,
} from "./types";
import { idCompra } from "./ventas";

/** Categoría fija del gasto de alquiler. */
export const CAT_ALQUILER = "fija-alquiler";
/** Tope de la tarifa por cabeza y mes. */
export const TARIFA_MAX = 100_000_000;
/** Fechas del alquiler: desde el año 2000 (un «desde» más viejo daría cientos de períodos). */
export const ALQUILER_MIN = "2000-01-01";
/** Los pagos de los próximos 7 días ya se pueden pagar. */
export const DIAS_ANTES = 7;
/** Vencidos que se ven de cada potrero antes de «y N más». */
export const VENCIDOS_A_LA_VISTA = 3;
const CAMBIO_POTRERO = "Cambio de potrero";

export const esAlquilado = (p: Potrero | undefined): p is PotreroAlquilado =>
  p?.tipo === "alquilado";

// Fechas de pago.

/** Días del mes (`m` de 1 a 12). */
export const diasDelMes = (y: number, m: number) => new Date(y, m, 0).getDate();
/** Fecha de pago de ese mes: el día de pago o, si el mes es más corto, su último día. */
export const fechaDePago = (y: number, m: number, dia: number) =>
  y + "-" + pad(m) + "-" + pad(Math.min(dia, diasDelMes(y, m)));
const partes = (f: string) => f.split("-").map(Number) as [number, number, number];
/** ¿`f` es una fecha de pago para ese día de pago? (31 → 28 feb sí; 30 ene no). */
export function esFechaDePago(f: string, dia: number) {
  const [y, m, d] = partes(f);
  return d === Math.min(dia, diasDelMes(y, m));
}
/** La primera fecha de pago después de `f` (sin contar `f`). */
export function siguienteFechaDePago(f: string, dia: number) {
  let [y, m] = partes(f);
  for (;;) {
    const g = fechaDePago(y, m, dia);
    if (g > f) return g;
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
}
/** La última fecha de pago antes de `f` (sin contar `f`). */
export function anteriorFechaDePago(f: string, dia: number) {
  let [y, m] = partes(f);
  for (;;) {
    const g = fechaDePago(y, m, dia);
    if (g < f) return g;
    if (--m < 1) {
      m = 12;
      y--;
    }
  }
}
/** Id del pago de un período: `alq_<potreroId>_<AAAAMMDD>`. `uid()` nunca da "_". */
export const PREFIJO_ALQUILER = "alq_";
export const idPago = (potreroId: string, vence: string) =>
  PREFIJO_ALQUILER + potreroId + "_" + vence.replaceAll("-", "");

// Intervalos [desde, hasta) de fechas "YYYY-MM-DD". hasta null = sin fin.

export type Tramo = [string, string | null];
const dias = (a: string, b: string) => daysDiff(b, a);
/** Días en común entre dos tramos. */
function enComun(a: Tramo, b: [string, string]) {
  const ini = a[0] > b[0] ? a[0] : b[0];
  const fin = a[1] === null || a[1] > b[1] ? b[1] : a[1];
  return ini < fin ? dias(ini, fin) : 0;
}
/** `base` sin los tramos `quitar` (todos cerrados). Devuelve los pedazos que quedan, en orden. */
export function restar(base: [string, string], quitar: [string, string][]): [string, string][] {
  let quedan: [string, string][] = [base];
  for (const [qa, qb] of quitar)
    quedan = quedan.flatMap(([a, b]): [string, string][] => {
      if (qb <= a || qa >= b) return [[a, b]];
      const r: [string, string][] = [];
      if (qa > a) r.push([a, qa]);
      if (qb < b) r.push([qb, b]);
      return r;
    });
  return quedan;
}

// Estancias.

/** Lo que el cálculo necesita del resto de la base, armado una vez. */
export interface Contexto {
  animals: Animal[];
  /** Cambios de potrero de cada animal, por fecha y hora de creación. */
  cambios: Map<string, Evento[]>;
  /** Fecha del último registro de cada animal (cualquier tipo). */
  ultimoRegistro: Map<string, string>;
  /** Fecha de compra (del gasto `compra_<id>`) de cada animal comprado. */
  compras: Map<string, string>;
}
export function contexto(animals: Animal[], events: Evento[], movimientos: Movimiento[]): Contexto {
  const cambios = new Map<string, Evento[]>(),
    ultimoRegistro = new Map<string, string>(),
    compras = new Map<string, string>();
  for (const e of events) {
    if ((ultimoRegistro.get(e.animalId) ?? "") < e.fecha) ultimoRegistro.set(e.animalId, e.fecha);
    if (e.tipo !== CAMBIO_POTRERO) continue;
    const l = cambios.get(e.animalId);
    if (l) l.push(e);
    else cambios.set(e.animalId, [e]);
  }
  for (const l of cambios.values())
    l.sort((x, y) => x.fecha.localeCompare(y.fecha) || x.creado - y.creado);
  const ids = new Set(animals.map((a) => a.id));
  for (const m of movimientos)
    if (m.origen === "compra" && ids.has(m.animalId) && m.id === idCompra(m.animalId))
      compras.set(m.animalId, m.fecha);
  return { animals, cambios, ultimoRegistro, compras };
}

export interface Estancias {
  tramos: Tramo[];
  /** No tiene ningún «Cambio de potrero» a este potrero: se contó desde esta fecha. */
  sinEntrada: string | null;
  /** Vendido o muerto sin fecha de salida: se tomó el día de su último registro. */
  sinSalida: boolean;
}
/**
 * Estancias del animal en el potrero. `desde`: el primer día del alquiler (para el animal sin fecha
 * de entrada, que se cuenta desde el día más tardío entre `desde`, su nacimiento si nació en finca,
 * su fecha de compra y el día en que se anotó en la app).
 */
export function estancias(a: Animal, potreroId: string, desde: string, c: Contexto): Estancias {
  const evs = c.cambios.get(a.id) ?? [];
  const sinSalida = a.estado !== "finca" && !a.estadoFecha;
  const salida =
    a.estado === "finca"
      ? null
      : a.estadoFecha || c.ultimoRegistro.get(a.id) || ymd(new Date(a.creado));
  const tramos: Tramo[] = [];
  const cerrar = (ini: string, fin: string | null) => {
    const f = salida !== null && (fin === null || salida < fin) ? salida : fin;
    if (f === null || ini < f) tramos.push([ini, f]);
  };
  evs.forEach((e, i) => {
    if (e.potreroId === potreroId) cerrar(e.fecha, evs[i + 1]?.fecha ?? null);
  });
  let sinEntrada: string | null = null;
  if (a.potreroId === potreroId && !evs.some((e) => e.potreroId === potreroId)) {
    const desdeCuando = [desde, ymd(new Date(a.creado))];
    if (a.origen === "nacido" && a.nacimiento) desdeCuando.push(a.nacimiento);
    const compra = c.compras.get(a.id);
    if (compra) desdeCuando.push(compra);
    if (evs.length) desdeCuando.push(evs[evs.length - 1].fecha);
    sinEntrada = desdeCuando.reduce((x, y) => (x > y ? x : y));
    cerrar(sinEntrada, null);
  }
  return { tramos, sinEntrada, sinSalida: sinSalida && tramos.length > 0 };
}

/** Detalle del «Cambio de potrero» de entrada que la app anota cuando un animal sin fecha de entrada sale. */
export const DETALLE_ENTRADA = "Entrada anotada al salir (no tenía fecha)";
/** La entrada que hay que anotar al salir: a qué potrero y desde cuándo. */
export interface EntradaAlSalir {
  potrero: PotreroAlquilado;
  fecha: string;
}
/**
 * El animal sale el día `fecha` hacia `destinoId` ("" es «Sin potrero»). Si sale de un potrero
 * alquilado (archivado también) al que nunca tuvo un «Cambio de potrero» de entrada, se cobraba
 * «sin fecha de entrada» desde un día; al salir, sin una entrada anotada, esos días se perderían
 * (el cálculo ya no lo ve en ese potrero). Devuelve esa entrada, con el mismo día desde el que se
 * cobraba, o null si no hace falta: no sale de un alquilado, ya tiene entrada, o ese día no es
 * anterior a la salida (no estuvo ningún día).
 */
export function entradaAlSalir(
  a: Animal,
  destinoId: string,
  fecha: string,
  potreros: Potrero[],
  c: Contexto,
): EntradaAlSalir | null {
  const origen = a.potreroId;
  if (!origen || origen === destinoId) return null;
  const p = potreros.find((x) => x.id === origen);
  if (!esAlquilado(p)) return null;
  const e = estancias(a, origen, p.desde, c);
  return e.sinEntrada !== null && e.sinEntrada < fecha ? { potrero: p, fecha: e.sinEntrada } : null;
}
/** El «Cambio de potrero» normal que anota esa entrada (editable en el historial como cualquier otro). */
export const eventoEntrada = (
  animalId: string,
  x: { potreroId: string; fecha: string },
  id: string,
  creado: number,
): Evento => ({
  id,
  animalId,
  tipo: CAMBIO_POTRERO,
  fecha: x.fecha,
  detalle: DETALLE_ENTRADA,
  peso: "",
  potreroId: x.potreroId,
  creado,
});

// Períodos.

/** Un período del alquiler y en qué está. */
export interface PeriodoAlquiler {
  id: string;
  potreroId: string;
  vence: string;
  /** Días del período: [desde, hasta). En el primero y el último pueden ser menos que el período completo. */
  desde: string;
  hasta: string;
  /** Días del período completo, de la fecha de pago anterior a `vence`. */
  diasPeriodo: number;
  /** Día en que se cuentan las cabezas (modo presentes): `vence`, o «hasta» en el último. */
  conteo: string;
  /** Lo que falta pagar del período (sin los días ya pagados en otros pagos). */
  tramos: [string, string][];
  estado: "pagado" | "al-dia" | "pendiente";
  pago?: PagoAlquiler;
}
/**
 * Los períodos del alquiler, del primero en adelante, mientras `seguir` diga que sí (lo llama con
 * cada período). Termina solo en el último si hay «hasta».
 */
export function* periodos(
  p: Alquiler & { id: string },
  pagos: PagoAlquiler[],
): Generator<PeriodoAlquiler> {
  const fin = p.hasta ? addDays(p.hasta, 1) : null;
  const delPotrero = pagos.filter((x) => x.potreroId === p.id);
  const porId = new Map(delPotrero.map((x) => [x.id, x]));
  const pagado: [string, string][] = delPotrero.map((x) => [x.periodoDesde, x.periodoHasta]);
  let vence = siguienteFechaDePago(p.desde, p.diaPago);
  for (;;) {
    const inicio = anteriorFechaDePago(vence, p.diaPago);
    const desde = inicio > p.desde ? inicio : p.desde;
    const ultimo = fin !== null && fin <= vence;
    const hasta = ultimo ? fin : vence;
    if (desde >= hasta) return;
    const id = idPago(p.id, vence);
    const pago = porId.get(id);
    const base = {
      id,
      potreroId: p.id,
      vence,
      desde,
      hasta,
      diasPeriodo: dias(inicio, vence),
      conteo: ultimo ? addDays(fin, -1) : vence,
    };
    if (pago) yield { ...base, tramos: [], estado: "pagado", pago };
    else if (p.alDiaHasta && vence <= p.alDiaHasta) yield { ...base, tramos: [], estado: "al-dia" };
    else {
      const tramos = restar([desde, hasta], pagado);
      if (tramos.length) yield { ...base, tramos, estado: "pendiente" };
    }
    if (ultimo) return;
    vence = siguienteFechaDePago(vence, p.diaPago);
  }
}

/** Lo que da el cálculo de un período. */
export interface Cobro {
  cabezas: number;
  animalDias: number;
  estimado: boolean;
  monto: number;
  detalle: DetallePago[];
  /** Animales sin fecha de entrada que se contaron (con desde cuándo). */
  sinEntrada: { animalId: string; desde: string }[];
  /** Animales vendidos o muertos sin fecha de salida que se contaron. */
  sinSalida: string[];
}
/** Lo mínimo para calcular: tarifa y modo, el período (o lo pagado) y el «desde» del alquiler. */
export interface DatosCobro {
  potreroId: string;
  tarifa: number;
  modo: PotreroAlquilado["modo"];
  /** «desde» del alquiler, para los animales sin fecha de entrada. */
  desdeAlquiler: string;
  tramos: [string, string][];
  diasPeriodo: number;
  conteo: string;
}
/** Calcula un período con el historial de hoy. */
export function calcular(d: DatosCobro, c: Contexto, hoy: string): Cobro {
  const presentes = d.modo === "presentes";
  const estimado = presentes && d.conteo > hoy;
  const dia = estimado ? hoy : d.conteo;
  const detalle: DetallePago[] = [],
    sinEntrada: Cobro["sinEntrada"] = [],
    sinSalida: string[] = [];
  for (const a of c.animals) {
    const e = estancias(a, d.potreroId, d.desdeAlquiler, c);
    if (!e.tramos.length) continue;
    const n = Math.min(
      d.diasPeriodo,
      d.tramos.reduce((s, t) => s + e.tramos.reduce((x, tr) => x + enComun(tr, t), 0), 0),
    );
    let monto: number;
    if (presentes) {
      if (!e.tramos.some(([ini, fin]) => ini <= dia && (fin === null || dia < fin))) continue;
      monto = d.tarifa;
    } else {
      if (!n) continue;
      monto = Math.round((d.tarifa * n) / d.diasPeriodo);
    }
    detalle.push({ animalId: a.id, dias: n, monto });
    if (e.sinEntrada) sinEntrada.push({ animalId: a.id, desde: e.sinEntrada });
    if (e.sinSalida) sinSalida.push(a.id);
  }
  return {
    cabezas: detalle.length,
    animalDias: detalle.reduce((s, x) => s + x.dias, 0),
    estimado,
    monto: detalle.reduce((s, x) => s + x.monto, 0),
    detalle,
    sinEntrada,
    sinSalida,
  };
}
/** Datos para calcular un período pendiente del potrero. */
export const datosDe = (p: PotreroAlquilado, per: PeriodoAlquiler): DatosCobro => ({
  potreroId: p.id,
  tarifa: p.tarifa,
  modo: p.modo,
  desdeAlquiler: p.desde,
  tramos: per.tramos,
  diasPeriodo: per.diasPeriodo,
  conteo: per.conteo,
});

/** Un período por pagar, ya calculado. */
export interface PorPagar {
  potrero: PotreroAlquilado;
  periodo: PeriodoAlquiler;
  cobro: Cobro;
}
/** Vencidos (vence hoy o antes, del más viejo al más nuevo) y el próximo por pagar de un potrero. */
export function porPagar(
  p: PotreroAlquilado,
  pagos: PagoAlquiler[],
  c: Contexto,
  hoy: string,
): { vencidos: PorPagar[]; proximo: PorPagar | null } {
  const vencidos: PorPagar[] = [];
  let proximo: PorPagar | null = null;
  // Tope por si acaso: dos años adelante (solo se puede pagar por adelantado el próximo).
  const tope = addDays(hoy, 800);
  for (const per of periodos(p, pagos)) {
    if (per.vence > tope) break;
    if (per.estado !== "pendiente") continue;
    const x = { potrero: p, periodo: per, cobro: calcular(datosDe(p, per), c, hoy) };
    if (per.vence <= hoy) vencidos.push(x);
    else {
      proximo = x;
      break;
    }
  }
  return { vencidos, proximo };
}
/** Lo que falta pagar de todos los potreros alquilados que no están archivados. */
export function alquileresPorPagar(
  potreros: Potrero[],
  pagos: PagoAlquiler[],
  c: Contexto,
  hoy: string,
) {
  return potreros
    .filter((p): p is PotreroAlquilado => esAlquilado(p) && !p.archivado)
    .map((p) => porPagar(p, pagos, c, hoy));
}
/** Cuántos pagos de alquiler vencidos (vencen hoy o antes) hay. */
export const vencidosAlquiler = (l: ReturnType<typeof alquileresPorPagar>) =>
  l.reduce((n, x) => n + x.vencidos.length, 0);
/** ¿Ya se puede pagar? Los vencidos y los que vencen en los próximos 7 días. */
export const sePuedePagar = (per: PeriodoAlquiler, hoy: string) =>
  per.vence <= addDays(hoy, DIAS_ANTES);

/** Períodos que vencen hasta hoy y todavía no se pagaron (para ofrecer «Pagos al día hasta»). */
export function vencidosSinPagar(p: Alquiler & { id: string }, pagos: PagoAlquiler[], hoy: string) {
  const l: string[] = [];
  for (const per of periodos(p, pagos)) {
    if (per.vence > hoy) break;
    if (per.estado === "pendiente") l.push(per.vence);
  }
  return l;
}

// Pagar.

/** El pago de un período, con la foto del cálculo. `monto`: lo que se pagó (puede no ser lo calculado). */
export function armarPago(
  x: PorPagar,
  monto: number,
  fechaPago: string,
  creado: number,
): PagoAlquiler {
  const { potrero: p, periodo: per, cobro } = x;
  return {
    id: per.id,
    creado,
    potreroId: p.id,
    vence: per.vence,
    periodoDesde: per.tramos[0][0],
    periodoHasta: per.tramos[per.tramos.length - 1][1],
    diasPeriodo: per.diasPeriodo,
    conteo: p.modo === "presentes" ? per.conteo : "",
    tarifa: p.tarifa,
    modo: p.modo,
    diaPago: p.diaPago,
    cabezas: cobro.cabezas,
    animalDias: cobro.animalDias,
    estimado: cobro.estimado,
    calculado: cobro.monto,
    monto,
    fechaPago,
    movimientoId: per.id,
    detalle: cobro.detalle,
  };
}
/** El gasto «Alquiler de potrero» de un pago. El repositorio y el respaldo usan este mismo armado. */
export const gastoDeAlquiler = (pg: PagoAlquiler, detalle = ""): Movimiento => ({
  id: pg.movimientoId,
  creado: pg.creado,
  tipo: "gasto",
  fecha: pg.fechaPago,
  monto: pg.monto,
  categoriaId: CAT_ALQUILER,
  detalle,
  animalId: "",
  origen: "alquiler",
  refId: pg.id,
});
/**
 * Con el historial de hoy, ¿cuánto daría un período ya pagado? null si da lo mismo que al pagar
 * (`calculado`). Nunca cambia el pago: solo se avisa.
 */
export function dariaHoy(pg: PagoAlquiler, desdeAlquiler: string, c: Contexto, hoy: string) {
  const x = calcular(
    {
      potreroId: pg.potreroId,
      tarifa: pg.tarifa,
      modo: pg.modo,
      desdeAlquiler,
      tramos: [[pg.periodoDesde, pg.periodoHasta]],
      diasPeriodo: pg.diasPeriodo,
      conteo: pg.conteo || pg.vence,
    },
    c,
    hoy,
  ).monto;
  return x === pg.calculado ? null : x;
}

/**
 * Revisa que un pago cuadre como lo exige el respaldo (id, fechas, montos y detalle). Devuelve el
 * primer problema, o null. Lo usan el repositorio (nada que no se pueda restaurar llega a la base) y
 * el validador del respaldo.
 */
export function problemaDePago(pg: PagoAlquiler): string | null {
  if (pg.id !== idPago(pg.potreroId, pg.vence)) return "id";
  if (pg.movimientoId !== pg.id) return "movimientoId";
  if (!esFechaDePago(pg.vence, pg.diaPago)) return "vence";
  const inicio = anteriorFechaDePago(pg.vence, pg.diaPago);
  if (pg.diasPeriodo !== dias(inicio, pg.vence)) return "diasPeriodo";
  if (!(
    inicio <= pg.periodoDesde &&
    pg.periodoDesde < pg.periodoHasta &&
    pg.periodoHasta <= pg.vence
  ))
    return "periodo";
  if (
    pg.modo === "presentes" ? pg.conteo < pg.periodoDesde || pg.conteo > pg.vence : pg.conteo !== ""
  )
    return "conteo";
  const vistos = new Set<string>();
  for (const x of pg.detalle) {
    if (vistos.has(x.animalId)) return "detalle repetido";
    vistos.add(x.animalId);
    if (x.dias > pg.diasPeriodo) return "detalle.dias";
    const debe =
      pg.modo === "presentes" ? pg.tarifa : Math.round((pg.tarifa * x.dias) / pg.diasPeriodo);
    if (x.monto !== debe || (pg.modo === "prorrateo" && x.dias < 1)) return "detalle.monto";
  }
  if (pg.cabezas !== pg.detalle.length) return "cabezas";
  if (pg.animalDias !== pg.detalle.reduce((s, x) => s + x.dias, 0)) return "animalDias";
  if (pg.calculado !== pg.detalle.reduce((s, x) => s + x.monto, 0)) return "calculado";
  return null;
}

/**
 * Combinar al restaurar, después de combinarPotreros: los pagos de alquiler del archivo.
 * - Un pago de un potrero que se juntó por nombre con uno del celular pasa a ese potrero (id nuevo).
 *   Si ese período ya está pagado en el celular, se queda el del celular y el del archivo se salta
 *   con su gasto (`saltados`): nunca dos pagos del mismo período.
 * - Mismo id: el del archivo reemplaza al del celular, con su gasto (como el resto de las tablas).
 * - Un potrero con pagos que quedaría «propio» queda alquilado, con los datos de alquiler de la otra
 *   versión (si no, sus pagos no se podrían respaldar).
 */
export function combinarPagos(
  celular: { potreros: Potrero[]; pagos: PagoAlquiler[] },
  r: { potreros: Potrero[]; pagosAlquiler: PagoAlquiler[]; movimientos: Movimiento[] },
  c: { potreros: Potrero[]; cambio: Map<string, string> },
) {
  const ids = new Set(celular.pagos.map((x) => x.id));
  const pagos: PagoAlquiler[] = [],
    nuevoId = new Map<string, string | null>();
  let saltados = 0;
  for (const pg of r.pagosAlquiler) {
    const pid = c.cambio.get(pg.potreroId);
    if (pid === undefined) {
      pagos.push(pg);
      continue;
    }
    const id = idPago(pid, pg.vence);
    if (ids.has(id) || pagos.some((x) => x.id === id)) {
      nuevoId.set(pg.id, null);
      saltados++;
      continue;
    }
    nuevoId.set(pg.id, id);
    pagos.push({ ...pg, id, potreroId: pid, movimientoId: id });
  }
  const movimientos = r.movimientos.flatMap((m) => {
    if (m.origen !== "alquiler" || !nuevoId.has(m.refId)) return [m];
    const id = nuevoId.get(m.refId);
    return id ? [{ ...m, id, refId: id }] : [];
  });
  // Potreros que quedan: los del celular, con los del archivo encima.
  const final = new Map(celular.potreros.map((p) => [p.id, p]));
  const guardar = new Map(c.potreros.map((p) => [p.id, p]));
  for (const p of c.potreros) final.set(p.id, p);
  const conPagos = new Set(
    [...celular.pagos.filter((x) => !pagos.some((y) => y.id === x.id)), ...pagos].map(
      (x) => x.potreroId,
    ),
  );
  for (const id of conPagos) {
    const p = final.get(id);
    if (!p || esAlquilado(p)) continue;
    const otra = [
      celular.potreros.find((x) => x.id === id),
      ...r.potreros.filter((x) => (c.cambio.get(x.id) ?? x.id) === id),
    ].find(esAlquilado);
    if (!otra) continue;
    const { tarifa, diaPago, modo, desde, hasta, alDiaHasta } = otra;
    const q: PotreroAlquilado = {
      ...p,
      tipo: "alquilado",
      tarifa,
      diaPago,
      modo,
      desde,
      hasta,
      alDiaHasta,
    };
    final.set(id, q);
    guardar.set(id, q);
  }
  return { potreros: [...guardar.values()], pagos, movimientos, saltados };
}

/**
 * Alquileres para el respaldo, siempre restaurables (antes de cuentasParaRespaldo):
 * - el gasto de cada pago se arma del pago (si faltaba, se rehace), con el detalle que se le escribió;
 * - un gasto de alquiler sin su pago (o de un pago que no cuadra) pasa a «Alquiler de potrero»
 *   anotado a mano, con id `rec-…`, y ese pago no va;
 * - un pago de un potrero que ya no existe va con un «Potrero recuperado» archivado, alquilado con los
 *   datos congelados del pago; uno de un potrero propio deja ese potrero alquilado así.
 * Sin esto el validador rechazaría el archivo y esa plata se perdería.
 */
export function alquilerParaRespaldo(
  potreros: Potrero[],
  pagos: PagoAlquiler[],
  movimientos: Movimiento[],
  recuperar: (m: Movimiento, categoriaId: string, detalle: string) => Movimiento,
) {
  const buenos = new Map(pagos.filter((x) => !problemaDePago(x)).map((x) => [x.id, x]));
  const ps = new Map(potreros.map((p) => [p.id, p]));
  for (const pg of buenos.values()) {
    const p = ps.get(pg.potreroId);
    if (esAlquilado(p)) continue;
    const alquiler = {
      tipo: "alquilado" as const,
      tarifa: pg.tarifa,
      diaPago: pg.diaPago,
      modo: pg.modo,
      desde: pg.periodoDesde < ALQUILER_MIN ? ALQUILER_MIN : pg.periodoDesde,
      hasta: "",
      alDiaHasta: "",
    };
    ps.set(
      pg.potreroId,
      p
        ? { ...p, ...alquiler }
        : {
            id: pg.potreroId,
            creado: pg.creado,
            nombre: "Potrero recuperado",
            archivado: true,
            ...alquiler,
          },
    );
  }
  const conGasto = new Set<string>();
  const ms = movimientos.map((m) => {
    if (m.origen !== "alquiler") return m;
    const pg = buenos.get(m.refId);
    if (pg && m.id === pg.movimientoId) {
      conGasto.add(pg.id);
      return gastoDeAlquiler(pg, m.detalle);
    }
    return recuperar(m, CAT_ALQUILER, "Alquiler de potrero (recuperado)");
  });
  for (const pg of buenos.values()) if (!conGasto.has(pg.id)) ms.push(gastoDeAlquiler(pg));
  return { potreros: [...ps.values()], pagos: [...buenos.values()], movimientos: ms };
}
