// @vitest-environment jsdom
// Versión nueva de la app: se avisa con «Actualizar», nunca se recarga sola, y el aviso no sale
// durante un respaldo, una restauración, una hoja abierta o el formulario de animal.
import { expect, test, vi } from "vitest";
// jsdom no tiene canvas: la foto «no se puede abrir», como una HEIC en Android. Basta para ver el trabajo.
vi.mock("../src/photos/process", async (orig) => {
  const o = await orig<typeof import("../src/photos/process")>();
  return {
    ...o,
    procesarFoto: async () => {
      throw new o.FotoIlegible();
    },
  };
});
import { crearActualizador, CADA_REVISION, type ContenedorSW, type RegistroSW } from "../src/pwa";
import {
  montarAvisoVersion,
  puedeAvisar,
  avisoVersionHTML,
  TEXTO_VERSION,
  type Pantalla,
  type VistaAviso,
} from "../src/ui/version";
import {
  empezarTrabajo,
  conTrabajo,
  hayTrabajo,
  avisarCambio,
  alCambiar,
} from "../src/lib/ocupado";
import CONFIG from "../vite.config.ts?raw";
import { ir, montarApp, tocar } from "./a11y-entorno";
import { hastaQue } from "./helpers";
import { S, ui } from "../src/state";
import { initPhotoInputs } from "../src/photos/intake";
import { initRestoreInput } from "../src/backup/restore";
import { sheet, closeSheet, cerrarHojas } from "../src/ui/sheet";
import { openLightbox, cerrarVisor } from "../src/ui/lightbox";

/** Service worker falso: estado y mensajes recibidos. */
class SWFalso extends EventTarget {
  mensajes: unknown[] = [];
  constructor(public state: string) {
    super();
  }
  postMessage(m: unknown) {
    this.mensajes.push(m);
  }
  pasarA(s: string) {
    this.state = s;
    this.dispatchEvent(new Event("statechange"));
  }
}
class Contenedor extends EventTarget implements ContenedorSW {
  controller: ServiceWorker | null = null;
}
class Registro extends EventTarget implements RegistroSW {
  waiting: ServiceWorker | null = null;
  installing: ServiceWorker | null = null;
  update = vi.fn(async () => undefined);
}
const sw = (s: string) => new SWFalso(s) as unknown as ServiceWorker;

function armar(controlada = true) {
  const c = new Contenedor(),
    r = new Registro();
  if (controlada) c.controller = sw("activated");
  let t = 1_000_000;
  const o = { recargar: vi.fn(), alHayNueva: vi.fn() };
  const a = crearActualizador({ sw: c, reg: r, ahora: () => t, ...o });
  /** Llega una versión nueva: se instala y queda esperando. */
  const llega = () => {
    const w = new SWFalso("installing");
    r.installing = w as unknown as ServiceWorker;
    r.dispatchEvent(new Event("updatefound"));
    r.installing = null;
    r.waiting = w as unknown as ServiceWorker;
    w.pasarA("installed");
    return w;
  };
  return {
    c,
    r,
    a,
    o,
    llega,
    pasar: (ms: number) => {
      t += ms;
    },
  };
}

test("una versión nueva que llega y espera avisa; la primera instalación no", () => {
  const x = armar();
  expect(x.a.hayNueva()).toBe(false);
  x.llega();
  expect(x.o.alHayNueva).toHaveBeenCalledTimes(1);
  expect(x.a.hayNueva()).toBe(true);

  const primera = armar(false); // sin controller: es la primera visita
  primera.llega();
  expect(primera.o.alHayNueva).not.toHaveBeenCalled();
  expect(primera.a.hayNueva()).toBe(false);
});

test("si ya había una versión esperando al abrir, avisa enseguida", () => {
  const c = new Contenedor(),
    r = new Registro();
  c.controller = sw("activated");
  r.waiting = sw("installed");
  const alHayNueva = vi.fn();
  crearActualizador({ sw: c, reg: r, ahora: () => 0, recargar: vi.fn(), alHayNueva });
  expect(alHayNueva).toHaveBeenCalledTimes(1);
});

test("nunca recarga sola: un cambio de versión sin pedirlo no recarga", () => {
  const x = armar();
  x.llega();
  x.c.dispatchEvent(new Event("controllerchange")); // por ejemplo, otra ventana tocó Actualizar
  expect(x.o.recargar).not.toHaveBeenCalled();
});

