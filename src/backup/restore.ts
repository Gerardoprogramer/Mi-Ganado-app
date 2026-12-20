// Restaurar un respaldo por etapas:
// 1. Se lee y revisa el archivo (leer.ts). No se toca la base.
// 2. Cada foto se valida, se recodifica y se guarda en la tabla `etapa`, en tandas pequeñas
//    (así no se junta todo en memoria). Las tablas de siempre no se tocan.
// 3. Al final, una sola transacción mueve todo de `etapa` a las tablas reales (y, con
//    "Reemplazar", vacía antes lo que había). Si algo falla, no cambia nada.
// Si la app se cierra a mitad del paso 2, al abrir se vacía `etapa` y los datos quedan intactos.
import type {
  Categoria,
  FilaEtapa,
  Movimiento,
  PagoAlquiler,
  Potrero,
  RespaldoV1,
  Venta,
} from "../model/types";
import { combinarPagos, esAlquilado } from "../model/alquiler";
import { combinarPotreros } from "../model/potreros";
import { combinarCategorias } from "../model/cuentas";
import { animalEnDosVentas, conVentas } from "../model/ventas";
import { conTrabajo } from "../lib/ocupado";
import { db, enTransaccion } from "../db/idb";
import { diasDesde, fmt, today, ymd } from "../lib/dates";
import { $, esc, closestFrom } from "../lib/dom";
import { plural } from "../lib/text";
import { procesarFoto } from "../photos/process";
import { olvidarMiniaturas } from "../photos/urls";
import { S, recargarDatos, requestRender } from "../state";
import { sheet, closeSheet, confirmBox, fondo, alCerrarHoja } from "../ui/sheet";
import { toast, avisarFallo, avisoError, ocultarToast, escuchar } from "../ui/toast";
import { hojaProgreso, montarProgreso } from "../ui/progreso";
import { avisoGrande } from "./duracion";
import { faltaEspacio } from "../db/errores";
import { guardaFotos, SIN_FOTOS } from "../db/blobs";
import { buildBackup, entregarRespaldo } from "./export";
import { ArchivoDemasiadoGrande, RespaldoInvalido, VersionNueva } from "./validar";
import {
  ArchivoIlegible,
  ArchivoIncompleto,
  ArchivoReempacado,
  ArchivoVacio,
  desdeV1,
  leerArchivoRespaldo,
  NoEsRespaldo,
  type Respaldo,
} from "./leer";

export {
  ArchivoIlegible,
  ArchivoIncompleto,
  ArchivoReempacado,
  ArchivoVacio,
  esJPEG,
  fotoDeRespaldo,
  leerRespaldo,
  leerArchivoRespaldo,
  desdeV1,
  NoEsRespaldo,
  type Respaldo,
} from "./leer";

const TABLAS_RESPALDO = [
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
] as const;
/** Fotos por tanda al pasar a `etapa`: pocas, para no juntar muchas imágenes en memoria. */
export const TANDA = 8;

/**
 * Cómo se procesa cada foto del respaldo: se vuelve a codificar con canvas (1400 px, JPEG 0.78)
 * para que no quede nada del archivo original (metadatos, datos escondidos) y se hace la miniatura.
 */
export type ProcesarFoto = typeof procesarFoto;
type Avance = (hechas: number, total: number) => void;

const normalizar = (d: Respaldo | RespaldoV1): Respaldo => ("leerFoto" in d ? d : desdeV1(d));

/** Vacía la tabla `etapa`. Se llama al abrir la app (por si se cerró a mitad de una restauración) y antes y después de restaurar. */
export const vaciarEtapa = () => enTransaccion(["etapa"], (w) => w.clear("etapa"));

