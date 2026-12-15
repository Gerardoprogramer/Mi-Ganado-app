// Formato de los datos guardados en IndexedDB y en el archivo de respaldo.
// Cambiar algo aquí cambia datos de usuarios: ver "Cuidar los datos existentes" en CLAUDE.md.

export type Sexo = "H" | "M";
export type Estado = "finca" | "vendido" | "muerto";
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
  potrero: string;
  estado: Estado;
  estadoFecha: Fecha;
  estadoNota: string;
  notas: string;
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
  /** "" si el tipo no es "Cambio de potrero". */
  potrero: string;
  creado: number;
}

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
}
export type Tabla = keyof Tablas;

/** Foto dentro del archivo de respaldo: solo la completa, como data URL. */
export interface FotoRespaldo {
  id: string;
  animalId: string;
  fecha: Fecha;
  nota: string;
  creado: number;
  data: string;
}

/** Archivo de respaldo, versión 1. */
export interface RespaldoV1 {
  app: "mi-ganado";
  version: 1;
  fecha: string;
  animals: Animal[];
  events: Evento[];
  reminders: Recordatorio[];
  photos: FotoRespaldo[];
}

/** Foto ya redimensionada, antes de guardarse. */
export interface FotoProcesada {
  full: Blob;
  thumb: Blob;
}