test("Actualizar manda SKIP_WAITING y recarga una sola vez cuando la versión nueva ya manda", () => {
  const x = armar();
  const w = x.llega();
  x.a.actualizar();
  expect(w.mensajes).toEqual([{ type: "SKIP_WAITING" }]);
  expect(x.o.recargar).not.toHaveBeenCalled();
  x.c.dispatchEvent(new Event("controllerchange"));
  expect(x.o.recargar).toHaveBeenCalledTimes(1);
});

test("revisa al volver a la app como mucho una vez por hora; un fallo de red no rompe nada", () => {
  const x = armar();
  x.a.revisar();
  expect(x.r.update).not.toHaveBeenCalled(); // recién abierta: el navegador ya revisó
  x.pasar(CADA_REVISION);
  x.a.revisar();
  x.a.revisar();
  expect(x.r.update).toHaveBeenCalledTimes(1);
  x.r.update.mockImplementation(async () => {
    throw new Error("sin red");
  });
  x.a.revisar(true);
  x.r.update.mockImplementation(() => new Promise(() => {})); // señal mala: nunca responde
  x.a.revisar(true);
  expect(x.r.update).toHaveBeenCalledTimes(3);
});

const LIBRE: Pantalla = { trabajo: false, hojas: 0, visor: false, ruta: "" };

test("cuándo se puede avisar: cada caso", () => {
  expect(puedeAvisar(LIBRE)).toBe(true);
  expect(puedeAvisar({ ...LIBRE, ruta: "pendientes" })).toBe(true);
  expect(puedeAvisar({ ...LIBRE, ruta: "animal-abc" })).toBe(true);
  expect(puedeAvisar({ ...LIBRE, trabajo: true })).toBe(false); // respaldo, restauración o fotos
  expect(puedeAvisar({ ...LIBRE, hojas: 1 })).toBe(false); // registro, recordatorio, progreso, preguntas
  expect(puedeAvisar({ ...LIBRE, visor: true })).toBe(false);
  expect(puedeAvisar({ ...LIBRE, ruta: "nuevo" })).toBe(false); // formulario de animal
  expect(puedeAvisar({ ...LIBRE, ruta: "editar-abc" })).toBe(false);
  expect(puedeAvisar({ ...LIBRE, ruta: "registrar" })).toBe(false); // registrar a varios a medias
  expect(puedeAvisar({ ...LIBRE, ruta: "registrar-pt-abc" })).toBe(false);
});

/** Aviso con pantalla y vista falsas. */
function aviso(hayNueva = true) {
  const p: Pantalla = { ...LIBRE };
  let visible = false,
    tocar: (b: "luego" | "ya") => void = () => {},
    volver = () => {};
  const vista: VistaAviso = {
    mostrar: (v) => {
      visible = v;
    },
    alTocar: (f) => {
      tocar = f;
    },
    alVolver: (f) => {
      volver = f;
    },
  };
  const a = { hayNueva: () => hayNueva, revisar: vi.fn(), actualizar: vi.fn() };
  const refrescar = montarAvisoVersion(a, () => ({ ...p, trabajo: hayTrabajo() }), vista);
  refrescar();
  return {
    p,
    a,
    visto: () => visible,
    tocar: (b: "luego" | "ya") => tocar(b),
    volver: () => volver(),
    refrescar,
  };
}

test("durante un respaldo o una restauración el aviso no sale, y sale al terminar", async () => {
  const x = aviso();
  expect(x.visto()).toBe(true);
  const fin = empezarTrabajo(); // crear respaldo
  expect(x.visto()).toBe(false);
  fin();
  fin(); // llamarlo de más no descuenta otro trabajo
  expect(x.visto()).toBe(true);
  let durante: boolean | null = null;
  await conTrabajo(async () => {
    durante = x.visto();
  }); // restaurar
  expect(durante).toBe(false);
  expect(x.visto()).toBe(true);
  await expect(
    conTrabajo(async () => {
      throw new Error("falló");
    }),
  ).rejects.toThrow();
  expect(hayTrabajo()).toBe(false);
  expect(x.visto()).toBe(true);
});

test("con el formulario de animal o una hoja abierta (registro a medio llenar) no sale", () => {
  const x = aviso();
  x.p.ruta = "nuevo";
  avisarCambio();
  expect(x.visto()).toBe(false);
  x.p.ruta = "editar-abc";
  avisarCambio();
  expect(x.visto()).toBe(false);
  x.p.ruta = "animal-abc";
  x.p.hojas = 1;
  avisarCambio();
  expect(x.visto()).toBe(false);
  x.p.hojas = 0;
  x.p.visor = true;
  avisarCambio();
  expect(x.visto()).toBe(false);
  x.p.visor = false;
  avisarCambio();
  expect(x.visto()).toBe(true);
});

