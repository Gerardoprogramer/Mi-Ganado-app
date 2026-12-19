// Validación estricta del archivo de respaldo (v1 JSON y datos.json del v2 en ZIP, ver CLAUDE.md).
// Cada fila se vuelve a armar campo por campo, en el mismo orden en que la app la guarda:
// los campos que no conocemos (incluido "__proto__") se descartan y un tipo incorrecto
// rechaza el archivo entero. Así nada raro llega a IndexedDB ni al HTML.
import type {
  Animal,
  AnimalConTexto,
  Categoria,
  DatosV2,
  DatosV3,
  DatosV4,
  DatosV5,
  DatosV6,
  DetallePago,
  Evento,
  EventoConTexto,
  FotoMeta,
  FotoRespaldo,
  Movimiento,
  PagoAlquiler,
  Potrero,
  PotreroSinArchivo,
  Recordatorio,
  RespaldoV1,
  Venta,
} from "../model/types";
import { TIPOS } from "../model/constants";
import { CATEGORIAS_FIJAS, categoriaDe, MONTO_MAX, PREFIJO_FIJA } from "../model/cuentas";
import { parse, ymd } from "../lib/dates";
import {
  animalEnDosVentas,
  CAT_COMPRA,
  CAT_VENTA,
  idCompra,
  idIngresoVenta,
  montoLinea,
  PESO_MAX,
} from "../model/ventas";
import {
  ALQUILER_MIN,
  CAT_ALQUILER,
  esAlquilado,
  problemaDePago,
  TARIFA_MAX,
} from "../model/alquiler";

/** El archivo no es un respaldo válido. El mensaje dice qué campo falló (para la consola y las pruebas). */
export class RespaldoInvalido extends Error {
  override name = "RespaldoInvalido";
}

/** El respaldo lo hizo una versión de la app más nueva que esta (su formato todavía no se conoce aquí). */
export class VersionNueva extends RespaldoInvalido {
  override name = "VersionNueva";
}
/** Formato más nuevo que conoce esta copia de la app. */
export const VERSION_MAX = 6;
const revisarVersion = (v: unknown, esperada: number) => {
  if (typeof v === "number" && Number.isInteger(v) && v > VERSION_MAX)
    throw new VersionNueva("version: " + v + " (esta app conoce hasta " + VERSION_MAX + ")");
  if (v !== esperada) fallo("version", "versión no soportada");
};

/** El archivo pesa más de lo que el celular puede leer con seguridad. */
export class ArchivoDemasiadoGrande extends RespaldoInvalido {
  override name = "ArchivoDemasiadoGrande";
}

// Topes contra archivos gigantes (B-2). Un respaldo real de 1000 fotos ronda 300 MB.
/** Tamaño máximo del archivo JSON (v1), en bytes: se revisa antes de leerlo (se lee entero en memoria). */
export const MAX_ARCHIVO = 500 * 1024 * 1024;
/** Tamaño máximo de datos.json dentro del ZIP (v2). */
export const MAX_DATOS = 64 * 1024 * 1024;
/** Tamaño máximo de cada foto dentro del ZIP (v2), en bytes. */
export const MAX_FOTO_BYTES = 15 * 1024 * 1024;
/** Filas máximas por tabla. */
export const MAX_FILAS = 20000;
/** Largo máximo de la data URL de una foto (unos 15 MB de JPEG). */
export const MAX_FOTO = 20_000_000;

/** Ids que genera `uid()` y los de respaldos viejos: letras, números, "_" y "-". */
export const ID = /^[A-Za-z0-9_-]{1,64}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
/** La app siempre guardó las fotos como JPEG. */
const DATA_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]*={0,2}$/;

type Obj = Record<string, unknown>;
const fallo = (ruta: string, que: string): never => {
  throw new RespaldoInvalido(ruta + ": " + que);
};
const objeto = (v: unknown, r: string): Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Obj)
    : fallo(r, "no es un objeto");
const lista = (v: unknown, r: string): unknown[] =>
  Array.isArray(v) ? v : fallo(r, "no es una lista");
const id = (v: unknown, r: string) =>
  typeof v === "string" && ID.test(v) ? v : fallo(r, "id inválido");
const texto = (v: unknown, r: string, max: number) =>
  typeof v === "string" && v.length <= max ? v : fallo(r, "texto inválido o demasiado largo");
/** "YYYY-MM-DD" que existe en el calendario. `vacia` acepta "". */
const fecha = (v: unknown, r: string, vacia = false) =>
  typeof v === "string" && ((vacia && v === "") || (FECHA.test(v) && ymd(parse(v)) === v))
    ? v
    : fallo(r, "fecha inválida");