/** Paso 2: lee, revisa y recodifica cada foto, y la guarda en `etapa` en tandas. No toca las tablas reales. */
export async function fotosAEtapa(
  r: Respaldo,
  procesar: ProcesarFoto = procesarFoto,
  alAvanzar?: Avance,
) {
  const total = r.photos.length;
  for (let i = 0; i < total; i += TANDA) {
    const filas: FilaEtapa[] = [];
    for (const p of r.photos.slice(i, i + TANDA)) {
      const pf = await procesar(await r.leerFoto(p.id));
      filas.push({
        id: p.id,
        foto: {
          id: p.id,
          animalId: p.animalId,
          fecha: p.fecha,
          nota: p.nota || "",
          thumb: pf.thumb,
          creado: p.creado || Date.now(),
        },
        full: pf.full,
      });
    }
    await enTransaccion(["etapa"], (w) => {
      for (const f of filas) w.put("etapa", f);
    });
    alAvanzar?.(Math.min(i + TANDA, total), total);
  }
}

/**
 * Al combinar, un animal no puede quedar en dos ventas distintas (una del celular y otra del archivo):
 * el respaldo no se restaura y no cambia nada. `linea` dice cuál.
 */
export class VentasEnConflicto extends RespaldoInvalido {
  override name = "VentasEnConflicto";
  constructor(readonly linea: { animalId: string; arete: string; nombre: string }) {
    super("el animal " + linea.animalId + " está en dos ventas distintas");
  }
}
/** Las ventas que quedan al combinar: las del celular (salvo las que el archivo sobrescribe) y las del archivo. */
export const ventasAlCombinar = (existentes: Venta[], delArchivo: Venta[]) => {
  const ids = new Set(delArchivo.map((v) => v.id));
  return [...existentes.filter((v) => !ids.has(v.id)), ...delArchivo];
};
/** Al combinar: el animal que quedaría en dos ventas distintas, o null. */
export const conflictoVentas = (existentes: Venta[], delArchivo: Venta[]) =>
  animalEnDosVentas(ventasAlCombinar(existentes, delArchivo))?.linea ?? null;

/**
 * Paso 3: en una sola transacción, vacía las tablas si es "rep", guarda potreros, animales, registros,
 * recordatorios, cuentas y ventas, mueve las fotos de `etapa` a `photos` y `full`, y vacía `etapa`.
 * Cada animal que queda en una venta queda vendido con la fecha de la venta (gana la venta); si al
 * combinar un animal queda en dos ventas distintas, falla con VentasEnConflicto y no cambia nada.
 * Si en `etapa` no están todas las fotos del respaldo (otra ventana la vació), no cambia nada.
 * modo "mez" combina: put por id, así que un id repetido se sobrescribe. Los potreros se juntan por
 * nombre (combinarPotreros) y las categorías por nombre y tipo (combinarCategorias): las del celular se
 * leen dentro de la misma transacción. Los pagos de alquiler se juntan con combinarPagos: nunca dos
 * pagos del mismo período; devuelve cuántos del archivo se saltaron porque ese período ya estaba
 * pagado en el celular.
 */
