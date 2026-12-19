// Formato de los datos guardados en IndexedDB y en el archivo de respaldo.
// Cambiar algo aquí cambia datos de usuarios: ver "Cuidar los datos existentes" en CLAUDE.md.

export type Sexo = "H" | "M";
export type Estado = "finca" | "vendido" | "muerto";
/** De dónde viene el animal (desde la versión 6 de la base): "" si no se dijo. */
export type Origen = "" | "comprado" | "nacido";
/** Fecha local "YYYY-MM-DD", o "" si no hay. */
export type Fecha = string;

/** Tabla `animals`. */
export interface Animal {
  id: string;
  creado: number;
  portadaId: string | null;
  arete: string;
  nombre: string;
  areteOficial: string;
  sexo: Sexo;
  raza: string;
  nacimiento: Fecha;
  madre: string;
  padre: string;
  /** Id del potrero actual (tabla `potreros`), o "" si no tiene. */
  potreroId: string;
  estado: Estado;
  estadoFecha: Fecha;
  estadoNota: string;
  notas: string;
  /**
   * Comprado o nacido en finca; "" si no se dijo (todos los de antes de la versión 6). El precio de
   * compra no va aquí: es el gasto `compra_<id>` (ver model/ventas.ts).
   */
  origen: Origen;
}

/** Tabla `photos`: datos de la foto y miniatura de 360 px. */
export interface Foto {
  id: string;
  animalId: string;
  fecha: Fecha;
  nota: string;
  thumb: Blob;
  creado: number;
}

/** Tabla `full`: foto completa de 1400 px, mismo id que en `photos`. */
export interface FotoCompleta {
  id: string;
  blob: Blob;
}

/** Tabla `events`: registros del historial. */
export interface Evento {
  id: string;
  animalId: string;
  tipo: string;
  fecha: Fecha;
  detalle: string;
  /** Kg como texto; "" si el tipo no es "Peso". */
  peso: string;
  /** Id del potrero (tabla `potreros`); "" si el tipo no es "Cambio de potrero". */
  potreroId: string;
  creado: number;
}

/**
 * Tabla `potreros` (desde la versión 4 de la base). Animales y registros lo apuntan por `id`, así que
 * renombrarlo es un solo cambio. Los que vienen del texto de antes tienen un id calculado del nombre
 * (ver model/potreros.ts).
 */
export interface Potrero {
  id: string;
  creado: number;
  nombre: string;
  /** Por ahora todos son propios; los alquilados llegan con las cuentas. */
  tipo: "propio";
}

/** Gasto o ingreso. */
export type TipoMovimiento = "gasto" | "ingreso";

/**
 * Tabla `categorias` (desde la versión 5): solo las propias del usuario. Las fijas viven en
 * model/cuentas.ts con ids reservados ("fija-…"), que `uid()` nunca da.
 */
export interface Categoria {
  id: string;
  creado: number;
  nombre: string;
  tipo: TipoMovimiento;
  /** Archivada: ya no sale para elegir, pero sus movimientos y totales siguen con su nombre. */
  archivada: boolean;
}

/** Tabla `movimientos` (desde la versión 5): un gasto o un ingreso de la finca, en colones enteros. */
export interface Movimiento {
  id: string;
  creado: number;
  tipo: TipoMovimiento;
  fecha: Fecha;
  /** Colones enteros, de 1 a 100 000 000 000. */
  monto: number;
  categoriaId: string;
  detalle: string;
  /** Animal comprado (solo en el gasto de compra, `compra_<animalId>`); "" en los demás. */
  animalId: string;
  /**
   * De dónde salió: "manual" (anotado en Cuentas), "compra" (el precio de compra de un animal, id
   * `compra_<animalId>`) o "venta" (el ingreso de una venta, id `venta_<ventaId>`).
   */
  origen: OrigenMovimiento;
  /** Venta que lo creó (solo en el ingreso de una venta); "" en los demás. */
  refId: string;
}
export type OrigenMovimiento = "manual" | "compra" | "venta";

/** Un animal dentro de una venta. Peso en décimas de kg (452,5 kg = 4525); precios en colones enteros. */
export interface LineaVenta {
  animalId: string;
  /** Arete y nombre al momento de vender: la venta se lee igual aunque después cambien. */
  arete: string;
  nombre: string;
  pesoDecimas: number;
  precioKilo: number;
  /** Math.round(pesoDecimas × precioKilo / 10): el peso por el precio, al colón. */
  monto: number;
}
/**
 * Tabla `ventas` (desde la versión 6): una venta de uno o más animales. Al guardarla, cada animal
 * queda vendido con la fecha de la venta y se crea su ingreso (`movimientoId`, «Venta de animales»).
 */