const numero = (v: unknown, r: string) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallo(r, "número inválido");
const opcion = <T extends string>(v: unknown, r: string, ops: readonly T[]) =>
  ops.includes(v as T) ? (v as T) : fallo(r, "valor no permitido");

// Largo máximo de los textos libres, en caracteres.
const CORTO = 200,
  MEDIO = 2000,
  LARGO = 20000;
/**
 * Topes de cada texto libre, por tabla. Los formularios los usan como maxlength: lo que la app deja
 * escribir tiene que poder restaurarse después.
 */
export const LIMITES = {
  animal: {
    arete: CORTO,
    nombre: CORTO,
    areteOficial: CORTO,
    raza: CORTO,
    madre: CORTO,
    padre: CORTO,
    potrero: CORTO,
    estadoNota: MEDIO,
    notas: LARGO,
  },
  evento: { detalle: LARGO, peso: 20, potrero: CORTO },
  potrero: { nombre: CORTO },
  categoria: { nombre: 60 },
  movimiento: { detalle: MEDIO },
  venta: { comprador: CORTO, notas: MEDIO },
  recordatorio: { texto: MEDIO },
  foto: { nota: MEDIO },
} as const;
/**
 * Fechas que acepta el respaldo: años de 4 cifras. Antes de 1900 no hay ganado que registrar, y
 * new Date() lee los años 0 a 99 como 1900 a 1999.
 */
export const FECHA_MIN = "1900-01-01",
  FECHA_MAX = "9999-12-31";

/**
 * Campos de un animal, en el orden en que la app los guarda. `potrero` es el campo del potrero ya
 * revisado: ["potrero", texto] en los respaldos v1 y v2, ["potreroId", id] desde el v3. `origen`
 * va al final desde el v5; en los de antes no está.
 */
function filaAnimal(
  v: unknown,
  r: string,
  potrero: (o: Obj) => [string, string],
  conOrigen = false,
) {
  const o = objeto(v, r);
  const [kp, vp] = potrero(o);
  return {
    id: id(o.id, r + ".id"),
    creado: numero(o.creado, r + ".creado"),
    portadaId: o.portadaId === null ? null : id(o.portadaId, r + ".portadaId"),
    arete: texto(o.arete, r + ".arete", LIMITES.animal.arete),
    nombre: texto(o.nombre, r + ".nombre", LIMITES.animal.nombre),
    areteOficial: texto(o.areteOficial, r + ".areteOficial", LIMITES.animal.areteOficial),
    sexo: opcion(o.sexo, r + ".sexo", ["H", "M"] as const),
    raza: texto(o.raza, r + ".raza", LIMITES.animal.raza),
    nacimiento: fecha(o.nacimiento, r + ".nacimiento", true),
    madre: texto(o.madre, r + ".madre", LIMITES.animal.madre),
    padre: texto(o.padre, r + ".padre", LIMITES.animal.padre),
    [kp]: vp,
    estado: opcion(o.estado, r + ".estado", ["finca", "vendido", "muerto"] as const),
    estadoFecha: fecha(o.estadoFecha, r + ".estadoFecha", true),
    estadoNota: texto(o.estadoNota, r + ".estadoNota", LIMITES.animal.estadoNota),
    notas: texto(o.notas, r + ".notas", LIMITES.animal.notas),
    ...(conOrigen
      ? { origen: opcion(o.origen, r + ".origen", ["", "comprado", "nacido"] as const) }
      : {}),
  };
}
function filaEvento(v: unknown, r: string, potrero: (o: Obj) => [string, string]) {
  const o = objeto(v, r);
  const [kp, vp] = potrero(o);
  return {
    id: id(o.id, r + ".id"),
    animalId: id(o.animalId, r + ".animalId"),
    tipo: opcion(o.tipo, r + ".tipo", TIPOS),
    fecha: fecha(o.fecha, r + ".fecha"),
    detalle: texto(o.detalle, r + ".detalle", LIMITES.evento.detalle),
    peso: texto(o.peso, r + ".peso", LIMITES.evento.peso),
    [kp]: vp,
    creado: numero(o.creado, r + ".creado"),
  };
}
/** Potrero como texto (respaldos v1 y v2). */
const potreroTexto =
  (r: string, max: number) =>
  (o: Obj): [string, string] => ["potrero", texto(o.potrero, r + ".potrero", max)];
