import { db, put, enTransaccion } from "./idb";
import { S } from "../state";
import { byId } from "../model/queries";
import { uid } from "../lib/text";
import { today } from "../lib/dates";
import { resolverPotrero } from "../model/potreros";
import type {
  Animal,
  Categoria,
  Evento,
  FotoProcesada,
  Movimiento,
  PagoAlquiler,
  Potrero,
  Recordatorio,
  UltimoLote,
  Venta,
} from "../model/types";
import { esUltimoLote, mismaFila, revisarLote } from "../model/lote";
import {
  ALQUILER_MIN,
  CAT_ALQUILER,
  contexto,
  entradaAlSalir,
  esAlquilado,
  gastoDeAlquiler,
  problemaDePago,
  TARIFA_MAX,
} from "../model/alquiler";
import { categoriaDe, MONTO_MAX, nombreCategoriaUsado, PREFIJO_FIJA } from "../model/cuentas";
import {
  idCompra,
  idIngresoVenta,
  ingresoDeVenta,
  montoLinea,
  PESO_MAX,
  ventaDe,
} from "../model/ventas";

/** Foto ya procesada (completa y miniatura), lista para guardar. */
export type FotoNueva = FotoProcesada & { fecha: string; nota?: string };
/** Filas de `photos` y `full` (mismo id) para fotos nuevas de un animal. */
export function filasFotos(animalId: string, fotos: FotoNueva[]) {
  return fotos.map((f) => {
    const id = uid();
    return {
      foto: {
        id,
        animalId,
        fecha: f.fecha,
        nota: f.nota || "",
        thumb: f.thumb,
        creado: Date.now(),
      },
      full: { id, blob: f.full },
    };
  });
}
/**
 * Lo que se guarda junto con el animal: un potrero nuevo escrito en el formulario y su «Cambio de
 * potrero», y el precio de compra (el gasto `compra_<id>`; `borrarCompra` lo quita).
 */
export interface ExtrasAnimal {
  potrero?: Potrero | null;
  evento?: Evento | null;
  /** La entrada anotada al salir (`entradaDe`), si el cambio de potrero saca al animal de un alquilado sin entrada. */
  entrada?: Evento | null;
  compra?: Movimiento | null;
  borrarCompra?: boolean;
}
/** El animal está en una venta: su estado no se cambia a mano y no se borra (primero se borra la venta). */
export class AnimalEnVenta extends Error {
  override name = "AnimalEnVenta";
}
/**
 * Guarda un animal (nuevo o editado) con sus fotos nuevas, y el potrero y el cambio de potrero si hay,
 * en una sola transacción: si algo falla, no queda nada y se puede volver a intentar sin duplicar.
 * Si no tiene portada, la primera foto nueva pasa a serlo. Devuelve el animal tal como quedó guardado.
 */
export async function guardarAnimal(a: Animal, fotos: FotoNueva[] = [], extras: ExtrasAnimal = {}) {
  const filas = filasFotos(a.id, fotos);
  const guardado: Animal = { ...a, portadaId: a.portadaId ?? filas[0]?.foto.id ?? null };
  const v = ventaDe(a.id, S.ventas);
  if (v && (a.estado !== "vendido" || a.estadoFecha !== v.fecha)) throw new AnimalEnVenta(a.id);
  const c = extras.compra;
  if (
    c &&
    (c.id !== idCompra(a.id) ||
      c.animalId !== a.id ||
      c.origen !== "compra" ||
      !Number.isSafeInteger(c.monto) ||
      c.monto < 1 ||
      c.monto > MONTO_MAX)
  )
    throw new Error("gasto de compra inválido");
  await enTransaccion(["animals", "photos", "full", "potreros", "events", "movimientos"], (w) => {
    if (extras.potrero) w.put("potreros", extras.potrero);
    if (extras.evento) w.put("events", extras.evento);
    if (extras.entrada) w.put("events", extras.entrada);
    if (c) w.put("movimientos", c);
    else if (extras.borrarCompra) w.del("movimientos", idCompra(a.id));
    w.put("animals", guardado);
    for (const f of filas) {
      w.put("photos", f.foto);
      w.put("full", f.full);
    }
  });
  return guardado;
}

export const CAMBIO_POTRERO = "Cambio de potrero";

/**
 * Potrero del animal al guardar el formulario. `texto` es lo que se escribió en «Potrero actual».
 * Si el potrero cambió (nuevo animal con potrero, o uno distinto al que tenía), se registra un
 * «Cambio de potrero» con fecha de hoy: así el historial dice desde cuándo está ahí (lo necesitan
 * los alquileres). Si se dejó vacío y antes tenía uno, el cambio es a «Sin potrero» (potreroId ""): así
 * el animal deja de contar en ese potrero. Si no cambió, o era nuevo sin potrero, no se registra nada.
 * Con el cambio nuevo manda el historial, como siempre: si ya había un cambio con fecha futura, ese sigue siendo el potrero.
 */
