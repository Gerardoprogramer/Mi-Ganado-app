// Potreros como tabla propia (versión 4 de la base, respaldo v3). Antes eran texto en cada animal y
// en cada "Cambio de potrero". Aquí está lo que pasa ese texto a potreros, sin tocar la base: lo usan
// la migración v4, la lectura de respaldos v1 y v2, Combinar al restaurar y los formularios.
import { norm, uid } from "../lib/text";
import type {
  Animal,
  AnimalConTexto,
  Evento,
  EventoConTexto,
  Potrero,
  PotreroSinArchivo,
} from "./types";

/** cyrb53: hash de 53 bits, sin dependencias. Solo para dar un id estable a un nombre. */
function cyrb53(s: string) {
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
/**
 * Id de un potrero que viene del texto de antes: siempre el mismo para el mismo nombre. Así dos
 * celulares que migraron por separado dan el mismo id a «La Loma», y Combinar no lo repite.
 * Lleva "-", que `uid()` nunca usa: no choca con los potreros creados después.
 */
export const idDeNombre = (nombre: string) => "pt-" + cyrb53(nombre).toString(36);

/** Texto del potrero de antes, ya limpio: sin espacios al principio ni al final. */
const nombreDeTexto = (v: unknown) =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";

/**
 * Junta los potreros de un texto. Cada nombre distinto (después de quitar los espacios de los bordes)
 * es un potrero «propio». No une nombres que solo cambian en mayúsculas o tildes: eso lo decide el
 * usuario con «Unir potreros». Un texto vacío no crea potrero.
 * `creado` del potrero: el más viejo de las filas que lo usan (0 si ninguna lo trae).
 */
export class PotrerosDeTexto {
  private porNombre = new Map<string, PotreroSinArchivo>();
  private ids = new Set<string>();
  /** `idDe`: cómo se calcula el id de un nombre (las pruebas fuerzan un choque de hash). */
  constructor(private idDe = idDeNombre) {}
  /** Id del potrero para este texto, o "" si está vacío. */
  id(texto: unknown, creado: unknown): string {
    const nombre = nombreDeTexto(texto);
    if (!nombre) return "";
    const c = typeof creado === "number" && Number.isFinite(creado) && creado >= 0 ? creado : null;
    let p = this.porNombre.get(nombre);
    if (!p) {
      const base = this.idDe(nombre);
      let id = base;
      // Dos nombres con el mismo hash (casi imposible): el segundo lleva un número.
      for (let n = 2; this.ids.has(id); n++) id = base + "-" + n;
      this.ids.add(id);
      p = { id, creado: c ?? Infinity, nombre, tipo: "propio" };
      this.porNombre.set(nombre, p);
    } else if (c !== null && c < p.creado) p.creado = c;
    return p.id;
  }
  /** Los potreros, en el orden en que aparecieron. */
  potreros(): PotreroSinArchivo[] {
    return [...this.porNombre.values()].map((p) => ({
      ...p,
      creado: Number.isFinite(p.creado) ? p.creado : 0,
    }));
  }
}

/**
 * Copia de la fila con `potrero` cambiado por `potreroId`, en el mismo lugar: el orden de los campos
 * se ve en el respaldo. Object.fromEntries define cada campo (un "__proto__" queda como dato, no
 * cambia el prototipo).
 */
export function conPotreroId(fila: object, id: string): Record<string, unknown> {
  const campos = Object.entries(fila);
  const i = campos.findIndex(([k]) => k === "potrero");
  if (i < 0) campos.push(["potreroId", id]);
  else campos[i] = ["potreroId", id];
  return Object.fromEntries(campos);
}

/** Animales y registros con el potrero como texto (respaldos v1 y v2) a la forma de ahora. */
export function desdeTexto(animals: AnimalConTexto[], events: EventoConTexto[]) {
  const t = new PotrerosDeTexto();
  const a = animals.map((x) => conPotreroId(x, t.id(x.potrero, x.creado)) as unknown as Animal);
  const e = events.map((x) => conPotreroId(x, t.id(x.potrero, x.creado)) as unknown as Evento);
  return { potreros: t.potreros(), animals: a, events: e };
}

/**
 * Combinar al restaurar: los potreros del archivo con los del celular.
 * - Mismo id: el del archivo reemplaza al del celular (como el resto de las tablas).
 * - Otro id pero el mismo nombre exacto que uno que ya queda: se usa ese y no se crea otro igual
 *   (dos celulares que crearon «Norte» por separado).
 * - Lo demás se agrega.
 * Devuelve los potreros que hay que guardar, los animales y registros del archivo con los ids ya
 * cambiados, y `cambio` (id del archivo → id del celular) para los pagos de alquiler (combinarPagos).
 */
export function combinarPotreros(
  existentes: Potrero[],
  r: { potreros: Potrero[]; animals: Animal[]; events: Evento[] },
) {
  const final = new Map(existentes.map((p) => [p.id, p]));
  const guardar: Potrero[] = [];
  const cambio = new Map<string, string>();
  for (const p of r.potreros)
    if (final.has(p.id)) {
      final.set(p.id, p);
      guardar.push(p);
    }
  for (const p of r.potreros) {
    if (final.has(p.id) && guardar.includes(p)) continue;
    const igual = [...final.values()].find((x) => x.nombre === p.nombre);
    if (igual) cambio.set(p.id, igual.id);
    else {
      final.set(p.id, p);
      guardar.push(p);
    }
  }
  const nuevoId = (id: string) => cambio.get(id) ?? id;
  return {
    potreros: guardar,
    cambio,
    animals: r.animals.map((a) =>
      cambio.has(a.potreroId) ? { ...a, potreroId: nuevoId(a.potreroId) } : a,
    ),
    events: r.events.map((e) =>
      cambio.has(e.potreroId) ? { ...e, potreroId: nuevoId(e.potreroId) } : e,
    ),
  };
}

/**
 * El potrero que el usuario escribió en un formulario. Sin espacios en los bordes; vacío es «sin potrero».
 * Primero el de nombre exacto; si no hay, uno que solo cambie en mayúsculas o tildes (para no crear
 * «la loma» al lado de «La Loma»); si no, uno nuevo, que `nuevo` trae para guardarlo junto con lo demás.
 * Si el que se encontró está archivado, vuelve a usarse: `nuevo` lo trae sin archivar.
 */
export function resolverPotrero(
  texto: string,
  potreros: Potrero[],
  ahora = Date.now(),
): { id: string; nuevo: Potrero | null } {
  const nombre = texto.trim();
  if (!nombre) return { id: "", nuevo: null };
  const usar = (p: Potrero) => ({
    id: p.id,
    nuevo: p.archivado ? { ...p, archivado: false } : null,
  });
  const exacto = potreros.find((p) => p.nombre === nombre);
  if (exacto) return usar(exacto);
  const k = norm(nombre);
  const parecido = potreros
    .filter((p) => norm(p.nombre) === k)
    .sort((a, b) => a.creado - b.creado || a.id.localeCompare(b.id))[0];
  if (parecido) return usar(parecido);
  const nuevo: Potrero = { id: uid(), creado: ahora, nombre, tipo: "propio", archivado: false };
  return { id: nuevo.id, nuevo };
}

/** Potreros ordenados por nombre como los lee una persona: «Potrero 2» antes que «Potrero 10». */
export const ordenarPotreros = (ps: Potrero[]) =>
  [...ps].sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