/** Potrero por id (respaldo v3): "" o el id de un potrero del mismo archivo. */
const potreroId =
  (r: string, ids: Set<string>) =>
  (o: Obj): [string, string] => {
    if (o.potreroId === "") return ["potreroId", ""];
    const v = id(o.potreroId, r + ".potreroId");
    if (!ids.has(v)) fallo(r + ".potreroId", "el potrero no está en el respaldo");
    return ["potreroId", v];
  };
const animalTexto = (v: unknown, r: string) =>
  filaAnimal(v, r, potreroTexto(r, LIMITES.animal.potrero)) as unknown as AnimalConTexto;
const eventoTexto = (v: unknown, r: string) =>
  filaEvento(v, r, potreroTexto(r, LIMITES.evento.potrero)) as unknown as EventoConTexto;
function potrero(v: unknown, r: string): PotreroSinArchivo {
  const o = objeto(v, r);
  const nombre = texto(o.nombre, r + ".nombre", LIMITES.potrero.nombre);
  // La app siempre lo guarda sin espacios en los bordes y nunca vacío.
  if (!nombre || nombre !== nombre.trim()) fallo(r + ".nombre", "nombre vacío o con espacios");
  return {
    id: id(o.id, r + ".id"),
    creado: numero(o.creado, r + ".creado"),
    nombre,
    tipo: opcion(o.tipo, r + ".tipo", ["propio"] as const),
  };
}
/** Fecha del alquiler: desde el año 2000. `vacia` acepta "". */
const fechaAlquiler = (v: unknown, r: string, vacia = false) => {
  const f = fecha(v, r, vacia);
  if (f && f < ALQUILER_MIN) fallo(r, "antes del año 2000");
  return f;
};
/**
 * Potrero del respaldo v6: propio o alquilado, y archivado. El alquilado trae tarifa (1 a 100 000 000),
 * día de pago (1 a 31), modo, «desde», «hasta» (o "", y no antes de «desde») y «Pagos al día hasta»
 * (o ""). El propio no trae nada de eso.
 */
function potreroV6(v: unknown, r: string): Potrero {
  const o = objeto(v, r);
  const base = potrero({ ...o, tipo: "propio" }, r);
  const tipo = opcion(o.tipo, r + ".tipo", ["propio", "alquilado"] as const);
  const archivado =
    typeof o.archivado === "boolean"
      ? o.archivado
      : fallo(r + ".archivado", "no es verdadero/falso");
  if (tipo === "propio") return { ...base, archivado };
  const desde = fechaAlquiler(o.desde, r + ".desde");
  const hasta = fechaAlquiler(o.hasta, r + ".hasta", true);
  if (hasta && hasta < desde) fallo(r + ".hasta", "antes de «desde»");
  return {
    ...base,
    tipo,
    archivado,
    tarifa: entero(o.tarifa, r + ".tarifa", 1, TARIFA_MAX),
    diaPago: entero(o.diaPago, r + ".diaPago", 1, 31),
    modo: opcion(o.modo, r + ".modo", ["presentes", "prorrateo"] as const),
    desde,
    hasta,
    alDiaHasta: fechaAlquiler(o.alDiaHasta, r + ".alDiaHasta", true),
  };
}
/** Una categoría propia: nombre limpio, tipo conocido y nunca un id de las fijas. */
function categoria(v: unknown, r: string): Categoria {
  const o = objeto(v, r);
  const i = id(o.id, r + ".id");
  if (i.startsWith(PREFIJO_FIJA)) fallo(r + ".id", "id reservado para las categorías fijas");
  const nombre = texto(o.nombre, r + ".nombre", LIMITES.categoria.nombre);
  if (!nombre || nombre !== nombre.trim()) fallo(r + ".nombre", "nombre vacío o con espacios");
  return {
    id: i,
    creado: numero(o.creado, r + ".creado"),
    nombre,
    tipo: opcion(o.tipo, r + ".tipo", ["gasto", "ingreso"] as const),
    archivada:
      typeof o.archivada === "boolean"
        ? o.archivada
        : fallo(r + ".archivada", "no es verdadero/falso"),
  };
}
const AUTOMATICAS = new Set(CATEGORIAS_FIJAS.filter((c) => c.automatica).map((c) => c.id));
/** Entero seguro de `min` a `max` (ni texto, ni decimales, ni NaN). */
const entero = (v: unknown, r: string, min: number, max: number) =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max
    ? v
    : fallo(r, "número inválido");
