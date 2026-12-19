// Alquileres de ejemplo para el respaldo de prueba (fixture respaldo-v6.zip) y las pantallas, sobre el
// contenido del respaldo v1, las cuentas de cuentas-ejemplo.ts y las ventas de ventas-ejemplo.ts:
// - «Potrero norte» pasa a alquilado por prorrateo (₡15 000 por cabeza y mes, día de pago 31, desde el
//   15 oct 2026). Lucera (a1) entró el 1 nov 2026 (e3) y se vendió el 10 dic. El período que vence el
//   30 nov va del 31 oct al 30 nov (30 días): Lucera estuvo 29 → 15 000 × 29 / 30 = ₡14 500. Se pagó
//   ₡14 000 (el monto se puede cambiar al pagar), con un detalle con HTML.
// - «Finca <i>La Loma</i>» (nuevo, archivado) alquilado por presentes (₡12 000, día 29, del 10 ene al
//   5 mar 2026, al día hasta el 29 ene). Pinta (a3) entró el 10 ene y salió a «Sin potrero» el 6 mar.
//   En 2026 febrero tiene 28 días: el pago del día 29 vence el 28 feb. Período del 29 ene al 28 feb
//   (30 días), Pinta presente el 28 feb → 1 cabeza → ₡12 000.
import type { Evento, Movimiento, PagoAlquiler, Potrero } from "../src/model/types";
import { gastoDeAlquiler } from "../src/model/alquiler";
import { idDeNombre } from "../src/model/potreros";

export const NORTE = idDeNombre("Potrero norte");
export const LOMA = "loma1";
export const DETALLE_PAGO = 'Pagado a don <b>Juan</b> & "hijos"';

export const POTRERO_LOMA: Potrero = {
  id: LOMA,
  creado: 1765800000450,
  nombre: "Finca <i>La Loma</i>",
  tipo: "alquilado",
  archivado: true,
  tarifa: 12000,
  diaPago: 29,
  modo: "presentes",
  desde: "2026-01-10",
  hasta: "2026-03-05",
  alDiaHasta: "2026-01-29",
};

/** «La Loma» y los potreros del v1 (con «Potrero norte» alquilado), en el orden de sus claves. */
export function potrerosConAlquiler(potreros: Potrero[]): Potrero[] {
  return [
    POTRERO_LOMA,
    ...potreros.map((p): Potrero =>
      p.id === NORTE
        ? {
            id: p.id,
            creado: p.creado,
            nombre: p.nombre,
            tipo: "alquilado",
            archivado: p.archivado,
            tarifa: 15000,
            diaPago: 31,
            modo: "prorrateo",
            desde: "2026-10-15",
            hasta: "",
            alDiaHasta: "",
          }
        : p,
    ),
  ];
}

const cambio = (id: string, fecha: string, potreroId: string, creado: number): Evento => ({
  id,
  animalId: "a3",
  tipo: "Cambio de potrero",
  fecha,
  detalle: "",
  peso: "",
  potreroId,
  creado,
});
/** Pinta entra a La Loma y después sale a «Sin potrero» (potreroId ""). */
export const EVENTOS_ALQUILER: Evento[] = [
  cambio("e6", "2026-01-10", LOMA, 1765000025000),
  cambio("e7", "2026-03-06", "", 1765000026000),
];

export const PAGOS_EJEMPLO: PagoAlquiler[] = [
  {
    id: "alq_" + LOMA + "_20260228",
    creado: 1765800000600,
    potreroId: LOMA,
    vence: "2026-02-28",
    periodoDesde: "2026-01-29",
    periodoHasta: "2026-02-28",
    diasPeriodo: 30,
    conteo: "2026-02-28",
    tarifa: 12000,
    modo: "presentes",
    diaPago: 29,
    cabezas: 1,
    animalDias: 30,
    estimado: false,
    calculado: 12000,
    monto: 12000,
    fechaPago: "2026-03-01",
    movimientoId: "alq_" + LOMA + "_20260228",
    detalle: [{ animalId: "a3", dias: 30, monto: 12000 }],
  },
  {
    id: "alq_" + NORTE + "_20261130",
    creado: 1765800000500,
    potreroId: NORTE,
    vence: "2026-11-30",
    periodoDesde: "2026-10-31",
    periodoHasta: "2026-11-30",
    diasPeriodo: 30,
    conteo: "",
    tarifa: 15000,
    modo: "prorrateo",
    diaPago: 31,
    cabezas: 1,
    animalDias: 29,
    estimado: false,
    calculado: 14500,
    monto: 14000,
    fechaPago: "2026-12-01",
    movimientoId: "alq_" + NORTE + "_20261130",
    detalle: [{ animalId: "a1", dias: 29, monto: 14500 }],
  },
].sort((a, b) => (a.id < b.id ? -1 : 1)) as PagoAlquiler[];

export const GASTOS_ALQUILER: Movimiento[] = PAGOS_EJEMPLO.map((pg) =>
  gastoDeAlquiler(pg, pg.potreroId === NORTE ? DETALLE_PAGO : ""),
);
