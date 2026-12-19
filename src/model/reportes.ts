// Reportes del período (pantalla #reportes): resultado por mes, ventas por lote, alquileres por
// potrero y ganancia por animal vendido. Todo puro: consultas sobre lo que ya está en memoria, sin
// tocar la base. Los bordes del período siempre cuentan (como en Cuentas).
import { addDays } from "../lib/dates";
import { esAlquilado, porPagar, type Contexto } from "./alquiler";
import type { Periodo } from "./cuentas";
import { compraDe, gananciaDe } from "./ventas";
import type { Movimiento, PagoAlquiler, Potrero, PotreroAlquilado, Venta } from "./types";

type Limites = { desde: string; hasta: string };
/** Como mucho tantos meses en «Resultado por mes»: con más, se muestran los últimos. */
export const MESES_MAX = 24;

// Resultado por mes.

export interface Mes {
  /** "YYYY-MM" */
  mes: string;
  /** Días del mes dentro del período (el primero y el último pueden quedar recortados). */
  desde: string;
  hasta: string;
  ingresos: number;
  gastos: number;
  /** Cuántos movimientos tiene: 0 es «Sin movimientos» (no ₡0). */
  movimientos: number;
}
const ultimoDia = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return ym + "-" + String(new Date(y, m, 0).getDate()).padStart(2, "0");
};
const mesSiguiente = (ym: string) => addDays(ultimoDia(ym), 1).slice(0, 7);

/**
 * Meses del período, del más viejo al más nuevo. «Este mes» no tiene (sería lo mismo que el resumen).
 * «Este año» llega hasta el mes de hoy (los que no han empezado no salen). Un rango, todos los meses
 * que toca, con el primero y el último recortados al rango. Con más de MESES_MAX, los últimos
 * (`recortado`).
 */
export function mesesDelPeriodo(p: Periodo, l: Limites, hoy: string) {
  if (p.tipo === "mes") return { meses: [] as Limites[], recortado: false };
  const hasta = p.tipo === "anio" && hoy < l.hasta ? hoy : l.hasta;
  const meses: Limites[] = [];
  for (let ym = l.desde.slice(0, 7); ym <= hasta.slice(0, 7); ym = mesSiguiente(ym)) {
    const fin = ultimoDia(ym);
    meses.push({
      desde: ym === l.desde.slice(0, 7) ? l.desde : ym + "-01",
      hasta: fin < hasta ? fin : hasta,
    });
  }
  const recortado = meses.length > MESES_MAX;
  return { meses: recortado ? meses.slice(-MESES_MAX) : meses, recortado };
}

/** Ingresos, gastos y cuántos movimientos de cada mes. */
export function resultadoPorMes(ms: Movimiento[], meses: Limites[]): Mes[] {
  return meses.map((m) => {
    let ingresos = 0,
      gastos = 0,
      movimientos = 0;
    for (const x of ms) {
      if (x.fecha < m.desde || x.fecha > m.hasta) continue;
      movimientos++;
      if (x.tipo === "ingreso") ingresos += x.monto;
      else gastos += x.monto;
    }
    return { mes: m.desde.slice(0, 7), ...m, ingresos, gastos, movimientos };
  });
}

// Ventas por lote.

export interface VentaResumen {
  venta: Venta;
  animales: number;
  pesoDecimas: number;
  /** Precio promedio por kilo, al colón: round(total × 10 / peso en décimas). */
  precioKilo: number;
}
/** Ventas con fecha dentro del período, de la más nueva a la más vieja. */
export function ventasDelPeriodo(ventas: Venta[], l: Limites): VentaResumen[] {
  return ventas
    .filter((v) => v.fecha >= l.desde && v.fecha <= l.hasta)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado - a.creado)
    .map((venta) => {
      const pesoDecimas = venta.lineas.reduce((n, x) => n + x.pesoDecimas, 0);
      return {
        venta,
        animales: venta.lineas.length,
        pesoDecimas,
        precioKilo: pesoDecimas ? Math.round((venta.total * 10) / pesoDecimas) : 0,
      };
    });
}

// Alquileres por potrero.

export interface AlquilerResumen {
  potrero: PotreroAlquilado;
  /** Lo pagado con fecha de pago dentro del período, y cuántos pagos. */
  pagado: number;
  pagos: number;
  /** El pago pendiente más viejo (vencido o no), o null (al día, o archivado: no se cobra). */
  proximo: { vence: string; monto: number; cabezas: number; estimado: boolean } | null;
  /** Animales en finca que hoy están en el potrero. */
  cabezas: number;
}
/**
 * Un resumen por potrero alquilado, por nombre. Los archivados salen solo si tienen pagos dentro del
 * período (y sin próximo pago).
 */
export function alquileresDelPeriodo(
  potreros: Potrero[],
  pagos: PagoAlquiler[],
  c: Contexto,
  l: Limites,
  hoy: string,
): AlquilerResumen[] {
  const r: AlquilerResumen[] = [];
  for (const p of potreros) {
    if (!esAlquilado(p)) continue;
    const del = pagos.filter(
      (x) => x.potreroId === p.id && x.fechaPago >= l.desde && x.fechaPago <= l.hasta,
    );
    if (p.archivado && !del.length) continue;
    let proximo: AlquilerResumen["proximo"] = null;
    if (!p.archivado) {
      const x = porPagar(p, pagos, c, hoy);
      const y = x.vencidos[0] ?? x.proximo;
      if (y)
        proximo = {
          vence: y.periodo.vence,
          monto: y.cobro.monto,
          cabezas: y.cobro.cabezas,
          estimado: y.cobro.estimado,
        };
    }
    r.push({
      potrero: p,
      pagado: del.reduce((n, x) => n + x.monto, 0),
      pagos: del.length,
      proximo,
      cabezas: c.animals.filter((a) => a.potreroId === p.id && a.estado === "finca").length,
    });
  }
  return r.sort((a, b) =>
    a.potrero.nombre.localeCompare(b.potrero.nombre, "es", { numeric: true }),
  );
}

// Ganancia por animal vendido.

export interface GananciaAnimal {
  venta: Venta;
  animalId: string;
  arete: string;
  nombre: string;
  /** Lo que se vendió (la línea de la venta). */
  montoVenta: number;
  /** Precio de compra, o null: «Sin precio de compra» (nunca ₡0). */
  compra: number | null;
  /** Venta menos compra, o null sin precio de compra. */
  ganancia: number | null;
}
/**
 * Cada animal de las ventas del período (los vendidos a mano no tienen monto: no entran), y el total
 * de los que tienen precio de compra. No incluye gastos generales.
 */
export function gananciaPorAnimal(ventas: Venta[], movimientos: Movimiento[], l: Limites) {
  const animales: GananciaAnimal[] = [];
  for (const { venta } of ventasDelPeriodo(ventas, l))
    for (const x of venta.lineas) {
      const g = gananciaDe(x.monto, compraDe(x.animalId, movimientos));
      animales.push({
        venta,
        animalId: x.animalId,
        arete: x.arete,
        nombre: x.nombre,
        montoVenta: x.monto,
        compra: g.sinCompra ? null : x.monto - g.valor,
        ganancia: g.sinCompra ? null : g.valor,
      });
    }
  const con = animales.filter((a) => a.ganancia !== null);
  return {
    animales,
    total: con.reduce((n, a) => n + (a.ganancia ?? 0), 0),
    conCompra: con.length,
    sinCompra: animales.length - con.length,
  };
}