/**
 * Ids de los movimientos: los de compra, venta y alquiler llevan un prefijo antes del id de 64 (el
 * de alquiler, también la fecha), y los recuperados del respaldo, «rec-» delante.
 */
const ID_MOVIMIENTO = /^[A-Za-z0-9_-]{1,96}$/;
/**
 * Un movimiento: monto entero de 1 a 100 000 000 000 (Number.isSafeInteger: ni texto, ni decimales,
 * ni NaN), categoría que existe (fija o del archivo) y del mismo tipo. Los anotados a mano (origen
 * "manual") van sin animal ni referencia y nunca en una categoría automática (las ventas). Desde el
 * v5 hay dos más, que se revisan con `ligado`: "compra" (el precio de compra de un animal) y
 * "venta" (el ingreso de una venta).
 */
function movimiento(
  v: unknown,
  r: string,
  propias: Categoria[],
  ligado?: (m: Movimiento, r: string) => void,
  origenes: readonly Movimiento["origen"][] = ["manual", "compra", "venta"],
): Movimiento {
  const o = objeto(v, r);
  const tipo = opcion(o.tipo, r + ".tipo", ["gasto", "ingreso"] as const);
  const monto =
    typeof o.monto === "number" &&
    Number.isSafeInteger(o.monto) &&
    o.monto >= 1 &&
    o.monto <= MONTO_MAX
      ? o.monto
      : fallo(r + ".monto", "monto inválido");
  const categoriaId = id(o.categoriaId, r + ".categoriaId");
  const c =
    categoriaDe(categoriaId, propias) ?? fallo(r + ".categoriaId", "la categoría no existe");
  if (c.tipo !== tipo) fallo(r + ".categoriaId", "la categoría es de otro tipo");
  const origen = ligado
    ? opcion(o.origen, r + ".origen", origenes)
    : opcion(o.origen, r + ".origen", ["manual"] as const);
  if (origen === "manual") {
    if (AUTOMATICAS.has(c.id)) fallo(r + ".categoriaId", "esa categoría la pone la app sola");
    if (o.animalId !== "") fallo(r + ".animalId", "va vacío");
    if (o.refId !== "") fallo(r + ".refId", "va vacío");
  }
  const m: Movimiento = {
    id:
      typeof o.id === "string" && (ligado ? ID_MOVIMIENTO : ID).test(o.id)
        ? o.id
        : fallo(r + ".id", "id inválido"),
    creado: numero(o.creado, r + ".creado"),
    tipo,
    fecha: fecha(o.fecha, r + ".fecha"),
    monto,
    categoriaId,
    detalle: texto(o.detalle, r + ".detalle", LIMITES.movimiento.detalle),
    animalId: origen === "manual" ? "" : (o.animalId as string),
    origen,
    refId: origen === "manual" ? "" : (o.refId as string),
  };
  if (origen !== "manual") ligado!(m, r);
  return m;
}
/**
 * Una venta: cada línea con peso (décimas, de 1 a 3000 kg) y precio por kilo enteros, y su monto
 * igual a round(peso × precio) al colón; el total, la suma. Si no cuadra, el archivo está dañado: no
 * se recalcula (no se sabe cuál de los números es el bueno). Sin animales repetidos en la venta.
 */
