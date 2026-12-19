import { getAll, getOne } from "./db/idb";
import { podarMiniaturas } from "./photos/urls";
import { avisarFallo } from "./ui/toast";
import { esUltimoLote } from "./model/lote";
import type {
  Animal,
  Categoria,
  Evento,
  Foto,
  FotoProcesada,
  Movimiento,
  PagoAlquiler,
  Potrero,
  Recordatorio,
  UltimoLote,
  Venta,
} from "./model/types";
import type { BorradorLote } from "./model/lote";
import type { Periodo } from "./model/cuentas";
import type { BorradorVenta } from "./model/ventas";

/** Copia en memoria de la base. */
export const S = {
  animals: [] as Animal[],
  photos: [] as Foto[],
  events: [] as Evento[],
  reminders: [] as Recordatorio[],
  potreros: [] as Potrero[],
  /** Categorías propias (las fijas están en model/cuentas.ts). */
  categorias: [] as Categoria[],
  movimientos: [] as Movimiento[],
  ventas: [] as Venta[],
  pagosAlquiler: [] as PagoAlquiler[],
  /** Fecha ISO del último respaldo, o null. */
  lastBackup: null as string | null,
  /** El último «Registrar a varios» (meta "ultimoLote"), o null. */
  ultimoLote: null as UltimoLote | null,
};

/** Fotos tomadas en el formulario de animal nuevo, antes de guardarlo. */
export interface Borrador {
  forId: string | null;
  photos: (FotoProcesada & { fecha: string })[];
}
/** A dónde van las fotos de la cámara o la galería. */
export type DestinoFoto = { type: "draft" } | { type: "animal"; id: string | null };

/** Estado de la interfaz. */
export const ui = {
  q: "",
  estado: "finca" as "finca" | "vendido" | "muerto" | "todos",
  /** Id del potrero del filtro, o "" para todos. */
  potrero: "",
  /** Scroll de la lista al salir de ella. */
  scroll: 0,
  draft: null as Borrador | null,
  target: null as DestinoFoto | null,
  /** Período de la pantalla Cuentas. */
  periodo: { tipo: "mes" } as Periodo,
  /** Venta que se está armando en #venta, hasta guardarla o salir. */
  venta: null as BorradorVenta | null,
  /** «Registrar a varios» que se está armando en #registrar, hasta guardarlo o salir. */
  registrar: null as BorradorLote | null,
  /** Potreros de Pendientes con todos sus vencidos a la vista («y N más»). */
  alqTodos: new Set<string>(),
  /** A dónde vuelve «‹» desde una venta guardada (#ver-venta-<id>): Cuentas o Reportes. */
  verVentaVolver: "cuentas" as "cuentas" | "reportes",
  /** Respaldo preparado y listo para compartir o descargar. */
  bk: null as File | null,
};

export async function loadAll() {
  S.animals = await getAll("animals");
  S.photos = await getAll("photos");
  S.events = await getAll("events");
  S.reminders = await getAll("reminders");
  S.potreros = await getAll("potreros");
  S.categorias = await getAll("categorias");
  S.movimientos = await getAll("movimientos");
  S.ventas = await getAll("ventas");
  S.pagosAlquiler = await getAll("pagosAlquiler");
  const m = await getOne("meta", "lastBackup");
  S.lastBackup = m && m.k === "lastBackup" ? m.v : null;
  const l = await getOne("meta", "ultimoLote");
  S.ultimoLote = l && l.k === "ultimoLote" && esUltimoLote(l.v) ? l.v : null;
  podarMiniaturas(new Set(S.photos.map((p) => p.id)));
}

/** Aviso cuando el cambio se guardó pero no se pudo volver a leer la base. */
export const NO_SE_ACTUALIZO =
  "El cambio quedó guardado, pero la pantalla no se pudo actualizar. Cierra la app y vuelve a abrirla.";
/**
 * loadAll después de un cambio que ya quedó guardado. Si la lectura falla, no lanza: avisa con una
 * hoja que el cambio sí quedó (un «No se cambió nada» haría que el usuario lo repita). true si leyó bien.
 */
export async function recargarDatos() {
  try {
    await loadAll();
    return true;
  } catch (e) {
    avisarFallo(e, NO_SE_ACTUALIZO);
    return false;
  }
}

// El router registra su render aquí; así los demás módulos no lo importan.
let renderFn: (keep?: boolean) => void = () => {};
export const onRender = (fn: (keep?: boolean) => void) => {
  renderFn = fn;
};
/** Vuelve a pintar la pantalla actual. `keep` = conservar el scroll. */
export const requestRender = (keep?: boolean) => renderFn(keep);