export function potreroAlGuardar(
  a: Animal,
  antes: Animal | null | undefined,
  texto: string,
  potreros: Potrero[],
  events: Evento[],
  hoy = today(),
  ahora = Date.now(),
): { potreroId: string } & Required<Pick<ExtrasAnimal, "potrero" | "evento">> {
  const r = resolverPotrero(texto, potreros, ahora);
  if (r.id === (antes?.potreroId ?? "")) return { potreroId: r.id, potrero: r.nuevo, evento: null };
  const evento: Evento = {
    id: uid(),
    animalId: a.id,
    tipo: CAMBIO_POTRERO,
    fecha: hoy,
    detalle: "",
    peso: "",
    potreroId: r.id,
    creado: ahora,
  };
  const segun = potreroSegunHistorial(a.id, [...events, evento]);
  return { potreroId: segun ?? r.id, potrero: r.nuevo, evento };
}

/**
 * La entrada que hay que anotar si el animal sale con un «Cambio de potrero» nuevo hacia `destinoId`
 * con fecha `fecha` (formulario y hoja de registro), con los datos de S: la misma que se muestra antes
 * de guardar. Null si no hace falta (ver `entradaAlSalir`).
 */
export function entradaDe(a: Animal | null | undefined, destinoId: string, fecha: string) {
  if (!a) return null;
  const evs = S.events.filter((e) => e.animalId === a.id);
  return entradaAlSalir(a, destinoId, fecha, S.potreros, contexto([a], evs, S.movimientos));
}

/**
 * Borra un animal con sus fotos (miniatura y completa), registros, recordatorios y su precio de
 * compra (`compra_<id>`), en una sola transacción. Si está en una venta, falla con AnimalEnVenta y
 * no cambia nada: primero se borra la venta. Los demás gastos e ingresos no se tocan.
 */
export function borrarAnimal(aid: string) {
  return new Promise<void>((res, rej) => {
    // Lo que se borra se busca en la base (índice animalId) dentro de la misma transacción, no en S:
    // así no queda nada huérfano aunque la copia en memoria esté desactualizada.
    const tx = db!.transaction(
      ["photos", "full", "events", "reminders", "animals", "ventas", "movimientos"],
      "readwrite",
    );
    let motivo: unknown = null;
    tx.oncomplete = () => res();
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      motivo = e;
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    const v = tx.objectStore("ventas").openCursor();
    v.onsuccess = () => {
      const cur = v.result;
      if (!cur) return;
      if (ventaDe(aid, [cur.value as Venta])) return fallo(new AnimalEnVenta(aid));
      cur.continue();
    };
    for (const n of ["photos", "events", "reminders"] as const) {
      const r = tx.objectStore(n).index("animalId").getAllKeys(aid);
      r.onsuccess = () => {
        try {
          for (const k of r.result) {
            tx.objectStore(n).delete(k);
            if (n === "photos") tx.objectStore("full").delete(k);
          }
        } catch (e) {
          fallo(e);
        }
      };
    }
    try {
      tx.objectStore("movimientos").delete(idCompra(aid));
      tx.objectStore("animals").delete(aid);
    } catch (e) {
      fallo(e);
    }
  });
}
/** Vacía todas las tablas, incluida `meta`, en una sola transacción. */
const TODAS = [
  "animals",
  "photos",
  "full",
  "events",
  "reminders",
  "potreros",
  "categorias",
  "movimientos",
  "ventas",
  "pagosAlquiler",
  "meta",
] as const;
export function borrarTodo() {
  return enTransaccion([...TODAS], (w) => {
    for (const n of TODAS) w.clear(n);
  });
}
/** ¿El registro (antes o después de editarlo) es un cambio de potrero? */
export const esCambioPotrero = (...tipos: (string | undefined)[]) => tipos.includes(CAMBIO_POTRERO);
/**
 * Pone en el animal el potrero del "Cambio de potrero" más reciente de su historial
 * (por fecha y, si empatan, por hora de creación; un cambio sin potrero es «Sin potrero»). Usa
 * `S.events`, así que hay que llamarla con S ya actualizado. Si no queda ningún cambio, deja el
 * potrero como está: el valor anterior a los cambios no se guarda en ningún lado.
 */
export async function sincronizarPotrero(animalId: string) {
  const a = byId(animalId),
    p = potreroSegunHistorial(animalId, S.events);
  if (a && p !== null && a.potreroId !== p) {
    a.potreroId = p;
    await put("animals", a);
  }
}
/**
 * Id del potrero del "Cambio de potrero" más reciente de `events` para el animal (por fecha y hora de
 * creación; "" si ese cambio es a «Sin potrero»), o null si no hay ninguno.
 */