function venta(v: unknown, r: string): Venta {
  const o = objeto(v, r);
  const vid = id(o.id, r + ".id");
  const ls = lista(o.lineas, r + ".lineas");
  if (!ls.length) fallo(r + ".lineas", "venta sin animales");
  if (ls.length > MAX_FILAS) fallo(r + ".lineas", "demasiadas filas");
  const vistos = new Set<string>();
  const lineas = ls.map((x, i) => {
    const rl = r + ".lineas[" + i + "]",
      l = objeto(x, rl);
    const animalId = id(l.animalId, rl + ".animalId");
    if (vistos.has(animalId)) fallo(rl + ".animalId", "el animal está dos veces en la venta");
    vistos.add(animalId);
    const pesoDecimas = entero(l.pesoDecimas, rl + ".pesoDecimas", 1, PESO_MAX);
    const precioKilo = entero(l.precioKilo, rl + ".precioKilo", 1, MONTO_MAX);
    const monto = entero(l.monto, rl + ".monto", 1, MONTO_MAX);
    if (monto !== montoLinea(pesoDecimas, precioKilo))
      fallo(rl + ".monto", "no es el peso por el precio");
    return {
      animalId,
      arete: texto(l.arete, rl + ".arete", LIMITES.animal.arete),
      nombre: texto(l.nombre, rl + ".nombre", LIMITES.animal.nombre),
      pesoDecimas,
      precioKilo,
      monto,
    };
  });
  const total = entero(o.total, r + ".total", 1, MONTO_MAX);
  if (total !== lineas.reduce((n, l) => n + l.monto, 0))
    fallo(r + ".total", "no es la suma de los animales");
  if (o.movimientoId !== idIngresoVenta(vid)) fallo(r + ".movimientoId", "no es el de la venta");
  return {
    id: vid,
    creado: numero(o.creado, r + ".creado"),
    fecha: fecha(o.fecha, r + ".fecha"),
    comprador: texto(o.comprador, r + ".comprador", LIMITES.venta.comprador),
    notas: texto(o.notas, r + ".notas", LIMITES.venta.notas),
    total,
    movimientoId: idIngresoVenta(vid),
    lineas,
  };
}
/**
 * Un pago de alquiler: id `alq_<potreroId>_<vence>` de un potrero alquilado del archivo, `vence`
 * fecha de pago para su día de pago (el congelado en el pago), y el cálculo congelado cuadra: cada
 * animal con su monto (tarifa, o round(tarifa × días / días del período)), cabezas, días y lo
 * calculado iguales a la suma. Lo pagado, de 1 a 100 000 000 000. Si no cuadra: dañado.
 */
function pagoAlquiler(v: unknown, r: string, potreros: Map<string, Potrero>): PagoAlquiler {
  const o = objeto(v, r);
  const potreroId = id(o.potreroId, r + ".potreroId");
  if (!esAlquilado(potreros.get(potreroId)))
    fallo(r + ".potreroId", "no es un potrero alquilado del respaldo");
  const modo = opcion(o.modo, r + ".modo", ["presentes", "prorrateo"] as const);
  const ds = lista(o.detalle, r + ".detalle");
  if (ds.length > MAX_FILAS) fallo(r + ".detalle", "demasiadas filas");
  const detalle: DetallePago[] = ds.map((x, i) => {
    const rd = r + ".detalle[" + i + "]",
      d = objeto(x, rd);
    return {
      animalId: id(d.animalId, rd + ".animalId"),
      dias: entero(d.dias, rd + ".dias", 0, 31),
      monto: entero(d.monto, rd + ".monto", 0, TARIFA_MAX),
    };
  });
  const pg: PagoAlquiler = {
    id:
      typeof o.id === "string" && ID_MOVIMIENTO.test(o.id) ? o.id : fallo(r + ".id", "id inválido"),
    creado: numero(o.creado, r + ".creado"),
    potreroId,
    vence: fechaAlquiler(o.vence, r + ".vence"),
    periodoDesde: fechaAlquiler(o.periodoDesde, r + ".periodoDesde"),
    periodoHasta: fechaAlquiler(o.periodoHasta, r + ".periodoHasta"),
    diasPeriodo: entero(o.diasPeriodo, r + ".diasPeriodo", 28, 31),
    conteo: fecha(o.conteo, r + ".conteo", true),
    tarifa: entero(o.tarifa, r + ".tarifa", 1, TARIFA_MAX),
    modo,
    diaPago: entero(o.diaPago, r + ".diaPago", 1, 31),
    cabezas: entero(o.cabezas, r + ".cabezas", 0, MAX_FILAS),
    animalDias: entero(o.animalDias, r + ".animalDias", 0, MAX_FILAS * 31),
    estimado:
      typeof o.estimado === "boolean"
        ? o.estimado
        : fallo(r + ".estimado", "no es verdadero/falso"),
    calculado: entero(o.calculado, r + ".calculado", 0, Number.MAX_SAFE_INTEGER),
    monto: entero(o.monto, r + ".monto", 1, MONTO_MAX),
    fechaPago: fecha(o.fechaPago, r + ".fechaPago"),
    movimientoId: typeof o.movimientoId === "string" ? o.movimientoId : "",
    detalle,
  };
  const mal = problemaDePago(pg);
  if (mal) fallo(r, "el pago no cuadra (" + mal + ")");
  return pg;
}
function recordatorio(v: unknown, r: string): Recordatorio {
  const o = objeto(v, r);
  return {
    id: id(o.id, r + ".id"),
    animalId: id(o.animalId, r + ".animalId"),
    fecha: fecha(o.fecha, r + ".fecha"),
    texto: texto(o.texto, r + ".texto", LIMITES.recordatorio.texto),
    hecho: typeof o.hecho === "boolean" ? o.hecho : fallo(r + ".hecho", "no es verdadero/falso"),
    // hechoFecha falta en los recordatorios creados desde un registro: se conserva así.
    ...("hechoFecha" in o
      ? { hechoFecha: o.hechoFecha === null ? null : fecha(o.hechoFecha, r + ".hechoFecha") }
      : {}),
    creado: numero(o.creado, r + ".creado"),
  };
}
function fotoMeta(v: unknown, r: string): FotoMeta {
  const o = objeto(v, r);
  return {
    id: id(o.id, r + ".id"),
    animalId: id(o.animalId, r + ".animalId"),
    fecha: fecha(o.fecha, r + ".fecha"),
    // Igual que antes: nota y creado podían faltar.
    nota: o.nota === undefined ? "" : texto(o.nota, r + ".nota", LIMITES.foto.nota),
    creado: o.creado === undefined ? Date.now() : numero(o.creado, r + ".creado"),
  };
}
function foto(v: unknown, r: string): FotoRespaldo {
  const o = objeto(v, r);
  return {
    ...fotoMeta(o, r),
    data:
      typeof o.data !== "string"
        ? fallo(r + ".data", "la foto no es una data URL")
        : o.data.length > MAX_FOTO
          ? fallo(r + ".data", "la foto es demasiado grande")
          : DATA_URL.test(o.data)
            ? o.data
            : fallo(r + ".data", "la foto no es una data URL de JPEG"),
  };
}
/** Valida cada fila con `fn` y rechaza ids repetidos dentro de la misma tabla. */
function filas<T extends { id: string }>(
  v: unknown,
  nombre: string,
  fn: (x: unknown, r: string) => T,
): T[] {
  const vistos = new Set<string>(),
    l = lista(v, nombre);
  if (l.length > MAX_FILAS) fallo(nombre, "demasiadas filas");
  return l.map((x, i) => {
    const fila = fn(x, nombre + "[" + i + "]");
    if (vistos.has(fila.id)) fallo(nombre + "[" + i + "].id", "id repetido");
    vistos.add(fila.id);
    return fila;
  });
}