test("Actualizar solo actúa si en ese momento no hay nada en curso", () => {
  const x = aviso();
  const fin = empezarTrabajo();
  x.tocar("ya");
  expect(x.a.actualizar).not.toHaveBeenCalled();
  fin();
  x.tocar("ya");
  expect(x.a.actualizar).toHaveBeenCalledTimes(1);
  expect(x.visto()).toBe(false);
});

test("Más tarde lo esconde hasta volver a la app", () => {
  const x = aviso();
  x.tocar("luego");
  expect(x.visto()).toBe(false);
  avisarCambio();
  expect(x.visto()).toBe(false);
  x.volver();
  expect(x.visto()).toBe(true);
  expect(x.a.actualizar).not.toHaveBeenCalled();
});

test("sin versión nueva no hay aviso; el texto es claro y con dos botones", () => {
  expect(aviso(false).visto()).toBe(false);
  expect(avisoVersionHTML()).toContain(TEXTO_VERSION);
  expect(avisoVersionHTML()).toContain('data-v="ya">Actualizar</button>');
  expect(avisoVersionHTML()).toContain('data-v="luego">Más tarde</button>');
});

test("el service worker no se activa solo: modo prompt y sin skipWaiting", () => {
  expect(CONFIG).toContain('registerType: "prompt"');
  expect(CONFIG).toContain("skipWaiting: false");
  expect(CONFIG).not.toContain("skipWaiting: true");
});

// La app de verdad en jsdom: los trabajos largos y los cambios de pantalla que el aviso tiene que ver.
let appLista = false;
async function app() {
  await montarApp();
  if (!appLista) {
    initPhotoInputs();
    initRestoreInput();
    appLista = true;
  }
  cerrarHojas();
  cerrarVisor();
}
/** Espera a que termine el trabajo en curso (como mucho ~2 s). */
async function sinTrabajo() {
  // Antes seguía en silencio al pasar el tope: ahora falla diciendo qué faltó.
  await hastaQue(() => !hayTrabajo(), "terminar el trabajo en curso");
}
/** Elige `archivo` en el input `sel`, como lo hace el usuario. */
function elegir(sel: string, archivo: File) {
  const input = document.querySelector<HTMLInputElement>(sel)!;
  Object.defineProperty(input, "files", { configurable: true, value: [archivo] });
  input.dispatchEvent(new Event("change"));
}
/** Cuenta cuántas veces se avisa un cambio mientras corre `f`. */
async function cambiosDurante(f: () => unknown) {
  let n = 0;
  const dejar = alCambiar(() => {
    n++;
  });
  try {
    await f();
  } finally {
    dejar();
  }
  return n;
}

test("preparar un respaldo cuenta como trabajo hasta que termina", async () => {
  await app();
  S.photos = [];
  await ir("ajustes");
  tocar('[data-act="bk-prepare"]');
  expect(hayTrabajo()).toBe(true);
  await sinTrabajo();
  expect(hayTrabajo()).toBe(false);
});

test("restaurar un archivo cuenta como trabajo hasta que termina, aunque el archivo no sirva", async () => {
  await app();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  elegir("#inRestore", new File(["no es un respaldo"], "respaldo.zip"));
  expect(hayTrabajo()).toBe(true);
  await sinTrabajo();
  expect(hayTrabajo()).toBe(false);
  vi.restoreAllMocks();
});

test("recibir fotos de la cámara o la galería cuenta como trabajo hasta que termina", async () => {
  await app();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  for (const sel of ["#inCam", "#inGal"]) {
    ui.target = { type: "animal", id: "a1" };
    elegir(sel, new File(["x"], "foto.jpg", { type: "image/jpeg" }));
    expect(hayTrabajo(), sel).toBe(true);
    await sinTrabajo();
    expect(hayTrabajo(), sel).toBe(false);
    cerrarHojas();
  }
  vi.restoreAllMocks();
});

test("abrir y cerrar una hoja o el visor, y cambiar de pantalla, avisan el cambio", async () => {
  await app();
  let o: HTMLElement | undefined;
  expect(
    await cambiosDurante(() => {
      o = sheet("<p>Hoja</p>").parentElement!;
    }),
  ).toBe(1);
  expect(await cambiosDurante(() => closeSheet(o))).toBe(1);
  expect(await cambiosDurante(() => openLightbox("a1", "p1"))).toBe(1);
  expect(document.querySelector(".lb")).not.toBeNull();
  expect(await cambiosDurante(() => cerrarVisor())).toBe(1);
  await ir("");
  expect(await cambiosDurante(() => ir("pendientes"))).toBeGreaterThan(0);
});