export function potreroSegunHistorial(animalId: string, events: Evento[]) {
  const ultimo = events
    .filter((e) => e.animalId === animalId && e.tipo === CAMBIO_POTRERO)
    .sort((x, y) => y.fecha.localeCompare(x.fecha) || y.creado - x.creado)[0];
  return ultimo ? ultimo.potreroId : null;
}
/** Copia del animal con el potrero que dice `events`, o null si no hay que cambiarlo. */
function conPotrero(animalId: string, events: Evento[]): Animal | null {
  const a = byId(animalId),
    p = potreroSegunHistorial(animalId, events);
  return a && p !== null && a.potreroId !== p ? { ...a, potreroId: p } : null;
}

// Cada acción del usuario es una sola transacción: si se corta a mitad, no queda nada a medias.
// Después de cada una hay que recargar S (loadAll), porque estas funciones no lo tocan.

/** El animal ya no está en la base (se borró mientras se preparaban sus fotos). */
export class AnimalNoEsta extends Error {
  override name = "AnimalNoEsta";
}
/**
 * Agrega fotos a un animal; si no tenía portada, la primera nueva pasa a serlo. Devuelve los ids nuevos.
 * El animal se lee dentro de la misma transacción, no de memoria: preparar las fotos tarda, y en ese
 * rato el animal pudo editarse (no se pisa la edición) o borrarse (falla con AnimalNoEsta y no lo revive).
 */
export function agregarFotos(animalId: string, fotos: FotoNueva[]) {
  return new Promise<string[]>((res, rej) => {
    const filas = filasFotos(animalId, fotos);
    const tx = db!.transaction(["animals", "photos", "full"], "readwrite");
    let motivo: unknown = null;
    tx.oncomplete = () => res(filas.map((f) => f.foto.id));
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      motivo = e;
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    const g = tx.objectStore("animals").get(animalId);
    g.onsuccess = () => {
      try {
        const a = g.result as Animal | undefined;
        if (!a) return fallo(new AnimalNoEsta());
        for (const f of filas) {
          tx.objectStore("photos").put(f.foto);
          tx.objectStore("full").put(f.full);
        }
        if (!a.portadaId && filas.length)
          tx.objectStore("animals").put({ ...a, portadaId: filas[0].foto.id });
      } catch (e) {
        fallo(e);
      }
    };
  });
}
/** Borra una foto (miniatura y completa) y, si era la portada, la quita del animal. */
export function borrarFoto(a: Animal, fotoId: string) {
  const sinPortada = a.portadaId === fotoId ? { ...a, portadaId: null } : null;
  return enTransaccion(["photos", "full", "animals"], (w) => {
    w.del("photos", fotoId);
    w.del("full", fotoId);
    if (sinPortada) w.put("animals", sinPortada);
  });
}
/**
 * Guarda un registro (nuevo o editado), el recordatorio de "repetir" si hay, el potrero nuevo que se
 * escribió en el registro, y el potrero del animal si cambia por un "Cambio de potrero" (antes o después de editar).
 * `entrada`: la entrada anotada al salir (`entradaDe`), solo con un cambio nuevo; va en la misma transacción.
 */
export function guardarRegistro(
  rec: Evento,
  rem: Recordatorio | null,
  tipoAnterior?: string,
  potreroNuevo?: Potrero | null,
  entrada?: Evento | null,
) {
  const nuevos = entrada ? [rec, entrada] : [rec];
  const a = esCambioPotrero(rec.tipo, tipoAnterior)
    ? conPotrero(rec.animalId, [...S.events.filter((e) => e.id !== rec.id), ...nuevos])
    : null;
  return enTransaccion(["events", "reminders", "animals", "potreros"], (w) => {
    if (potreroNuevo) w.put("potreros", potreroNuevo);
    for (const e of nuevos) w.put("events", e);
    if (rem) w.put("reminders", rem);
    if (a) w.put("animals", a);
  });
}
/** Borra un registro y, si era un cambio de potrero, deja el potrero del cambio anterior. */
export function borrarRegistro(ev: Evento) {
  const a = esCambioPotrero(ev.tipo)
    ? conPotrero(
        ev.animalId,
        S.events.filter((e) => e.id !== ev.id),
      )
    : null;
  return enTransaccion(["events", "animals"], (w) => {
    w.del("events", ev.id);
    if (a) w.put("animals", a);
  });
}

// Potreros: renombrar es un solo cambio (animales y registros los apuntan por id).