export function etapaATablas(r: Respaldo, modo: string) {
  return new Promise<{ saltados: number }>((res, rej) => {
    const tx = db!.transaction([...TABLAS_RESPALDO, "etapa", "meta"], "readwrite");
    let saltados = 0;
    tx.oncomplete = () => res({ saltados });
    tx.onabort = () => rej(tx.error ?? new Error("transacción cancelada"));
    const fallo = (e: unknown) => {
      rej(e);
      try {
        tx.abort();
      } catch {
        /* ya terminó */
      }
    };
    const guardar = (
      potreros: Potrero[],
      categorias: Categoria[],
      ventas: Venta[],
      pagos: PagoAlquiler[],
    ) => {
      const final = ventasAlCombinar(ventas, r.ventas);
      const dos = animalEnDosVentas(final);
      if (dos) return fallo(new VentasEnConflicto(dos.linea));
      const c = combinarPotreros(potreros, r);
      const alq = combinarPagos({ potreros, pagos }, r, c);
      saltados = alq.saltados;
      for (const p of alq.potreros) tx.objectStore("potreros").put(p);
      for (const a of conVentas(c.animals, final)) tx.objectStore("animals").put(a);
      for (const e of c.events) tx.objectStore("events").put(e);
      for (const x of r.reminders) tx.objectStore("reminders").put(x);
      const k = combinarCategorias(categorias, { ...r, movimientos: alq.movimientos });
      for (const x of k.categorias) tx.objectStore("categorias").put(x);
      for (const m of k.movimientos) tx.objectStore("movimientos").put(m);
      for (const v of r.ventas) tx.objectStore("ventas").put(v);
      for (const x of alq.pagos) tx.objectStore("pagosAlquiler").put(x);
      moverFotos();
    };
    try {
      // El último «Registrar a varios» no va en el respaldo: después de restaurar no se ofrece deshacerlo.
      tx.objectStore("meta").delete("ultimoLote");
      if (modo === "rep") {
        for (const n of TABLAS_RESPALDO) tx.objectStore(n).clear();
        guardar([], [], [], []);
      } else {
        const g = tx.objectStore("potreros").getAll();
        g.onsuccess = () => {
          const k = tx.objectStore("categorias").getAll();
          k.onsuccess = () => {
            const v = tx.objectStore("ventas").getAll();
            v.onsuccess = () => {
              const pa = tx.objectStore("pagosAlquiler").getAll();
              pa.onsuccess = () => {
                try {
                  guardar(
                    g.result as Potrero[],
                    k.result as Categoria[],
                    v.result as Venta[],
                    pa.result as PagoAlquiler[],
                  );
                } catch (e) {
                  fallo(e);
                }
              };
            };
          };
        };
      }
    } catch (e) {
      fallo(e);
    }
    function moverFotos() {
      const esperadas = new Set(r.photos.map((p) => p.id));
      let movidas = 0;
      const c = tx.objectStore("etapa").openCursor();
      c.onsuccess = () => {
        try {
          const cur = c.result;
          if (cur) {
            const f = cur.value as FilaEtapa;
            if (esperadas.has(f.id)) {
              tx.objectStore("photos").put(f.foto);
              tx.objectStore("full").put({ id: f.id, blob: f.full });
              movidas++;
            }
            cur.continue();
            return;
          }
          if (movidas !== esperadas.size)
            return fallo(
              new Error("faltan fotos en la etapa: " + movidas + " de " + esperadas.size),
            );
          tx.objectStore("etapa").clear();
        } catch (e) {
          fallo(e);
        }
      };
    }
  });
}

/** Restaura un respaldo ya revisado: fotos a `etapa` en tandas y, al final, todo de una vez. Si falla, no cambia nada. */
export async function aplicarRespaldo(
  data: Respaldo | RespaldoV1,
  modo: string,
  procesar: ProcesarFoto = procesarFoto,
  alAvanzar?: Avance,
) {
  const r = normalizar(data);
  await vaciarEtapa();
  try {
    await fotosAEtapa(r, procesar, alAvanzar);
    return await etapaATablas(r, modo);
  } catch (e) {
    try {
      await vaciarEtapa();
    } catch {
      /* se vacía al abrir la app */
    }
    throw e;
  }
}

/**
 * Cuánto ocupará más o menos el respaldo ya guardado: las fotos (más un 15 % por las miniaturas y la
 * base) y el resto de los datos. Al reemplazar también se cuenta todo: mientras se guarda, lo viejo
 * y lo nuevo conviven hasta que termina la transacción.
 */