/** Revisa un respaldo ya leído con JSON.parse. Devuelve una copia limpia o lanza RespaldoInvalido. */
export function validarRespaldo(v: unknown): RespaldoV1 {
  const o = objeto(v, "respaldo");
  if (o.app !== "mi-ganado") fallo("app", "no es un respaldo de Mi Ganado");
  revisarVersion(o.version, 1);
  return {
    app: "mi-ganado",
    version: 1,
    fecha: o.fecha === undefined ? "" : texto(o.fecha, "fecha", 40),
    animals: filas(o.animals, "animals", animalTexto),
    // events y reminders podían faltar en respaldos viejos: igual que antes, cuentan como vacíos.
    events: o.events === undefined ? [] : filas(o.events, "events", eventoTexto),
    reminders: o.reminders === undefined ? [] : filas(o.reminders, "reminders", recordatorio),
    photos: filas(o.photos, "photos", foto),
  };
}

/** Revisa el datos.json de un respaldo v2 (ZIP). Las fotos se revisan aparte, al leerlas. */
export function validarDatosV2(v: unknown): DatosV2 {
  const o = objeto(v, "datos");
  if (o.app !== "mi-ganado") fallo("app", "no es un respaldo de Mi Ganado");
  revisarVersion(o.version, 2);
  return {
    app: "mi-ganado",
    version: 2,
    fecha: texto(o.fecha, "fecha", 40),
    animals: filas(o.animals, "animals", animalTexto),
    events: filas(o.events, "events", eventoTexto),
    reminders: filas(o.reminders, "reminders", recordatorio),
    photos: filas(o.photos, "photos", fotoMeta),
  };
}

/**
 * Revisa el datos.json de un respaldo v3: como el v2, más la tabla de potreros. Cada potreroId de
 * animales y registros es "" o un potrero del mismo archivo (si no, el archivo está dañado).
 * Dos potreros con el mismo nombre se aceptan: la app no los crea, pero rechazar el archivo por eso
 * dejaría sin poder restaurar.
 */
export function validarDatosV3(v: unknown): DatosV3 {
  const o = objeto(v, "datos");
  if (o.app !== "mi-ganado") fallo("app", "no es un respaldo de Mi Ganado");
  revisarVersion(o.version, 3);
  return cuerpoV3(o);
}
/**
 * Lo que el v3 a v6 tienen en común: todo menos las cuentas (y el origen, desde el v5). `potreroFila`:
 * cómo se revisa cada potrero (desde el v6, con alquiler y archivado).
 */