/** Ya hay otro potrero con ese nombre exacto. */
export class PotreroRepetido extends Error {
  override name = "PotreroRepetido";
}
/** El potrero todavía lo usan animales o registros: no se puede borrar (sí unir con otro). */
export class PotreroEnUso extends Error {
  override name = "PotreroEnUso";
}
/** El potrero tiene pagos de alquiler: no se borra, no se une con otro ni vuelve a ser propio (sí se archiva). */
export class PotreroConPagos extends Error {
  override name = "PotreroConPagos";
}
/** Tiene animales en finca: no se archiva. */
export class PotreroConAnimales extends Error {
  override name = "PotreroConAnimales";
}
const fechaAlquilerBuena = (f: string) => /^\d{4}-\d{2}-\d{2}$/.test(f) && f >= ALQUILER_MIN;
/** Revisa los datos de un alquiler como el respaldo; si no, lanza. */
export function revisarAlquiler(p: Potrero) {
  if (!esAlquilado(p)) return;
  const bien =
    Number.isSafeInteger(p.tarifa) &&
    p.tarifa >= 1 &&
    p.tarifa <= TARIFA_MAX &&
    Number.isSafeInteger(p.diaPago) &&
    p.diaPago >= 1 &&
    p.diaPago <= 31 &&
    (p.modo === "presentes" || p.modo === "prorrateo") &&
    fechaAlquilerBuena(p.desde) &&
    (p.hasta === "" || (fechaAlquilerBuena(p.hasta) && p.hasta >= p.desde)) &&
    (p.alDiaHasta === "" || fechaAlquilerBuena(p.alDiaHasta));
  if (!bien) throw new Error("alquiler inválido");
}
/**
 * Guarda un potrero nuevo o cambiado: nombre (sin espacios en los bordes, sin repetir uno exacto),
 * propio o alquilado con sus datos, archivado. Un potrero con pagos no vuelve a ser propio
 * (PotreroConPagos) y uno con animales en finca no se archiva (PotreroConAnimales).
 */
export function guardarPotrero(p: Potrero) {
  const nombre = p.nombre.trim();
  if (!nombre) return Promise.reject(new Error("potrero sin nombre"));
  if (S.potreros.some((x) => x.id !== p.id && x.nombre === nombre))
    return Promise.reject(new PotreroRepetido(nombre));
  try {
    revisarAlquiler(p);
  } catch (e) {
    return Promise.reject(e);
  }
  if (!esAlquilado(p) && S.pagosAlquiler.some((x) => x.potreroId === p.id))
    return Promise.reject(new PotreroConPagos(p.id));
  const antes = S.potreros.find((x) => x.id === p.id);
  if (
    p.archivado &&
    !antes?.archivado &&
    S.animals.some((a) => a.potreroId === p.id && a.estado === "finca")
  )
    return Promise.reject(new PotreroConAnimales(p.id));
  return put("potreros", { ...p, nombre });
}
/**
 * Recorre animales y registros dentro de `tx` y, a los que apuntan a `origen`, les pone `destino`
 * (o, con destino null, solo los cuenta). Llama a `listo` con cuántos encontró, dentro de la misma transacción.
 */
function recorrerUsos(
  tx: IDBTransaction,
  origen: string,
  destino: string | null,
  listo: (animales: number, registros: number) => void,
) {
  const n = { animals: 0, events: 0 };
  const pasar = (t: "animals" | "events", luego: () => void) => {
    const c = tx.objectStore(t).openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (!cur) return luego();
      const f = cur.value as Animal | Evento;
      if (f.potreroId === origen) {
        n[t]++;
        if (destino !== null) cur.update({ ...f, potreroId: destino });
      }
      cur.continue();
    };
  };
  pasar("animals", () => pasar("events", () => listo(n.animals, n.events)));
}
/** Corre `fn` en una transacción sobre animales, registros, potreros y pagos; si lanza, se cancela entera. */
function enTxPotreros(fn: (tx: IDBTransaction, fallo: (e: unknown) => void) => void) {
  return new Promise<void>((res, rej) => {
    const tx = db!.transaction(["animals", "events", "potreros", "pagosAlquiler"], "readwrite");
    let motivo: unknown = null;
    tx.oncomplete = () => res();
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      motivo = e;
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    try {
      fn(tx, fallo);
    } catch (e) {
      fallo(e);
    }
  });
}
/** Llama a `listo` dentro de `tx` si el potrero no tiene pagos de alquiler; si tiene, falla con PotreroConPagos. */
function sinPagos(tx: IDBTransaction, id: string, fallo: (e: unknown) => void, listo: () => void) {
  const c = tx.objectStore("pagosAlquiler").openCursor();
  c.onsuccess = () => {
    const cur = c.result;
    if (!cur) return listo();
    if ((cur.value as PagoAlquiler).potreroId === id) return fallo(new PotreroConPagos(id));
    cur.continue();
  };
}
/**
 * Une dos potreros: los animales y registros de `origen` pasan a `destino` y `origen` desaparece.
 * Todo en una sola transacción, buscando en la base (no en S): no queda nadie apuntando al que se borró.
 * Si `origen` tiene pagos de alquiler, falla con PotreroConPagos y no cambia nada.
 */
