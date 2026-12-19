// «Registrar a varios»: el mismo registro (vacuna, desparasitación, nota…) a varios animales en finca
// de una vez, o un peso distinto para cada uno. Solo cuentas, sin tocar la base ni la pantalla: elegir animales, armar un registro y un
// recordatorio por animal, avisar los repetidos y lo que hace «Deshacer» con el último grupo.
// Cada animal recibe un registro normal de `events` (y su recordatorio en `reminders`): la ficha, el
// historial y Pendientes los ven igual que uno hecho a mano. El último grupo queda en meta "ultimoLote"
// (no va en el respaldo) para poder deshacerlo.
import { addDays, parse, ymd } from "../lib/dates";
import { cortar, norm } from "../lib/text";
import { FECHA_MAX, FECHA_MIN, LIMITES } from "../backup/validar";
import { MAX_REPETIR_DIAS } from "./constants";
import { leerPeso } from "./ventas";
import type { Animal, Evento, Fecha, Recordatorio, Sexo, UltimoLote } from "./types";

export type { UltimoLote };

/** Tipos que se registran a varios en esta versión (el cambio de potrero viene después). */
export const TIPOS_LOTE = [
  "Vacuna",
  "Inyección / medicina",
  "Desparasitación",
  "Tratamiento",
  "Peso",
  "Nota",
] as const;
/** El tipo con un peso distinto por animal (y sin recordatorio). */
export const PESO = "Peso";
export type TipoLote = (typeof TIPOS_LOTE)[number];
export const esTipoLote = (t: string): t is TipoLote =>
  (TIPOS_LOTE as readonly string[]).includes(t);

/** Filtros del paso 1: id del potrero ("" todos, SIN_POTRERO los que no tienen), sexo y raza (normalizada). */
export interface FiltroLote {
  potrero: string;
  sexo: "" | Sexo;
  raza: string;
}
/** Valor del filtro de potrero para los animales sin potrero (ningún id de potrero es así). */
export const SIN_POTRERO = "~sin";

export type ModoRecordatorio = "no" | "dias" | "fecha";

/** Lo que se va escribiendo en #registrar, tal cual, hasta guardar o salir. */
export interface BorradorLote {
  paso: 1 | 2 | 3;
  /** Animales elegidos, en el orden en que se eligieron. */
  ids: string[];
  q: string;
  filtro: FiltroLote;
  tipo: TipoLote;
  fecha: string;
  detalle: string;
  recordatorio: ModoRecordatorio;
  dias: string;
  fechaRec: string;
  /** Peso escrito para cada animal, tal cual (solo cuenta con el tipo Peso). */
  pesos: Record<string, string>;
  /**
   * Ids del registro y del recordatorio de cada animal, hechos una sola vez: si «Guardar» corre dos
   * veces, la segunda escribe las mismas filas encima y no repite nada.
   */
  claves: Record<string, { ev: string; rem: string }>;
  /** El usuario ya cambió algo: salir pregunta antes. Elegir el potrero al entrar no cuenta. */
  tocado: boolean;
}

export function borradorLote(hoy: string, ids: string[] = [], potrero = ""): BorradorLote {
  return {
    paso: 1,
    ids: [...ids],
    q: "",
    filtro: { potrero, sexo: "", raza: "" },
    tipo: "Vacuna",
    fecha: hoy,
    detalle: "",
    recordatorio: "no",
    dias: "",
    fechaRec: "",
    pesos: {},
    claves: {},
    tocado: false,
  };
}
export const borradorLoteConDatos = (b: BorradorLote | null) => !!b && b.tocado;

/** Cómo se llama el animal para ordenar: arete, nombre o arete oficial (siempre tiene uno de los tres). */
const claveOrden = (a: Animal) => a.arete || a.nombre || a.areteOficial;
const porArete = (a: Animal, b: Animal) =>
  claveOrden(a).localeCompare(claveOrden(b), "es", { numeric: true });

/** Animales que se pueden elegir: los que están en la finca, por arete. */
export const elegibles = (animals: Animal[]) =>
  animals.filter((a) => a.estado === "finca").sort(porArete);

/** Ids de los animales en finca de un potrero (al entrar desde la pantalla del potrero). */
export const enFincaDe = (potreroId: string, animals: Animal[]) =>
  elegibles(animals)
    .filter((a) => a.potreroId === potreroId)
    .map((a) => a.id);

/** La raza como clave de filtro: sin espacios en los bordes, mayúsculas ni tildes. */
export const claveRaza = (r: string) => norm(r.trim());

/**
 * Razas de los animales en finca para el filtro: una por clave (la forma más usada, y si empatan la
 * primera por orden alfabético), ordenadas. Sin los que no tienen raza.
 */