function cuerpoV3<P extends { id: string } = PotreroSinArchivo>(
  o: Obj,
  conOrigen = false,
  potreroFila: (v: unknown, r: string) => P = potrero as unknown as (v: unknown, r: string) => P,
): Omit<DatosV3, "potreros"> & { potreros: P[] } {
  const potreros = filas(o.potreros, "potreros", potreroFila),
    ids = new Set(potreros.map((p) => p.id));
  return {
    app: "mi-ganado",
    version: 3,
    fecha: texto(o.fecha, "fecha", 40),
    potreros,
    animals: filas(
      o.animals,
      "animals",
      (x, r) => filaAnimal(x, r, potreroId(r, ids), conOrigen) as unknown as Animal,
    ),
    events: filas(
      o.events,
      "events",
      (x, r) => filaEvento(x, r, potreroId(r, ids)) as unknown as Evento,
    ),
    reminders: filas(o.reminders, "reminders", recordatorio),
    photos: filas(o.photos, "photos", fotoMeta),
  };
}

/**
 * Revisa el datos.json de un respaldo v4: como el v3, más las cuentas. Cada movimiento apunta a una
 * categoría fija o a una propia del mismo archivo, del mismo tipo.
 */
export function validarDatosV4(v: unknown): DatosV4 {
  const o = objeto(v, "datos");
  if (o.app !== "mi-ganado") fallo("app", "no es un respaldo de Mi Ganado");
  revisarVersion(o.version, 4);
  const categorias = filas(o.categorias, "categorias", categoria);
  return {
    ...cuerpoV3(o),
    version: 4,
    categorias,
    movimientos: filas(o.movimientos, "movimientos", (x, r) => movimiento(x, r, categorias)),
  };
}

/**
 * Revisa el datos.json de un respaldo v5: como el v4, más el origen de cada animal y las ventas.
 * Compras, ventas e ingresos se apuntan entre sí y tienen que cuadrar (si no, DANADO):
 * - el gasto de compra es `compra_<animalId>`, «Compra de animales», de un animal del archivo;
 * - el ingreso de una venta es `venta_<ventaId>`, «Venta de animales», de una venta del archivo,
 *   con su fecha y su total, y cada venta tiene el suyo;
 * - un animal está en una sola línea de una sola venta.
 */
export function validarDatosV5(v: unknown): DatosV5 {
  const o = objeto(v, "datos");
  if (o.app !== "mi-ganado") fallo("app", "no es un respaldo de Mi Ganado");
  revisarVersion(o.version, 5);
  const base = cuerpoV3(o, true);
  const animals = base.animals as Animal[];
  const animalIds = new Set(animals.map((a) => a.id));
  const categorias = filas(o.categorias, "categorias", categoria);
  const ventas = ventasDe(o);
  const ventasPorId = new Map(ventas.map((x) => [x.id, x]));
  const movimientos = filas(o.movimientos, "movimientos", (x, r) =>
    movimiento(x, r, categorias, (m, rm) => ligadoV5(m, rm, animalIds, ventasPorId)),
  );
  conIngreso(ventas, movimientos);
  return {
    app: "mi-ganado",
    version: 5,
    fecha: base.fecha,
    potreros: base.potreros,
    animals,
    events: base.events,
    reminders: base.reminders,
    categorias,
    movimientos,
    ventas,
    photos: base.photos,
  };
}
/** Las ventas del archivo: un animal en una sola venta. */
function ventasDe(o: Obj) {
  const ventas = filas(o.ventas, "ventas", venta);
  const dos = animalEnDosVentas(ventas);
  if (dos) fallo("ventas", "el animal " + dos.linea.animalId + " está en dos ventas");
  return ventas;
}
/** Cada venta tiene su ingreso. */
function conIngreso(ventas: Venta[], movimientos: Movimiento[]) {
  const ids = new Set(movimientos.map((m) => m.id));
  ventas.forEach((x, i) => {
    if (!ids.has(x.movimientoId)) fallo("ventas[" + i + "]", "la venta no tiene su ingreso");
  });
}
/** Compra y venta (desde el v5): el movimiento apunta a su animal o a su venta y cuadra con ella. */
function ligadoV5(
  m: Movimiento,
  r: string,
  animalIds: Set<string>,
  ventasPorId: Map<string, Venta>,
) {
  if (m.origen === "compra") {
    if (m.tipo !== "gasto" || m.categoriaId !== CAT_COMPRA)
      fallo(r + ".categoriaId", "una compra va en «Compra de animales»");
    if (!ID.test(m.animalId) || !animalIds.has(m.animalId))
      fallo(r + ".animalId", "el animal no está en el respaldo");
    if (m.id !== idCompra(m.animalId)) fallo(r + ".id", "no es el de la compra del animal");
    if (m.refId !== "") fallo(r + ".refId", "va vacío");
  } else {
    const x = ventasPorId.get(m.refId);
    if (!x) fallo(r + ".refId", "la venta no está en el respaldo");
    if (m.tipo !== "ingreso" || m.categoriaId !== CAT_VENTA)
      fallo(r + ".categoriaId", "una venta va en «Venta de animales»");
    if (m.id !== x!.movimientoId) fallo(r + ".id", "no es el ingreso de la venta");
    if (m.monto !== x!.total) fallo(r + ".monto", "no es el total de la venta");
    if (m.fecha !== x!.fecha) fallo(r + ".fecha", "no es la fecha de la venta");
    if (m.animalId !== "") fallo(r + ".animalId", "va vacío");
  }
}