export function bytesRespaldo(data: Respaldo | RespaldoV1) {
  const r = normalizar(data);
  const resto =
    JSON.stringify([
      r.animals,
      r.events,
      r.reminders,
      r.photos,
      r.categorias,
      r.movimientos,
      r.ventas,
      r.pagosAlquiler,
    ]).length * 2;
  return Math.ceil(r.bytesFotos * 1.15 + resto);
}
/** Lo que ya hay en el celular, tabla por tabla (como `S`). */
type Actual = { [K in "animals" | "events" | "reminders" | "photos"]: { id: string }[] };
/** Cuántas filas del archivo tienen un id que ya existe en el celular: al combinar, esas se sobrescriben. */
export function contarReemplazos(data: Actual, actual: Actual) {
  let n = 0;
  for (const t of ["animals", "events", "reminders", "photos"] as const) {
    const ids = new Set(actual[t].map((x) => x.id));
    for (const x of data[t]) if (ids.has(x.id)) n++;
  }
  return n;
}
/** HTML de la hoja que pregunta cómo restaurar. Todo dato del archivo pasa por esc(). */
export function hojaRestaurarHTML(data: { animals: unknown[]; photos: unknown[]; fecha: string }) {
  // String() y Number() sobran según los tipos, pero el dato viene de un archivo: si algo raro pasara
  // la validación, la hoja muestra «NaN» en vez de romperse (tests/restaurar-hoja.test.ts).
  /* oxlint-disable typescript/no-unnecessary-type-conversion */
  // La fecha del archivo es un instante UTC (toISOString): el día se toma en la hora del celular.
  // Cortar el texto daba el día UTC, uno de más para un respaldo hecho de 18:00 a 23:59 en Costa Rica.
  const t = Date.parse(String(data.fecha || "")),
    f = Number.isFinite(t) ? ymd(new Date(t)) : "",
    cuando = /^\d{4}-\d{2}-\d{2}$/.test(f) ? " Respaldo del " + fmt(f) + "." : "";
  return (
    '<h3>Restaurar respaldo</h3><p class="hoja-sub">' +
    esc(
      plural(Number(data.animals.length), "animal", "animales") +
        " y " +
        plural(Number(data.photos.length), "foto", "fotos"),
    ) +
    "." +
    esc(cuando) +
    '</p><div class="btns col"><button class="btn danger" data-x="rep">Reemplazar todo lo que hay ahora</button><button class="btn" data-x="mez">Combinar con lo que ya tengo</button><button class="btn" data-x="no">Cancelar</button></div>'
  );
  /* oxlint-enable typescript/no-unnecessary-type-conversion */
}

/**
 * Avisos para reemplazar con un respaldo de antes de las cuentas (v1 a v3), de antes de las ventas
 * (v4) o de antes de los alquileres (v5).
 */
export const AVISO_ANTES_DE_CUENTAS =
  "Este respaldo es de antes de las cuentas: si reemplazas, se borran tus gastos, ingresos, ventas, alquileres y pagos.";
export const AVISO_ANTES_DE_VENTAS =
  "Este respaldo es de antes de las ventas: si reemplazas, se borran tus ventas, precios de compra, alquileres y pagos.";
export const AVISO_ANTES_DE_ALQUILERES =
  "Este respaldo es de antes de los alquileres: si reemplazas, se borran tus alquileres y pagos.";
/**
 * Qué se pierde al reemplazar con un respaldo de antes: el aviso, o null si no hay nada que perder.
 * - v1 a v3 (sin cuentas): si el celular tiene gastos, ingresos, categorías propias o ventas.
 * - v4 (sin ventas): si el celular tiene ventas o precios de compra.
 * - v1 a v5 (sin alquileres): si el celular tiene potreros alquilados o pagos de alquiler.
 */
export function avisoAlReemplazar(
  r: { version: number },
  s: {
    movimientos: Pick<Movimiento, "origen">[];
    categorias: unknown[];
    ventas: unknown[];
    potreros?: Potrero[];
    pagosAlquiler?: unknown[];
  },
) {
  if (r.version < 4 && (s.movimientos.length || s.categorias.length || s.ventas.length))
    return AVISO_ANTES_DE_CUENTAS;
  if (r.version < 5 && (s.ventas.length || s.movimientos.some((m) => m.origen === "compra")))
    return AVISO_ANTES_DE_VENTAS;
  if (r.version < 6 && (s.pagosAlquiler?.length || s.potreros?.some((p) => esAlquilado(p))))
    return AVISO_ANTES_DE_ALQUILERES;
  return null;
}