export function razasEnFinca(animals: Animal[]) {
  const formas = new Map<string, Map<string, number>>();
  for (const a of animals) {
    const r = a.raza.trim();
    if (a.estado !== "finca" || !r) continue;
    const k = claveRaza(r);
    const m = formas.get(k) ?? new Map<string, number>();
    m.set(r, (m.get(r) ?? 0) + 1);
    formas.set(k, m);
  }
  return [...formas]
    .map(([clave, m]) => ({
      clave,
      nombre: [...m].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], "es"))[0][0],
    }))
    .sort((x, y) => x.nombre.localeCompare(y.nombre, "es"));
}

/** ¿El animal pasa los filtros? */
export function pasaFiltro(a: Animal, f: FiltroLote) {
  if (f.potrero === SIN_POTRERO ? a.potreroId !== "" : f.potrero && a.potreroId !== f.potrero)
    return false;
  if (f.sexo && a.sexo !== f.sexo) return false;
  return !f.raza || claveRaza(a.raza) === f.raza;
}

/**
 * Animales en finca que se ven en el paso 1 con la búsqueda (arete, nombre o arete oficial) y los
 * filtros. El arete exacto va primero, como en la lista del hato.
 */
export function visibles(animals: Animal[], q: string, f: FiltroLote) {
  const t = norm(q.trim());
  const todos = elegibles(animals).filter((a) => pasaFiltro(a, f));
  if (!t) return todos;
  const coinciden = todos.filter((a) =>
    [a.arete, a.nombre, a.areteOficial].some((x) => norm(x).includes(t)),
  );
  const exacto = (a: Animal) => norm(a.arete.trim()) === t || norm(a.areteOficial.trim()) === t;
  return [...coinciden.filter(exacto), ...coinciden.filter((a) => !exacto(a))];
}

/** Marca o quita un animal. */
export function elegir(b: BorradorLote, id: string, si: boolean) {
  b.tocado = true;
  if (si && !b.ids.includes(id)) b.ids.push(id);
  if (!si) b.ids = b.ids.filter((x) => x !== id);
}
/** Marca todos los de `ids` (los que se ven); devuelve cuántos no estaban. */
export function marcarTodos(b: BorradorLote, ids: string[]) {
  b.tocado = true;
  const ya = new Set(b.ids);
  const nuevos = ids.filter((id) => !ya.has(id));
  b.ids.push(...nuevos);
  return nuevos.length;
}
export function quitarTodos(b: BorradorLote) {
  b.tocado = true;
  b.ids = [];
}
/**
 * Los elegidos que todavía se pueden registrar: existen y están en finca (otro se pudo vender o
 * borrar mientras se armaba el grupo).
 */
export function elegidosEnFinca(b: BorradorLote, animals: Animal[]) {
  const porId = new Map(animals.map((a) => [a.id, a]));
  return b.ids.filter((id) => porId.get(id)?.estado === "finca");
}

