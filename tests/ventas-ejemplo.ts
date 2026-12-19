// Compras y ventas de ejemplo para los respaldos de prueba (fixture respaldo-v5.zip y a11y), sobre el
// contenido del respaldo v1 y las cuentas de cuentas-ejemplo.ts:
// - a1 (Lucera) fue comprada (₡350 000) y se vendió en la venta de ejemplo: tiene ganancia;
// - a4 (nueva, arete con HTML) nació en la finca y se vendió en la misma venta: «Sin precio de compra»;
// - a2 sigue vendida a mano (sin venta) y a3 muerta, nacida en finca.
// El monto de a1 prueba el redondeo: 452,5 kg × ₡1215 = 549 787,5 → ₡549 788.
import type { Animal, Movimiento, Origen, Venta } from "../src/model/types";
import { gastoDeCompra, ingresoDeVenta } from "../src/model/ventas";

export const FECHA_VENTA = "2026-12-10";
export const COMPRADOR = 'Subasta <b>Upala</b> & "Cía"';

export const ANIMAL_EXTRA: Animal = {
  id: "a4",
  creado: 1765800000300,
  portadaId: null,
  arete: "<i>9</i>",
  nombre: "Canela 🐂",
  areteOficial: "",
  sexo: "M",
  raza: "Brahman",
  nacimiento: "2025-01-05",
  madre: "1234",
  padre: "",
  potreroId: "",
  estado: "finca",
  estadoFecha: "",
  estadoNota: "",
  notas: "",
  origen: "nacido",
};

export const ORIGENES: Record<string, Origen> = { a1: "comprado", a3: "nacido", a4: "nacido" };

export const COMPRAS_EJEMPLO: Movimiento[] = [
  gastoDeCompra("a1", 350000, "2025-06-01", 1765800000200),
];

export const VENTAS_EJEMPLO: Venta[] = [
  {
    id: "venta1",
    creado: 1765800000400,
    fecha: FECHA_VENTA,
    comprador: COMPRADOR,
    notas: "Pago en 2 tractos 🐄\nSegunda línea",
    total: 549788 + 494130,
    movimientoId: "venta_venta1",
    lineas: [
      {
        animalId: "a1",
        arete: "1234",
        nombre: "Lucera",
        pesoDecimas: 4525,
        precioKilo: 1215,
        monto: 549788,
      },
      {
        animalId: "a4",
        arete: "<i>9</i>",
        nombre: "Canela 🐂",
        pesoDecimas: 3801,
        precioKilo: 1300,
        monto: 494130,
      },
    ],
  },
];
export const INGRESOS_VENTA: Movimiento[] = VENTAS_EJEMPLO.map(ingresoDeVenta);

/** Los animales del v1 (y a4) con su origen y, los de la venta, vendidos en ella. */
export function animalesConVentas(animals: Animal[]): Animal[] {
  const vendidos = new Set(VENTAS_EJEMPLO[0].lineas.map((l) => l.animalId));
  return [...animals, ANIMAL_EXTRA].map((a) => ({
    ...a,
    origen: ORIGENES[a.id] ?? a.origen,
    ...(vendidos.has(a.id)
      ? { estado: "vendido" as const, estadoFecha: FECHA_VENTA, estadoNota: COMPRADOR }
      : {}),
  }));
}