export function unirPotreros(origen: string, destino: string) {
  if (origen === destino) return Promise.reject(new Error("es el mismo potrero"));
  return enTxPotreros((tx, fallo) => {
    const g = tx.objectStore("potreros").get(destino);
    g.onsuccess = () => {
      if (!g.result) return fallo(new Error("el potrero de destino no existe"));
      sinPagos(tx, origen, fallo, () =>
        recorrerUsos(tx, origen, destino, () => {
          tx.objectStore("potreros").delete(origen);
        }),
      );
    };
  });
}
/**
 * Borra un potrero que nadie usa. Si algún animal o registro lo apunta, falla con PotreroEnUso; si
 * tiene pagos de alquiler, con PotreroConPagos. En los dos casos no cambia nada.
 */
export function borrarPotrero(id: string) {
  return enTxPotreros((tx, fallo) => {
    sinPagos(tx, id, fallo, () =>
      recorrerUsos(tx, id, null, (animales, registros) => {
        if (animales || registros) return fallo(new PotreroEnUso(animales + " / " + registros));
        tx.objectStore("potreros").delete(id);
      }),
    );
  });
}

// Alquiler: pagar, cambiar y borrar un pago son una sola transacción cada una (pago y gasto).

/** Ese período ya está pagado. */
export class PagoRepetido extends Error {
  override name = "PagoRepetido";
}
/** Revisa un pago como lo exige el respaldo; si no, lanza. */
function revisarPago(pg: PagoAlquiler) {
  const mal = problemaDePago(pg);
  if (mal) throw new Error("pago inválido: " + mal);
  if (!Number.isSafeInteger(pg.monto) || pg.monto < 1 || pg.monto > MONTO_MAX)
    throw new Error("monto inválido: " + pg.monto);
  if (!esAlquilado(S.potreros.find((p) => p.id === pg.potreroId)))
    throw new Error("el potrero no es alquilado");
}
/**
 * Marca pagado un período: el pago (con la foto del cálculo) y su gasto «Alquiler de potrero», en una
 * sola transacción. Si ese período ya tiene pago (otra ventana, un doble toque), falla con PagoRepetido
 * y no cambia nada.
 */
export function pagarAlquiler(pg: PagoAlquiler) {
  return new Promise<void>((res, rej) => {
    try {
      revisarPago(pg);
    } catch (e) {
      rej(e);
      return;
    }
    const tx = db!.transaction(["pagosAlquiler", "movimientos"], "readwrite");
    let motivo: unknown = null;
    tx.oncomplete = () => res();
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const g = tx.objectStore("pagosAlquiler").get(pg.id);
    g.onsuccess = () => {
      try {
        if (g.result) {
          motivo = new PagoRepetido(pg.id);
          tx.abort();
          return;
        }
        tx.objectStore("pagosAlquiler").put(pg);
        tx.objectStore("movimientos").put(gastoDeAlquiler(pg));
      } catch (e) {
        motivo = e;
        try {
          tx.abort();
        } catch {
          /* ya terminó */
        }
      }
    };
  });
}
/** Cambia lo pagado de un período (monto, fecha y detalle del gasto): pago y gasto juntos. */
export function cambiarPagoAlquiler(pg: PagoAlquiler, m: Movimiento) {
  try {
    revisarPago(pg);
  } catch (e) {
    return Promise.reject(e);
  }
  const g = gastoDeAlquiler(pg, m.detalle);
  if (m.id !== g.id || m.categoriaId !== CAT_ALQUILER)
    return Promise.reject(new Error("no es el gasto del pago"));
  return enTransaccion(["pagosAlquiler", "movimientos"], (w) => {
    w.put("pagosAlquiler", pg);
    w.put("movimientos", g);
  });
}
/** Borra un pago de alquiler y su gasto: el período vuelve a estar pendiente. */
export const borrarPagoAlquiler = (pg: PagoAlquiler) =>
  enTransaccion(["pagosAlquiler", "movimientos"], (w) => {
    w.del("pagosAlquiler", pg.id);
    w.del("movimientos", pg.movimientoId);
  });

// Cuentas: movimientos (gastos e ingresos) y categorías propias.

/**
 * Guarda un gasto o un ingreso. Lo mismo que exige el respaldo: monto entero de 1 a 100 000 000 000
 * y una categoría que existe, del mismo tipo. Así nada que no se pueda restaurar llega a la base.
 */