type Actuales = {
  animals: unknown[];
  photos: unknown[];
  movimientos?: unknown[];
  lastBackup: string | null;
};
/** ¿Conviene ofrecer un respaldo antes de reemplazar? Si hay datos y el último respaldo no es de hoy. */
export function convieneRespaldoAntes(s: Actuales, hoy = today()) {
  if (!s.animals.length && !s.photos.length && !s.movimientos?.length) return false;
  return !s.lastBackup || diasDesde(s.lastBackup, hoy) >= 1;
}
/** Texto de la pregunta "¿Guardar primero un respaldo?". */
export function preguntaRespaldoHTML(s: Actuales, hoy = today()) {
  const d = s.lastBackup ? diasDesde(s.lastBackup, hoy) : null;
  return (
    '<h3>¿Guardar primero un respaldo?</h3><p class="hoja-sub">Reemplazar borra lo que tienes ahora en este celular: ' +
    esc(
      plural(s.animals.length, "animal", "animales") +
        (s.movimientos?.length ? ", " : " y ") +
        plural(s.photos.length, "foto", "fotos") +
        (s.movimientos?.length
          ? " y " + plural(s.movimientos.length, "gasto o ingreso", "gastos e ingresos")
          : ""),
    ) +
    ". " +
    (d === null
      ? "Todavía no has hecho ningún respaldo."
      : "Tu último respaldo es de " + (d === 1 ? "ayer" : "hace " + esc(d) + " días") + ".") +
    '</p><div class="btns col"><button class="btn primary" data-x="guardar">Guardar respaldo primero</button><button class="btn danger" data-x="seguir">Reemplazar sin guardar</button><button class="btn" data-x="no">Cancelar</button></div>'
  );
}
/** Ofrece guardar un respaldo de lo actual antes de reemplazar. Resuelve true si hay que seguir con el reemplazo. */
function ofrecerRespaldoAntes() {
  return new Promise<boolean>((res) => {
    const s = sheet(preguntaRespaldoHTML(S), true),
      o = fondo(s);
    let listo = false,
      ocupado = false,
      archivo: File | null = null;
    const fin = (seguir: boolean) => {
      if (listo) return;
      listo = true;
      closeSheet(o);
      res(seguir);
    };
    // Cerrada de otra forma (otra ventana actualizó la base): como Cancelar.
    alCerrarHoja(o, () => fin(false));
    o.addEventListener("click", (e) => {
      if (e.target === o && !ocupado) fin(false);
    });
    escuchar(s, "click", async (e) => {
      const b = closestFrom(e, "[data-x]");
      if (!b || ocupado) return;
      switch (b.dataset.x) {
        case "no":
          fin(false);
          break;
        case "seguir":
          fin(true);
          break;
        case "guardar": {
          ocupado = true;
          const p = montarProgreso(s, "Preparando respaldo");
          try {
            archivo = await buildBackup(new Date(), (h, t) => p.avance("Fotos", h, t));
          } catch (x) {
            console.warn("No se pudo preparar el respaldo:", x);
            archivo = null;
          } finally {
            ocupado = false;
            p.terminar();
          }
          s.innerHTML = archivo
            ? "<h3>Respaldo listo (" +
              esc((archivo.size / 1048576).toFixed(1)) +
              ' MB)</h3><p class="hoja-sub">Guárdalo en Archivos, iCloud o Drive. Después se hace el reemplazo.</p><div class="btns col"><button class="btn primary" data-x="entregar">Guardar / compartir archivo</button><button class="btn" data-x="no">Cancelar</button></div>'
            : '<h3>No se pudo preparar el respaldo</h3><p class="hoja-sub">No se cambió nada.</p><div class="btns col"><button class="btn" data-x="no">Cancelar</button></div>';
          break;
        }
        case "entregar":
          if (archivo && (await entregarRespaldo(archivo)))
            s.innerHTML =
              '<h3>Respaldo compartido</h3><p class="hoja-sub">Si quedó guardado en Archivos, iCloud o Drive, ya puedes reemplazar. ¿Reemplazar ahora con el archivo que elegiste?</p><div class="btns col"><button class="btn danger" data-x="seguir">Reemplazar ahora</button><button class="btn" data-x="no">Cancelar</button></div>';
          break;
      }
    });
  });
}