export interface Venta {
  id: string;
  creado: number;
  fecha: Fecha;
  comprador: string;
  notas: string;
  /** Suma de los montos de las líneas. */
  total: number;
  /** Id del ingreso: siempre `venta_<id>`. */
  movimientoId: string;
  lineas: LineaVenta[];
}

/** Animal como se guardaba hasta la versión 3 de la base y en los respaldos v1 y v2: el potrero era texto. */
export type AnimalConTexto = Omit<Animal, "potreroId" | "origen"> & { potrero: string };
/** Animal como se guardaba hasta la versión 5 de la base y en los respaldos v3 y v4: sin origen. */
export type AnimalSinOrigen = Omit<Animal, "origen">;
/** Registro como se guardaba hasta la versión 3 de la base y en los respaldos v1 y v2. */
export type EventoConTexto = Omit<Evento, "potreroId"> & { potrero: string };

/** Tabla `reminders`. */
export interface Recordatorio {
  id: string;
  animalId: string;
  fecha: Fecha;
  texto: string;
  hecho: boolean;
  /** Falta en los creados con "Recordarme repetir en (días)". */
  hechoFecha?: Fecha | null;
  creado: number;
}

/** Tabla `meta`. */
export type Meta =
  /** Fecha ISO completa del último respaldo. */
  | { k: "lastBackup"; v: string }
  /** Ids de fotos que la migración a v2 conservó solo con su miniatura (no tenían foto completa). */
  | { k: "fotosSoloMiniatura"; v: string[] };

export interface Tablas {
  animals: Animal;
  photos: Foto;
  full: FotoCompleta;
  events: Evento;
  reminders: Recordatorio;
  meta: Meta;
  etapa: FilaEtapa;
  potreros: Potrero;
  categorias: Categoria;
  movimientos: Movimiento;
  ventas: Venta;
}
export type Tabla = keyof Tablas;

/** Datos de una foto en el respaldo (sin la imagen). */
export interface FotoMeta {
  id: string;
  animalId: string;
  fecha: Fecha;
  nota: string;
  creado: number;
}
/** Foto dentro del archivo de respaldo v1: solo la completa, como data URL. */
export interface FotoRespaldo extends FotoMeta {
  data: string;
}

/** Archivo de respaldo, versión 1. */
export interface RespaldoV1 {
  app: "mi-ganado";
  version: 1;
  fecha: string;
  animals: AnimalConTexto[];
  events: EventoConTexto[];
  reminders: Recordatorio[];
  photos: FotoRespaldo[];
}

/**
 * `datos.json` del respaldo v2 (un ZIP; los nuevos se llaman .ganado, los de antes .zip). Las fotos van aparte, una por archivo,
 * como `fotos/<id>.jpg` (la foto completa).
 */
export interface DatosV2 {
  app: "mi-ganado";
  version: 2;
  fecha: string;
  animals: AnimalConTexto[];
  events: EventoConTexto[];
  reminders: Recordatorio[];
  photos: FotoMeta[];
}

/** `datos.json` del respaldo v3: como el v2, con la tabla de potreros y los potreros por id. */
export interface DatosV3 {
  app: "mi-ganado";
  version: 3;
  fecha: string;
  potreros: Potrero[];
  animals: AnimalSinOrigen[];
  events: Evento[];
  reminders: Recordatorio[];
  photos: FotoMeta[];
}

/** `datos.json` del respaldo v4: como el v3, con las cuentas (categorías propias y movimientos). */
export interface DatosV4 extends Omit<DatosV3, "version"> {
  version: 4;
  categorias: Categoria[];
  movimientos: Movimiento[];
}

/** `datos.json` del respaldo v5: como el v4, con el origen de cada animal, las compras y las ventas. */
export interface DatosV5 extends Omit<DatosV4, "version" | "animals"> {
  version: 5;
  animals: Animal[];
  ventas: Venta[];
}

/** Fila de la tabla `etapa`: una foto del respaldo ya revisada y recodificada, esperando el paso final. */
export interface FilaEtapa {
  id: string;
  foto: Foto;
  full: Blob;
}

/** Foto ya redimensionada, antes de guardarse. */
export interface FotoProcesada {
  full: Blob;
  thumb: Blob;
}