export function guardarMovimiento(m: Movimiento) {
  if (!Number.isSafeInteger(m.monto) || m.monto < 1 || m.monto > MONTO_MAX)
    return Promise.reject(new Error("monto inválido: " + m.monto));
  const c = categoriaDe(m.categoriaId, S.categorias);
  // Las automáticas (Venta de animales) solo las pone la app: el respaldo las rechaza a mano.
  if (c?.tipo !== m.tipo || (c as { automatica?: boolean }).automatica)
    return Promise.reject(new Error("categoría inválida: " + m.categoriaId));
  if (m.origen !== "manual" || m.animalId || m.refId)
    return Promise.reject(new Error("por ahora solo movimientos anotados a mano"));
  return put("movimientos", m);
}
/** Borra un movimiento. */
export const borrarMovimiento = (id: string) =>
  enTransaccion(["movimientos"], (w) => w.del("movimientos", id));

/** Ya hay otra categoría del mismo tipo con ese nombre (mayúsculas y tildes no cuentan, y las fijas también valen). */
export class CategoriaRepetida extends Error {
  override name = "CategoriaRepetida";
}
/** La categoría tiene movimientos: no se puede borrar (sí archivar). */
export class CategoriaEnUso extends Error {
  override name = "CategoriaEnUso";
}
/** Guarda una categoría propia nueva, con otro nombre o archivada. Nunca una fija. */
export function guardarCategoria(c: Categoria) {
  const nombre = c.nombre.trim();
  if (!nombre) return Promise.reject(new Error("categoría sin nombre"));
  if (c.id.startsWith(PREFIJO_FIJA)) return Promise.reject(new Error("las fijas no se cambian"));
  if (nombreCategoriaUsado(nombre, c.tipo, S.categorias, c.id))
    return Promise.reject(new CategoriaRepetida(nombre));
  return put("categorias", { ...c, nombre });
}
/**
 * Borra una categoría propia que ningún movimiento usa. Lo busca en la base dentro de la misma
 * transacción: si alguno la usa, falla con CategoriaEnUso y no cambia nada.
 */
export function borrarCategoria(id: string) {
  return new Promise<void>((res, rej) => {
    const tx = db!.transaction(["movimientos", "categorias"], "readwrite");
    let motivo: unknown = null;
    tx.oncomplete = () => res();
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const c = tx.objectStore("movimientos").openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (cur) {
        if ((cur.value as Movimiento).categoriaId === id) {
          motivo = new CategoriaEnUso(id);
          tx.abort();
          return;
        }
        cur.continue();
        return;
      }
      tx.objectStore("categorias").delete(id);
    };
  });
}

// Ventas: guardar y borrar son una sola transacción cada una (venta, animales e ingreso).

/** Un animal de la venta ya no está en la finca (se vendió, murió o se borró mientras se armaba). */
export class AnimalNoDisponible extends Error {
  override name = "AnimalNoDisponible";
  constructor(readonly animalId: string) {
    super("animal no disponible: " + animalId);
  }
}
/** Revisa que la venta cuadre como la exige el respaldo; si no, lanza (nada que no se pueda restaurar llega a la base). */
export function revisarVenta(v: Venta) {
  const mal = (que: string) => {
    throw new Error("venta inválida: " + que);
  };
  if (!v.lineas.length) mal("sin animales");
  if (v.movimientoId !== idIngresoVenta(v.id)) mal("movimientoId");
  if (new Set(v.lineas.map((l) => l.animalId)).size !== v.lineas.length) mal("animal repetido");
  for (const l of v.lineas) {
    if (!Number.isSafeInteger(l.pesoDecimas) || l.pesoDecimas < 1 || l.pesoDecimas > PESO_MAX)
      mal("peso");
    if (!Number.isSafeInteger(l.precioKilo) || l.precioKilo < 1 || l.precioKilo > MONTO_MAX)
      mal("precio");
    if (l.monto !== montoLinea(l.pesoDecimas, l.precioKilo) || l.monto < 1 || l.monto > MONTO_MAX)
      mal("monto");
  }
  if (v.total !== v.lineas.reduce((n, l) => n + l.monto, 0) || v.total > MONTO_MAX) mal("total");
}
/**
 * Guarda una venta nueva en una sola transacción: la venta con sus animales, cada animal vendido con
 * la fecha de la venta (detalle: el comprador) y el ingreso «Venta de animales». Los animales se leen
 * en la base, dentro de la misma transacción: si alguno ya no está en finca o ya está en otra venta,
 * falla con AnimalNoDisponible y no cambia nada.
 */