/**
 * Por qué no sirve el archivo elegido. Va al final del mensaje como «Código: …», para que el
 * ganadero lo pueda dictar si pide ayuda (el detalle técnico queda en la consola).
 */
export type MotivoArchivo =
  "NO-ES" | "VACIO" | "INCOMPLETO" | "REEMPACADO" | "SIN-LECTURA" | "VERSION" | "GRANDE" | "DANADO";
export function motivoArchivo(e: unknown): MotivoArchivo {
  if (e instanceof ArchivoDemasiadoGrande) return "GRANDE";
  if (e instanceof NoEsRespaldo) return "NO-ES";
  if (e instanceof ArchivoVacio) return "VACIO";
  if (e instanceof ArchivoIncompleto) return "INCOMPLETO";
  if (e instanceof ArchivoReempacado) return "REEMPACADO";
  if (e instanceof VersionNueva) return "VERSION";
  if (e instanceof ArchivoIlegible) return "SIN-LECTURA";
  if (e instanceof RespaldoInvalido) return "DANADO";
  // Cualquier otro error vino del navegador al leer (NotReadableError, SecurityError…), no del archivo.
  return "SIN-LECTURA";
}
const MENSAJES: Record<MotivoArchivo, (tam: number) => string> = {
  "NO-ES": () =>
    "Ese archivo no es un respaldo de Mi Ganado. No es el archivo que guarda la app: elige el mi-ganado-respaldo-….ganado que guardaste desde Respaldo (o un .zip o .json de antes).",
  VACIO: () =>
    "El archivo está vacío (0 bytes) o ya no está donde lo elegiste. Vuelve a enviarlo o descárgalo otra vez, y elígelo desde Archivos o Descargas.",
  INCOMPLETO: () =>
    "El respaldo está incompleto. El archivo se cortó al copiarlo, enviarlo o descargarlo: vuelve a enviarlo (en WhatsApp, como documento) y espera a que termine de descargar.",
  REEMPACADO: () =>
    "Otra app volvió a armar este archivo (por ejemplo, al abrir un .zip en Archivos y comprimirlo otra vez). Envía el archivo mi-ganado-respaldo-….ganado tal como lo guardó Mi Ganado, sin abrirlo antes.",
  "SIN-LECTURA": () =>
    "No se pudo leer el archivo. Puede que se haya movido o borrado después de elegirlo, o que el celular no dé permiso: guárdalo en Archivos o Descargas y elígelo otra vez desde ahí.",
  VERSION: () =>
    "Este respaldo es de una versión más nueva de Mi Ganado. Abre la app con internet para que se actualice y vuelve a intentar.",
  GRANDE: (tam) => "El archivo es demasiado grande (" + Math.round(tam / 1048576) + " MB).",
  DANADO: () =>
    "Ese archivo no es un respaldo válido de Mi Ganado o está dañado. Prueba con otra copia del respaldo.",
};
/** Mensaje para el usuario cuando el archivo elegido no sirve, con su código de motivo. */
export function mensajeArchivo(e: unknown, tam: number) {
  const m = motivoArchivo(e);
  return MENSAJES[m](tam) + " No se cambió nada. Código: " + m + ".";
}

/** Mensaje cuando al combinar un animal quedaría vendido en dos ventas distintas. */
export const mensajeConflicto = (l: { arete: string; nombre: string; animalId: string }) =>
  "El animal " +
  (l.arete ? "con arete " + l.arete : l.nombre || l.animalId) +
  " está vendido en dos ventas distintas: una en este celular y otra en el respaldo. Para combinar, borra primero una de las dos ventas. No se cambió nada. Código: DANADO.";

