// «Registrar a varios»: el mismo registro (vacuna, desparasitación, nota…) a varios animales en finca
// de una vez, o un peso distinto para cada uno. Solo cuentas, sin tocar la base ni la pantalla: elegir animales, armar un registro y un
// recordatorio por animal, avisar los repetidos y lo que hace «Deshacer» con el último grupo.
// Cada animal recibe un registro normal de `events` (y su recordatorio en `reminders`): la ficha, el
// historial y Pendientes los ven igual que uno hecho a mano. El último grupo queda en meta "ultimoLote"
// (no va en el respaldo) para poder deshacerlo.
// Un cambio de potrero en grupo es un «Cambio de potrero» normal por animal: el alquiler lo cobra igual
// que uno hecho en la ficha. Los que ya están en el potrero de destino en esa fecha se saltan.
import { addDays, parse, ymd } from "../lib/dates";
import { cortar, norm } from "../lib/text";
import { FECHA_MAX, FECHA_MIN, LIMITES } from "../backup/validar";
import { MAX_REPETIR_DIAS } from "./constants";
import { leerPeso } from "./ventas";
import { resolverPotrero } from "./potreros";
import { contexto, DETALLE_ENTRADA, entradaAlSalir, eventoEntrada } from "./alquiler";
import type {
  Animal,
  Evento,
  Fecha,
  Movimiento,
  PagoAlquiler,
  Potrero,
  Recordatorio,
  Sexo,
  UltimoLote,
} from "./types";

export type { UltimoLote };

/** Tipos que se registran a varios (Servicio / monta y Parto, no: son de un animal). */
export const TIPOS_LOTE = [
  "Vacuna",
  "Inyección / medicina",
  "Desparasitación",
  "Tratamiento",
  "Peso",
  "Cambio de potrero",
  "Nota",
] as const;
/** El tipo con un peso distinto por animal (y sin recordatorio). */
export const PESO = "Peso";
/** El tipo que lleva a todos a un potrero (y sin recordatorio). Igual a CAMBIO_POTRERO de db/repo.ts. */
export const CAMBIO = "Cambio de potrero";
/** Tipos sin recordatorio en el grupo. */
export const sinRecordatorio = (tipo: string) => tipo === PESO || tipo === CAMBIO;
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