export function guardarVenta(v: Venta) {
  return new Promise<void>((res, rej) => {
    try {
      revisarVenta(v);
    } catch (e) {
      rej(e);
      return;
    }
    const tx = db!.transaction(["ventas", "animals", "movimientos"], "readwrite");
    let motivo: unknown = null;
    tx.oncomplete = () => res();
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      motivo = e;
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    const otras = tx.objectStore("ventas").getAll();
    otras.onsuccess = () => {
      const vs = (otras.result as Venta[]).filter((x) => x.id !== v.id);
      for (const l of v.lineas) {
        if (ventaDe(l.animalId, vs)) return fallo(new AnimalNoDisponible(l.animalId));
        const g = tx.objectStore("animals").get(l.animalId);
        g.onsuccess = () => {
          try {
            const a = g.result as Animal | undefined;
            if (!a || a.estado !== "finca") return fallo(new AnimalNoDisponible(l.animalId));
            tx.objectStore("animals").put({
              ...a,
              estado: "vendido",
              estadoFecha: v.fecha,
              estadoNota: v.comprador,
            });
          } catch (e) {
            fallo(e);
          }
        };
      }
      try {
        tx.objectStore("ventas").put(v);
        tx.objectStore("movimientos").put(ingresoDeVenta(v));
      } catch (e) {
        fallo(e);
      }
    };
  });
}
/**
 * Borra una venta en una sola transacción: sus animales vuelven a la finca (sin fecha ni detalle de
 * salida) y se borra su ingreso. Un animal que ya no existe se salta.
 */
export function borrarVenta(id: string) {
  return new Promise<void>((res, rej) => {
    const tx = db!.transaction(["ventas", "animals", "movimientos"], "readwrite");
    let motivo: unknown = null;
    tx.oncomplete = () => res();
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      motivo = e;
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    const g = tx.objectStore("ventas").get(id);
    g.onsuccess = () => {
      const v = g.result as Venta | undefined;
      if (!v) return fallo(new Error("la venta no existe"));
      for (const l of v.lineas) {
        const ga = tx.objectStore("animals").get(l.animalId);
        ga.onsuccess = () => {
          try {
            const a = ga.result as Animal | undefined;
            if (a)
              tx.objectStore("animals").put({
                ...a,
                estado: "finca",
                estadoFecha: "",
                estadoNota: "",
              });
          } catch (e) {
            fallo(e);
          }
        };
      }
      try {
        tx.objectStore("movimientos").delete(v.movimientoId);
        tx.objectStore("ventas").delete(id);
      } catch (e) {
        fallo(e);
      }
    };
  });
}

// Registrar a varios: el grupo entero en una sola transacción, y deshacer el último.

/**
 * Entre Revisar y Guardar cambió algo que decide una entrada anotada al salir (el animal ya tiene una
 * entrada a ese potrero, o ya no está en él): no se guarda nada y hay que volver a Revisar.
 */
export class AlgoCambio extends Error {
  override name = "AlgoCambio";
}

/**
 * Guarda un «Registrar a varios»: un registro (y su recordatorio, si lleva) por animal, y el grupo en
 * meta "ultimoLote" para poder deshacerlo. Los animales se leen en la base, dentro de la misma
 * transacción: si alguno ya no está en finca (se vendió, murió o se borró mientras se armaba), falla
 * con AnimalNoDisponible y no cambia nada. Guardar dos veces el mismo grupo escribe las mismas filas.
 * Un cambio de potrero guarda también el potrero de destino si es nuevo o estaba archivado, y pone en
 * cada animal el potrero que dice su historial ya con el cambio (leído en la base, como sincronizarPotrero):
 * si tenía un cambio con fecha posterior, sigue en ese.
 * Con entradas anotadas al salir, cada una se revisa en la base antes de escribir: el animal sigue en ese
 * potrero y sin ningún cambio hacia él (si no, AlgoCambio y no cambia nada). Si la salida de ese animal
 * ya está guardada (guardar dos veces), no se revisa: se escriben las mismas filas.
 */
export function guardarLote(l: UltimoLote) {
  return new Promise<void>((res, rej) => {
    try {
      revisarLote(l);
    } catch (e) {
      rej(e);
      return;
    }
    const cambio = l.tipo === CAMBIO_POTRERO;
    const tx = db!.transaction(["animals", "events", "reminders", "meta", "potreros"], "readwrite");
    let motivo: unknown = null;
    tx.oncomplete = () => res();
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      motivo = e;
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    const entradas = new Map((l.entradas ?? []).map((x) => [x.animalId, x]));
    try {
      if (l.potrero) tx.objectStore("potreros").put(l.potrero);
      for (const e of l.eventos) {
        const g = tx.objectStore("animals").get(e.animalId);
        let a: Animal | undefined;
        g.onsuccess = () => {
          a = g.result as Animal | undefined;
          if (!a || a.estado !== "finca") return fallo(new AnimalNoDisponible(e.animalId));
          if (cambio) potreroSegunBase(tx, a, [e.id], e);
        };
        const ent = entradas.get(e.animalId);
        if (ent) {
          // Se lee antes de escribir la salida y la entrada: es el historial que había.
          const h = tx.objectStore("events").index("animalId").getAll(e.animalId);
          h.onsuccess = () => {
            const evs = h.result as Evento[];
            if (!a || evs.some((x) => x.id === e.id)) return;
            if (
              a.potreroId !== ent.potreroId ||
              evs.some((x) => x.tipo === CAMBIO_POTRERO && x.potreroId === ent.potreroId)
            )
              fallo(new AlgoCambio(e.animalId));
          };
        }
        tx.objectStore("events").put(e);
        if (ent) tx.objectStore("events").put(ent);
      }
      for (const r of l.recordatorios) tx.objectStore("reminders").put(r);
      tx.objectStore("meta").put({ k: "ultimoLote", v: l });
    } catch (e) {
      fallo(e);
    }
  });
}
/**
 * Pone en el animal el potrero de su historial en la base, sin los registros `sin` y con `con` si hay
 * (dentro de la transacción `tx`). Si no queda ningún cambio de potrero, el potrero `siNo`, o el que tiene.
 */