export async function restaurar(file: File) {
  let r: Respaldo;
  toast("Revisando el archivo…", 30000);
  try {
    r = await leerArchivoRespaldo(file);
  } catch (e) {
    console.warn("Respaldo rechazado:", e);
    avisoError(mensajeArchivo(e, file.size));
    return;
  }
  // Sin poder guardar fotos, la restauración se quedaría esperando a mitad: no se empieza.
  if (r.photos.length && !(await guardaFotos())) {
    avisoError(SIN_FOTOS + " Este respaldo trae fotos: no se cambió nada.");
    return;
  }
  ocultarToast();
  const modo = await new Promise<string>((res) => {
    const s = sheet(hojaRestaurarHTML(r)),
      o = fondo(s);
    let elegido = "no";
    // Toque fuera, Escape o cerrarHojas() también cierran la hoja: cuentan como Cancelar.
    alCerrarHoja(o, () => res(elegido));
    s.addEventListener("click", (e) => {
      const b = closestFrom(e, "[data-x]");
      if (b) {
        elegido = b.dataset.x!;
        closeSheet(o);
      }
    });
  });
  if (modo === "no") return;
  if (modo === "mez") {
    const dos = conflictoVentas(S.ventas, r.ventas);
    if (dos) {
      avisoError(mensajeConflicto(dos));
      return;
    }
    const n = contarReemplazos(r, S);
    if (
      n &&
      !(await confirmBox(
        (n === 1 ? "Se va a reemplazar 1 registro" : "Se van a reemplazar " + n + " registros") +
          " de este celular con los del archivo. ¿Combinar de todos modos?",
        "Combinar",
      ))
    )
      return;
  }
  const pierde = modo === "rep" ? avisoAlReemplazar(r, S) : null;
  if (pierde && !(await confirmBox(pierde + " ¿Reemplazar de todos modos?", "Reemplazar", true)))
    return;
  if (modo === "rep" && convieneRespaldoAntes(S) && !(await ofrecerRespaldoAntes())) return;
  const falta = await faltaEspacio(bytesRespaldo(r));
  if (falta) {
    avisoError(
      "No hay espacio suficiente en el celular para este respaldo: faltan unos " +
        Math.max(1, Math.ceil(falta / 1048576)) +
        " MB. Libera espacio (fotos, videos o apps que no uses) y vuelve a intentar. No se cambió nada.",
    );
    return;
  }
  const aviso = avisoGrande("restaurar", file.size, r.photos.length);
  if (aviso && !(await confirmBox(aviso + " ¿Empezar ahora?", "Empezar"))) return;
  const p = hojaProgreso(
    "Restaurando respaldo",
    "Si se corta a mitad, no se cambia nada: tus datos quedan como estaban.",
  );
  let saltados = 0;
  try {
    ({ saltados } = await aplicarRespaldo(r, modo, procesarFoto, (h, t) => {
      if (h < t) p.avance("Revisando fotos", h, t);
      else p.paso("Guardando todo (último paso)…");
    }));
  } catch (e) {
    p.cerrar();
    if (e instanceof VentasEnConflicto) avisoError(mensajeConflicto(e.linea));
    else if (e instanceof ArchivoIlegible) {
      console.warn("No se pudo leer el respaldo:", e);
      avisoError(mensajeArchivo(e, file.size));
    } else if (e instanceof RespaldoInvalido) {
      console.warn("Respaldo dañado:", e);
      avisoError(
        "El respaldo está dañado: una foto no se pudo leer. No se cambió nada. Código: DANADO.",
      );
    } else avisarFallo(e, "No se pudo restaurar el respaldo. No se cambió nada.");
    return;
  }
  olvidarMiniaturas();
  p.cerrar();
  if (await recargarDatos())
    toast(
      "Respaldo restaurado" +
        (saltados
          ? ". " +
            (saltados === 1
              ? "Un pago de alquiler ya estaba pagado en este celular: se dejó el de aquí."
              : saltados +
                " pagos de alquiler ya estaban pagados en este celular: se dejaron los de aquí.")
          : ""),
      saltados ? 6000 : undefined,
    );
  requestRender(true);
}
export function initRestoreInput() {
  $("#inRestore").addEventListener("change", (e) => {
    const i = e.target as HTMLInputElement;
    const f = i.files![0];
    i.value = "";
    if (f) void conTrabajo(() => restaurar(f));
  });
}
