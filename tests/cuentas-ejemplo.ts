// Cuentas de ejemplo para los respaldos de prueba (fixture respaldo-v4.zip y a11y): una categoría
// propia de gastos, una de ingresos archivada, y movimientos en fijas y propias, con texto raro.
import type { Categoria, Movimiento } from "../src/model/types";

export const CATEGORIAS_EJEMPLO: Categoria[] = [
  {
    id: "cat-combustible",
    creado: 1765800000000,
    nombre: "Combustible",
    tipo: "gasto",
    archivada: false,
  },
  {
    id: "cat-queso",
    creado: 1765800000001,
    nombre: "Venta de queso",
    tipo: "ingreso",
    archivada: true,
  },
];

const mov = (
  id: string,
  tipo: Movimiento["tipo"],
  fecha: string,
  monto: number,
  categoriaId: string,
  detalle = "",
): Movimiento => ({
  id,
  creado: 1765800000100 + Number(id.replace(/\D/g, "")),
  tipo,
  fecha,
  monto,
  categoriaId,
  detalle,
  animalId: "",
  origen: "manual",
  refId: "",
});

export const MOVIMIENTOS_EJEMPLO: Movimiento[] = [
  mov("mov1", "gasto", "2026-12-01", 45000, "fija-medicina", "Vacuna aftosa, 10 dosis"),
  mov("mov2", "gasto", "2026-12-03", 18500, "cat-combustible", 'Diésel <b>"tractor"</b> & 🐄'),
  mov("mov3", "ingreso", "2026-12-05", 320000, "fija-venta-leche", "Lechería, quincena"),
  mov("mov4", "ingreso", "2026-11-28", 60000, "cat-queso"),
  mov("mov5", "gasto", "2026-12-15", 100000000000, "fija-otros-gastos", "Tope del monto"),
];