function potreroSegunBase(
  tx: IDBTransaction,
  a: Animal,
  sin: string[],
  con: Evento | null,
  siNo: string = a.potreroId,
) {
  const r = tx.objectStore("events").index("animalId").getAll(a.id);
  r.onsuccess = () => {
    const evs = (r.result as Evento[]).filter((x) => !sin.includes(x.id));
    if (con) evs.push(con);
    const p = potreroSegunHistorial(a.id, evs) ?? siNo;
    if (p !== a.potreroId) tx.objectStore("animals").put({ ...a, potreroId: p });
  };
}
/**
 * Deshace el último «Registrar a varios», en una sola transacción: borra sus registros que siguen tal
 * como se guardaron y sus recordatorios sin hacer y sin cambios (lo cambiado después se queda), y quita
 * el grupo de meta. Lo revisa en la base, no en memoria. Devuelve cuántos registros y recordatorios borró.
 * En un cambio de potrero, cada animal al que se le borró el cambio vuelve al potrero que dice su
 * historial; si ya no le queda ningún cambio, al que tenía antes del grupo. Su entrada anotada al salir
 * se borra con la salida si sigue igual (`entradas` cuenta cuántas); si la salida se queda, la entrada también.
 */
export function deshacerLote() {
  return new Promise<{ eventos: number; recordatorios: number; entradas: number }>((res, rej) => {
    const tx = db!.transaction(["events", "reminders", "meta", "animals"], "readwrite");
    const n = { eventos: 0, recordatorios: 0, entradas: 0 };
    let motivo: unknown = null;
    tx.oncomplete = () => res(n);
    tx.onabort = () => rej(motivo ?? tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      motivo = e;
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    const m = tx.objectStore("meta").get("ultimoLote");
    m.onsuccess = () => {
      try {
        const fila = m.result as { k: string; v: unknown } | undefined;
        if (!fila || !esUltimoLote(fila.v)) return fallo(new Error("no hay grupo que deshacer"));
        const l = fila.v;
        const entradas = new Map((l.entradas ?? []).map((x) => [x.animalId, x]));
        const devolverPotrero = (animalId: string, sin: string[]) => {
          const g = tx.objectStore("animals").get(animalId);
          g.onsuccess = () => {
            const a = g.result as Animal | undefined;
            if (a) potreroSegunBase(tx, a, sin, null, l.potrerosAntes?.[animalId] ?? a.potreroId);
          };
        };
        const borrarSiIgual = (tabla: "events" | "reminders", x: Evento | Recordatorio) => {
          const g = tx.objectStore(tabla).get(x.id);
          g.onsuccess = () => {
            const ahora = g.result as Evento | Recordatorio | undefined;
            // Un recordatorio marcado hecho ya no es igual (se guardó sin hacer): se queda.
            if (!ahora || !mismaFila(ahora, x)) return;
            tx.objectStore(tabla).delete(x.id);
            if (tabla === "events") n.eventos++;
            else n.recordatorios++;
            if (tabla !== "events" || l.tipo !== CAMBIO_POTRERO) return;
            const ent = entradas.get(x.animalId);
            if (!ent) return devolverPotrero(x.animalId, [x.id]);
            // La entrada se borra junto con su salida, solo si sigue igual.
            const ge = tx.objectStore("events").get(ent.id);
            ge.onsuccess = () => {
              const igual = !!ge.result && mismaFila(ge.result as Evento, ent);
              if (igual) {
                tx.objectStore("events").delete(ent.id);
                n.entradas++;
              }
              devolverPotrero(x.animalId, igual ? [x.id, ent.id] : [x.id]);
            };
          };
        };
        for (const e of l.eventos) borrarSiIgual("events", e);
        for (const r of l.recordatorios) borrarSiIgual("reminders", r);
        tx.objectStore("meta").delete("ultimoLote");
      } catch (e) {
        fallo(e);
      }
    };
  });
}