/** Valor del potrero de destino cuando se escribe uno (nuevo o que ya existe con otras mayúsculas). */
export const POTRERO_ESCRITO = "~escrito";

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
   * Cambio de potrero: a dónde van. "" sin elegir, SIN_POTRERO, POTRERO_ESCRITO (el nombre va en
   * `potreroTexto`) o el id de un potrero.
   */
  destino: string;
  potreroTexto: string;
  /**
   * El potrero nuevo que se escribió, hecho una sola vez por nombre: guardar dos veces no crea dos
   * potreros iguales.
   */
  potreroNuevo: Potrero | null;
  /**
   * Ids del registro y del recordatorio de cada animal (y de su entrada anotada al salir, si lleva),
   * hechos una sola vez: si «Guardar» corre dos veces, la segunda escribe las mismas filas encima y no
   * repite nada.
   */
  claves: Record<string, { ev: string; rem: string; ent?: string }>;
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
    destino: "",
    potreroTexto: "",
    potreroNuevo: null,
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
  destino?: string;
  potreroTexto?: string;
}
/** Revisa el paso 2. */
export function revisarDatos(b: BorradorLote): ErroresLote {
  const e: ErroresLote = {};
  if (!esTipoLote(b.tipo)) e.tipo = "Elige qué registrar.";
  if (!esFechaValida(b.fecha)) e.fecha = "Elige la fecha del registro.";
  if (b.detalle.trim().length > LIMITES.evento.detalle) e.detalle = "El detalle es muy largo.";
  if (b.tipo === "Nota" && !b.detalle.trim()) e.detalle = "Escribe la nota.";
  if (b.tipo === CAMBIO) {
    const t = b.potreroTexto.trim();
    if (!b.destino) e.destino = "Elige a qué potrero van.";
    else if (b.destino === POTRERO_ESCRITO && !t) e.potreroTexto = "Escribe el nombre del potrero.";
    else if (b.destino === POTRERO_ESCRITO && t.length > LIMITES.potrero.nombre)
      e.potreroTexto = "El nombre es muy largo.";
  }
  // El peso y el cambio de potrero no llevan recordatorio: lo que diga esa parte (escondida) no cuenta.
  if (sinRecordatorio(b.tipo)) return e;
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
  if (!sinErrores(revisarDatos(b)) || sinRecordatorio(b.tipo)) return null;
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
  datos?: DatosCambio,
): UltimoLote {
  if (!sinErrores(revisarDatos(b))) throw new Error("registro en grupo con errores");
  if (b.tipo === CAMBIO) return armarCambio(b, animals, ahora, nuevoId, datos);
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
  const cambio = l.tipo === CAMBIO,
    destino = l.eventos[0].potreroId;
  if (cambio) {
    if (l.recordatorios.length) mal("recordatorio");
    const antes = l.potrerosAntes;
    if (!antes || typeof antes !== "object") mal("potreros de antes");
    for (const e of l.eventos) if (typeof antes![e.animalId] !== "string") mal("potreros de antes");
    // Una entrada por animal que cambia: al potrero de donde sale (el de su ficha), antes de la salida.
    const mueven = new Set(l.eventos.map((e) => e.animalId)),
      conEntrada = new Set<string>();
    for (const x of l.entradas ?? []) {
      if (!mueven.has(x.animalId) || conEntrada.has(x.animalId)) mal("entrada");
      conEntrada.add(x.animalId);
      if (
        x.tipo !== CAMBIO ||
        !x.potreroId ||
        x.potreroId !== antes![x.animalId] ||
        x.potreroId === destino ||
        !esFechaValida(x.fecha) ||
        x.fecha >= l.fecha ||
        x.detalle !== DETALLE_ENTRADA ||
        x.peso
      )
        mal("entrada");
    }
    const p = l.potrero;
    if (p) {
      const n = p.nombre;
      if (
        p.id !== destino ||
        p.archivado ||
        !n ||
        n !== n.trim() ||
        n.length > LIMITES.potrero.nombre
      )
        mal("potrero");
    }
  } else if (l.potrerosAntes !== undefined || l.potrero || l.entradas) mal("potreros");
  const animales = new Set<string>();
  for (const e of l.eventos) {
    if (e.tipo !== l.tipo || e.fecha !== l.fecha) mal("registro distinto");
    if (e.detalle.length > LIMITES.evento.detalle) mal("registro");
    if (cambio ? e.potreroId !== destino : e.potreroId) mal("registro");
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
  /**
   * Entradas anotadas al salir que se borran: las que siguen iguales, de los animales cuya salida se
   * borra. Si la salida se queda (se editó), su entrada también.
   */
  entradas: string[];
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
  const p: PlanDeshacer = {
    eventos: [],
    entradas: [],
    recordatorios: [],
    editados: 0,
    recordatoriosQuedan: 0,
  };
  const salen = new Set<string>();
  for (const e of l.eventos) {
    const ahora = evs.get(e.id);
    if (!ahora) continue;
    if (mismaFila(ahora, e)) {
      p.eventos.push(e.id);
      salen.add(e.animalId);
    } else p.editados++;
  }
  for (const e of l.entradas ?? []) {
    const ahora = evs.get(e.id);
    if (!ahora || !salen.has(e.animalId)) continue;
    if (mismaFila(ahora, e)) p.entradas.push(e.id);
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

// Cambio de potrero: todos los elegidos a un mismo potrero, con un «Cambio de potrero» normal cada uno.

/** Lo que el cambio de potrero necesita de la base además de los animales. */
export interface DatosCambio {
  events: Evento[];
  potreros: Potrero[];
  pagos: PagoAlquiler[];
  /** Para la fecha de compra del animal sin fecha de entrada (la entrada anotada al salir). */
  movimientos?: Movimiento[];
}

/** Los «Cambio de potrero» de cada animal, por fecha y hora de creación (de una pasada). */
export function cambiosPorAnimal(events: Evento[]) {
  const m = new Map<string, Evento[]>();
  for (const e of events) {
    if (e.tipo !== CAMBIO) continue;
    const l = m.get(e.animalId);
    if (l) l.push(e);
    else m.set(e.animalId, [e]);
  }
  for (const l of m.values())
    l.sort((x, y) => x.fecha.localeCompare(y.fecha) || x.creado - y.creado);
  return m;
}

/**
 * En qué potrero estaba el animal ese día según su historial: el del último cambio con fecha hasta ese
 * día (un cambio nuevo de ese día va después de todos, por su hora de creación). Sin ningún cambio, el
 * de su ficha. Si todos sus cambios son de después, no se sabe: null.
 */
export function potreroEnFecha(a: Animal, cambios: Evento[] | undefined, fecha: string) {
  if (!cambios?.length) return a.potreroId;
  let p: string | null = null;
  for (const e of cambios) if (e.fecha <= fecha) p = e.potreroId;
  return p;
}

/** A dónde van: el id ("" es «Sin potrero»), el potrero, y la fila que hay que guardar si es nuevo o estaba archivado. */
export interface Destino {
  id: string;
  potrero: Potrero | null;
  guardar: Potrero | null;
  nuevo: boolean;
  archivado: boolean;
}
/**
 * El potrero de destino del borrador, o null si falta o ya no existe. Uno escrito usa el de nombre
 * exacto, si no uno que solo cambie en mayúsculas o tildes, como el formulario; si no, uno nuevo, el
 * mismo cada vez para el mismo nombre (queda en el borrador).
 */
export function destinoDe(
  b: BorradorLote,
  potreros: Potrero[],
  ahora: number,
  nuevoId: () => string,
): Destino | null {
  if (b.destino === SIN_POTRERO)
    return { id: "", potrero: null, guardar: null, nuevo: false, archivado: false };
  if (b.destino === POTRERO_ESCRITO) {
    const nombre = b.potreroTexto.trim();
    if (!nombre || nombre.length > LIMITES.potrero.nombre) return null;
    const r = resolverPotrero(nombre, potreros, ahora);
    const ya = potreros.find((p) => p.id === r.id);
    if (ya)
      return { id: ya.id, potrero: ya, guardar: r.nuevo, nuevo: false, archivado: ya.archivado };
    if (b.potreroNuevo?.nombre !== nombre)
      b.potreroNuevo = { id: nuevoId(), creado: ahora, nombre, tipo: "propio", archivado: false };
    const p = b.potreroNuevo;
    return { id: p.id, potrero: p, guardar: p, nuevo: true, archivado: false };
  }
  const p = potreros.find((x) => x.id === b.destino);
  if (!p) return null;
  return {
    id: p.id,
    potrero: p,
    guardar: p.archivado ? { ...p, archivado: false } : null,
    nuevo: false,
    archivado: p.archivado,
  };
}

/** Lo que haría el cambio de potrero con los datos de ahora (para Revisar y para guardar). */
export interface RevisionCambio {
  destino: Destino;
  /** Animales que cambian, en el orden de los elegidos. */
  mueven: string[];
  /** Animales que ese día ya estaban en el potrero de destino: se saltan. */
  saltan: string[];
  /** De dónde salen los que cambian: id del potrero ("" sin potrero, null sin historial a esa fecha) y cuántos, de más a menos. */
  salen: { potreroId: string | null; n: number }[];
  /** De los que cambian, cuántos tienen un cambio de potrero con fecha posterior: siguen en ese. */
  posteriores: number;
  /** Potreros (de donde salen o el destino) con pagos de alquiler que cubren esa fecha o días después. */
  pagados: string[];
  /** La fecha cae antes del «desde» o después del «hasta» del alquiler del destino. */
  fueraDeRango: "" | "antes" | "despues";
  /**
   * De los que cambian, los que salen de un potrero alquilado al que nunca tuvieron un cambio de
   * entrada: se les anota la entrada (`entradaAlSalir`), en el orden de los elegidos.
   */
  entradas: { animalId: string; potreroId: string; fecha: string }[];
}
export function revisarCambio(
  b: BorradorLote,
  animals: Animal[],
  datos: DatosCambio,
  ahora: number,
  nuevoId: () => string,
): RevisionCambio | null {
  const destino = destinoDe(b, datos.potreros, ahora, nuevoId);
  if (!destino || !esFechaValida(b.fecha)) return null;
  const porId = new Map(animals.map((a) => [a.id, a])),
    cambios = cambiosPorAnimal(datos.events);
  const r: RevisionCambio = {
    destino,
    mueven: [],
    saltan: [],
    salen: [],
    posteriores: 0,
    pagados: [],
    fueraDeRango: "",
    entradas: [],
  };
  const salen = new Map<string | null, number>();
  // El contexto del alquiler (cambios, compras) se arma solo si alguno sale de un alquilado.
  const alquilados = new Set(datos.potreros.filter((p) => p.tipo === "alquilado").map((p) => p.id));
  let ctx: ReturnType<typeof contexto> | null = null;
  for (const id of elegidosEnFinca(b, animals)) {
    const cs = cambios.get(id),
      donde = potreroEnFecha(porId.get(id)!, cs, b.fecha);
    if (donde === destino.id) {
      r.saltan.push(id);
      continue;
    }
    r.mueven.push(id);
    salen.set(donde, (salen.get(donde) ?? 0) + 1);
    const a = porId.get(id)!;
    if (alquilados.has(a.potreroId)) {
      ctx ??= contexto(animals, datos.events, datos.movimientos ?? []);
      const x = entradaAlSalir(a, destino.id, b.fecha, datos.potreros, ctx);
      if (x) r.entradas.push({ animalId: id, potreroId: x.potrero.id, fecha: x.fecha });
    }
    if (cs?.some((e) => e.fecha > b.fecha)) r.posteriores++;
  }
  r.salen = [...salen].map(([potreroId, n]) => ({ potreroId, n })).sort((x, y) => y.n - x.n);
  const tocados = new Set<string>(r.salen.map((x) => x.potreroId ?? "").filter(Boolean));
  if (destino.id && r.mueven.length) tocados.add(destino.id);
  const conPago = new Set(
    datos.pagos.filter((pg) => pg.periodoHasta > b.fecha).map((pg) => pg.potreroId),
  );
  r.pagados = [...tocados].filter((id) => conPago.has(id));
  const d = destino.potrero;
  if (d?.tipo === "alquilado") {
    if (b.fecha < d.desde) r.fueraDeRango = "antes";
    else if (d.hasta && b.fecha > d.hasta) r.fueraDeRango = "despues";
  }
  return r;
}

/** Un «Cambio de potrero» por cada animal que cambia; lanza si no queda ninguno. */
function armarCambio(
  b: BorradorLote,
  animals: Animal[],
  ahora: number,
  nuevoId: () => string,
  datos: DatosCambio | undefined,
): UltimoLote {
  if (!datos) throw new Error("cambio de potrero sin datos");
  const r = revisarCambio(b, animals, datos, ahora, nuevoId);
  if (!r) throw new Error("registro en grupo con errores");
  if (!r.mueven.length) throw new Error("registro en grupo sin animales");
  const porId = new Map(animals.map((a) => [a.id, a]));
  const detalle = b.detalle.trim(),
    potrerosAntes: Record<string, string> = {};
  const eventos = r.mueven.map((id): Evento => {
    potrerosAntes[id] = porId.get(id)!.potreroId;
    return {
      id: claveDe(b, id, nuevoId).ev,
      animalId: id,
      tipo: CAMBIO,
      fecha: b.fecha,
      detalle,
      peso: "",
      potreroId: r.destino.id,
      creado: ahora,
    };
  });
  const entradas = r.entradas.map((x) => {
    const k = claveDe(b, x.animalId, nuevoId);
    k.ent ??= nuevoId();
    return eventoEntrada(x.animalId, x, k.ent, ahora);
  });
  return {
    creado: ahora,
    tipo: CAMBIO,
    fecha: b.fecha,
    eventos,
    recordatorios: [],
    potrerosAntes,
    potrero: r.destino.guardar,
    ...(entradas.length ? { entradas } : {}),
  };
}