/**
 * Revisa el datos.json de un respaldo v6: como el v5, con los potreros alquilados y archivados y los
 * pagos de alquiler. Pago y gasto se apuntan entre sí (si no, DANADO): cada pago tiene su gasto
 * «Alquiler de potrero» con el mismo id, su monto y su fecha, y cada gasto de alquiler, su pago.
 */
export function validarDatosV6(v: unknown): DatosV6 {
  const o = objeto(v, "datos");
  if (o.app !== "mi-ganado") fallo("app", "no es un respaldo de Mi Ganado");
  revisarVersion(o.version, 6);
  const base = cuerpoV3(o, true, potreroV6);
  const categorias = filas(o.categorias, "categorias", categoria);
  const ventas = ventasDe(o);
  const potreros = new Map(base.potreros.map((p) => [p.id, p]));
  const pagosAlquiler = filas(o.pagosAlquiler, "pagosAlquiler", (x, r) =>
    pagoAlquiler(x, r, potreros),
  );
  const pagos = new Map(pagosAlquiler.map((x) => [x.id, x]));
  const animalIds = new Set(base.animals.map((a) => a.id));
  const ventasPorId = new Map(ventas.map((x) => [x.id, x]));
  const ligado = (m: Movimiento, r: string) => {
    if (m.origen !== "alquiler") return ligadoV5(m, r, animalIds, ventasPorId);
    const pg = pagos.get(m.refId);
    if (!pg) fallo(r + ".refId", "el pago no está en el respaldo");
    if (m.tipo !== "gasto" || m.categoriaId !== CAT_ALQUILER)
      fallo(r + ".categoriaId", "un pago va en «Alquiler de potrero»");
    if (m.id !== pg!.movimientoId) fallo(r + ".id", "no es el gasto del pago");
    if (m.monto !== pg!.monto) fallo(r + ".monto", "no es lo pagado");
    if (m.fecha !== pg!.fechaPago) fallo(r + ".fecha", "no es la fecha del pago");
    if (m.animalId !== "") fallo(r + ".animalId", "va vacío");
  };
  const movimientos = filas(o.movimientos, "movimientos", (x, r) =>
    movimiento(x, r, categorias, ligado, ["manual", "compra", "venta", "alquiler"]),
  );
  conIngreso(ventas, movimientos);
  const ids = new Set(movimientos.map((m) => m.id));
  pagosAlquiler.forEach((x, i) => {
    if (!ids.has(x.movimientoId)) fallo("pagosAlquiler[" + i + "]", "el pago no tiene su gasto");
  });
  return {
    app: "mi-ganado",
    version: 6,
    fecha: base.fecha,
    potreros: base.potreros,
    animals: base.animals as Animal[],
    events: base.events,
    reminders: base.reminders,
    categorias,
    movimientos,
    ventas,
    pagosAlquiler,
    photos: base.photos,
  };
}

/** datos.json de un ZIP: v2 a v5 (respaldos de antes) o v6. */
export function validarDatos(v: unknown): DatosV2 | DatosV3 | DatosV4 | DatosV5 | DatosV6 {
  const version = (v as { version?: unknown } | null)?.version;
  return version === 2
    ? validarDatosV2(v)
    : version === 3
      ? validarDatosV3(v)
      : version === 4
        ? validarDatosV4(v)
        : version === 5
          ? validarDatosV5(v)
          : validarDatosV6(v);
}