export const esFechaValida = (f: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(f) && ymd(parse(f)) === f && f >= FECHA_MIN && f <= FECHA_MAX;

/** Errores del paso 2 por campo (vacío si está todo bien). */
export interface ErroresLote {
  tipo?: string;
  fecha?: string;
  detalle?: string;
  dias?: string;
  fechaRec?: string;
}
/** Revisa el paso 2. */
export function revisarDatos(b: BorradorLote): ErroresLote {
  const e: ErroresLote = {};
  if (!esTipoLote(b.tipo)) e.tipo = "Elige qué registrar.";
  if (!esFechaValida(b.fecha)) e.fecha = "Elige la fecha del registro.";
  if (b.detalle.trim().length > LIMITES.evento.detalle) e.detalle = "El detalle es muy largo.";
  if (b.tipo === "Nota" && !b.detalle.trim()) e.detalle = "Escribe la nota.";
  // El peso no lleva recordatorio: lo que diga esa parte (escondida) no cuenta.
  if (b.tipo === PESO) return e;
  if (b.recordatorio === "dias") {
    const t = b.dias.trim();
    const n = /^\d+$/.test(t) ? Number(t) : NaN;
    if (!t) e.dias = "Escribe en cuántos días.";
    else if (!(n >= 1 && n <= MAX_REPETIR_DIAS))
      e.dias = "Escribe un número de días entre 1 y " + MAX_REPETIR_DIAS + ".";
  } else if (b.recordatorio === "fecha") {
    if (!esFechaValida(b.fechaRec)) e.fechaRec = "Elige la fecha del recordatorio.";
    else if (esFechaValida(b.fecha) && b.fechaRec <= b.fecha)
      e.fechaRec = "La fecha del recordatorio tiene que ser después del registro.";
  }
  return e;
}
export const sinErrores = (e: ErroresLote) => Object.keys(e).length === 0;

/** Fecha del recordatorio de cada animal, o null si no lleva (o si el paso 2 tiene errores). */
export function fechaRecordatorio(b: BorradorLote): Fecha | null {
  if (!sinErrores(revisarDatos(b)) || b.tipo === PESO) return null;
  if (b.recordatorio === "dias") return addDays(b.fecha, Number(b.dias.trim()));
  if (b.recordatorio === "fecha") return b.fechaRec;
  return null;
}
/** Texto del recordatorio: el mismo que hace la hoja de registro con «repetir». */
export const textoRecordatorio = (tipo: string, detalle: string) =>
  cortar(
    tipo + (detalle ? ": " + cortar(detalle, 40) : "") + " (repetir)",
    LIMITES.recordatorio.texto,
  );

/** Ids del registro y del recordatorio de un animal: los mismos cada vez (los crea la primera). */
export function claveDe(b: BorradorLote, id: string, nuevoId: () => string) {
  return (b.claves[id] ??= { ev: nuevoId(), rem: nuevoId() });
}

/**
 * Un registro (y su recordatorio, si lleva) por cada animal elegido que sigue en finca. Lanza si el
 * paso 2 tiene errores o no queda ningún animal: nada que no se pueda restaurar llega a la base.
 */
export function armarLote(
  b: BorradorLote,
  animals: Animal[],
  ahora: number,
  nuevoId: () => string,
): UltimoLote {
  if (!sinErrores(revisarDatos(b))) throw new Error("registro en grupo con errores");
  const p = b.tipo === PESO ? revisarPesos(b, animals) : null;
  if (p && (p.errores.length || !p.con.size)) throw new Error("registro en grupo con errores");
  const ids = p ? [...p.con.keys()] : elegidosEnFinca(b, animals);
  if (!ids.length) throw new Error("registro en grupo sin animales");
  const detalle = b.detalle.trim(),
    fr = fechaRecordatorio(b);
  const eventos: Evento[] = [],
    recordatorios: Recordatorio[] = [];
  for (const id of ids) {
    const k = claveDe(b, id, nuevoId);
    eventos.push({
      id: k.ev,
      animalId: id,
      tipo: b.tipo,
      fecha: b.fecha,
      detalle,
      peso: p ? pesoGuardado(p.con.get(id)!) : "",
      potreroId: "",
      creado: ahora,
    });
    if (fr)
      recordatorios.push({
        id: k.rem,
        animalId: id,
        fecha: fr,
        texto: textoRecordatorio(b.tipo, detalle),
        hecho: false,
        creado: ahora,
      });
  }
  return { creado: ahora, tipo: b.tipo, fecha: b.fecha, eventos, recordatorios };
}

/** Revisa un grupo antes de guardarlo; si algo no cuadra, lanza. */
export function revisarLote(l: UltimoLote) {
  const mal = (que: string) => {
    throw new Error("registro en grupo inválido: " + que);
  };
  if (!l.eventos.length) mal("sin registros");
  if (!esTipoLote(l.tipo) || !esFechaValida(l.fecha)) mal("tipo o fecha");
  const animales = new Set<string>();
  for (const e of l.eventos) {
    if (e.tipo !== l.tipo || e.fecha !== l.fecha) mal("registro distinto");
    if (e.detalle.length > LIMITES.evento.detalle || e.potreroId) mal("registro");
    if (l.tipo === PESO) {
      const d = leerPeso(e.peso).decimas;
      if (d === undefined || e.peso !== pesoGuardado(d)) mal("peso");
    } else if (e.peso) mal("registro");
    if (animales.has(e.animalId)) mal("animal repetido");
    animales.add(e.animalId);
  }
  if (l.tipo === PESO && l.recordatorios.length) mal("recordatorio");
  const conRec = new Set<string>();
  for (const r of l.recordatorios) {
    if (!animales.has(r.animalId) || conRec.has(r.animalId)) mal("recordatorio");
    if (!esFechaValida(r.fecha) || r.texto.length > LIMITES.recordatorio.texto || r.hecho)
      mal("recordatorio");
    conRec.add(r.animalId);
  }
}

/** Animales elegidos que ya tienen un registro del mismo tipo en esa fecha (un grupo repetido). */
export function yaRegistrados(ids: string[], tipo: string, fecha: string, events: Evento[]) {
  const con = new Set(
    events.filter((e) => e.tipo === tipo && e.fecha === fecha).map((e) => e.animalId),
  );
  return ids.filter((id) => con.has(id)).length;
}

/** ¿Dos filas son iguales, campo por campo? (Las de un grupo no tienen objetos dentro.) */
export function mismaFila(a: object, b: object) {
  const x = a as Record<string, unknown>,
    y = b as Record<string, unknown>;
  const kx = Object.keys(x),
    ky = Object.keys(y);
  return kx.length === ky.length && kx.every((k) => Object.is(x[k], y[k]));
}

/** Lo que «Deshacer» borraría del último grupo con los datos de ahora. */
export interface PlanDeshacer {
  /** Registros que siguen tal como se guardaron: se borran. */
  eventos: string[];
  /** Recordatorios sin hacer y sin cambios: se borran. */
  recordatorios: string[];
  /** Registros que se cambiaron después: se quedan. */
  editados: number;
  /** Recordatorios marcados hechos o cambiados después: se quedan. */
  recordatoriosQuedan: number;
}
export function planDeshacer(
  l: UltimoLote | null,
  events: Evento[],
  reminders: Recordatorio[],
): PlanDeshacer | null {
  if (!l) return null;
  const evs = new Map(events.map((e) => [e.id, e])),
    rems = new Map(reminders.map((r) => [r.id, r]));
  const p: PlanDeshacer = { eventos: [], recordatorios: [], editados: 0, recordatoriosQuedan: 0 };
  for (const e of l.eventos) {
    const ahora = evs.get(e.id);
    if (!ahora) continue;
    if (mismaFila(ahora, e)) p.eventos.push(e.id);
    else p.editados++;
  }
  for (const r of l.recordatorios) {
    const ahora = rems.get(r.id);
    if (!ahora) continue;
    if (!ahora.hecho && mismaFila(ahora, r)) p.recordatorios.push(r.id);
    else p.recordatoriosQuedan++;
  }
  // Sin registros que borrar no hay nada que deshacer (la tarjeta no sale).
  return p.eventos.length ? p : null;
}

/** ¿Es un «ultimoLote» bien formado? (Lo que se lee de meta puede venir de otra versión de la app.) */
export function esUltimoLote(v: unknown): v is UltimoLote {
  const o = v as UltimoLote | null;
  return (
    !!o &&
    typeof o === "object" &&
    typeof o.creado === "number" &&
    typeof o.tipo === "string" &&
    typeof o.fecha === "string" &&
    Array.isArray(o.eventos) &&
    Array.isArray(o.recordatorios)
  );
}

// Pesos: uno distinto por animal, leído con leerPeso (de 0,1 a 3000 kg, coma o punto, un decimal).

/** Como se guarda el peso en el registro: «452.5» o «452», igual que el campo de la hoja de registro. */
export const pesoGuardado = (decimas: number) => String(decimas / 10);

/** Lo escrito en los pesos de los elegidos que siguen en finca. */
export interface RevisionPesos {
  /** Animales con un peso bien escrito, en el orden de los elegidos, con su peso en décimas. */
  con: Map<string, number>;
  /** Animales con el peso vacío: se saltan. */
  sin: string[];
  /** Animales con un peso mal escrito y su error: no dejan seguir. */
  errores: [string, string][];
}
export function revisarPesos(b: BorradorLote, animals: Animal[]): RevisionPesos {
  const r: RevisionPesos = { con: new Map(), sin: [], errores: [] };
  for (const id of elegidosEnFinca(b, animals)) {
    const t = (b.pesos[id] ?? "").trim();
    if (!t) {
      r.sin.push(id);
      continue;
    }
    const l = leerPeso(t);
    if (l.error !== undefined) r.errores.push([id, l.error]);
    else r.con.set(id, l.decimas);
  }
  return r;
}
/** Error de toda la lista: ningún peso escrito (y ninguno mal escrito). */
export const ERROR_SIN_PESOS = "Escribe al menos un peso.";
export const errorSinPesos = (r: RevisionPesos) =>
  !r.con.size && !r.errores.length ? ERROR_SIN_PESOS : "";

/**
 * Último peso que se puede leer de cada animal (los registros «Peso» por fecha y hora de creación,
 * el más reciente que leerPeso entiende), de una pasada: con cientos de animales no se recorre el
 * historial una vez por animal. Es solo una sugerencia: nunca se pone sola en el campo.
 */
export function ultimosPesos(events: Evento[]) {
  const r = new Map<string, { decimas: number; fecha: string; creado: number }>();
  for (const e of events) {
    if (e.tipo !== PESO || !e.peso) continue;
    const ya = r.get(e.animalId);
    if (ya && (ya.fecha > e.fecha || (ya.fecha === e.fecha && ya.creado >= e.creado))) continue;
    const d = leerPeso(e.peso).decimas;
    if (d !== undefined) r.set(e.animalId, { decimas: d, fecha: e.fecha, creado: e.creado });
  }
  return r;
}
