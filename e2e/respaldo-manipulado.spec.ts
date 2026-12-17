// Respaldos manipulados, uno por tipo de ataque: se arman aquí con el mismo escritor de ZIP de la app
// y se eligen en «Restaurar» como lo haría el ganadero. Lo que es válido se restaura y no ejecuta
// nada en ninguna pantalla; lo que no, se rechaza con un mensaje y no cambia nada. Los ataques al
// formato ZIP en sí (tamaños, CRC, huecos) ya están en tests/zip.test.ts y no se repiten aquí.
import { expect, test, type Page } from "@playwright/test";
import { crearZip } from "../src/backup/zip";
import {
  abrirApp,
  abrirFicha,
  agregarAnimal,
  archivoEnMemoria,
  elegirRespaldo,
  hoja,
  irALista,
  mensaje,
  pestana,
  titulo,
  tocarEnHoja,
} from "./ayudas";
import { revisar, seVeTalCual, vigilar } from "./vigilar";

const FECHA = new Date("2026-03-01T12:00:00Z");
/** Carga con la marca del campo, como en inyeccion.spec.ts. */
const X = (campo: string) => `<img src=x onerror="__xss.push('${campo}')">`;

/** Un JPEG de verdad, dibujado por el navegador (la app lo vuelve a codificar al restaurar). */
async function jpeg(page: Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 48;
    const g = c.getContext("2d")!;
    g.fillStyle = "#7a5230";
    g.fillRect(0, 0, 64, 48);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  return Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
}

/** datos.json de un respaldo v2 con un animal, un registro, un recordatorio y una foto. */
function datos(cambio: (d: Record<string, any>) => void = () => {}) {
  const d: Record<string, any> = {
    app: "mi-ganado",
    version: 2,
    fecha: FECHA.toISOString(),
    animals: [
      {
        id: "a1",
        creado: 1,
        portadaId: "p1",
        arete: "77",
        nombre: "Lucero",
        areteOficial: "",
        sexo: "H",
        raza: "",
        nacimiento: "",
        madre: "",
        padre: "",
        potrero: "",
        estado: "finca",
        estadoFecha: "",
        estadoNota: "",
        notas: "",
      },
    ],
    events: [
      {
        id: "e1",
        animalId: "a1",
        tipo: "Nota",
        fecha: "2026-02-01",
        detalle: "Sana",
        peso: "",
        potrero: "",
        creado: 1,
      },
    ],
    reminders: [
      {
        id: "r1",
        animalId: "a1",
        fecha: "2026-03-20",
        texto: "Pesar",
        hecho: false,
        hechoFecha: null,
        creado: 1,
      },
    ],
    photos: [{ id: "p1", animalId: "a1", fecha: "2026-02-01", nota: "", creado: 1 }],
  };
  cambio(d);
  return d;
}
const zip = async (d: object, fotos: { nombre: string; datos: Uint8Array }[]) =>
  archivoEnMemoria(
    "mi-ganado-respaldo-2026-03-01.zip",
    await crearZip(
      [{ nombre: "datos.json", datos: new TextEncoder().encode(JSON.stringify(d)) }, ...fotos],
      FECHA,
    ),
  );

/** Celular con un animal propio, para comprobar que un respaldo rechazado no cambia nada. */
async function celularConDatos(page: Page) {
  const dialogos = await vigilar(page);
  const errores = await abrirApp(page);
  await agregarAnimal(page, { arete: "1", nombre: "Propia" });
  return { dialogos, errores };
}
/** El respaldo se rechazó con `motivo`, nada se ejecutó y el animal propio sigue igual, solo. */
async function rechazado(page: Page, caso: string, motivo: RegExp, dialogos: string[]) {
  await expect(hoja(page), `[${caso}] no dijo por qué se rechazó el archivo`).toContainText(motivo);
  await expect(hoja(page), `[${caso}] no dijo que no cambió nada`).toContainText(
    "No se cambió nada.",
  );
  await revisar(page, caso + " · mensaje", dialogos);
  await tocarEnHoja(page, "Entendido");
  await irALista(page);
  await expect(
    page.locator("#lista .card .t"),
    `[${caso}] cambiaron los datos del celular`,
  ).toHaveText(["Arete 1"]);
  await revisar(page, caso + " · lista", dialogos);
}
const DANADO = /no es un respaldo válido de Mi Ganado o está dañado/;

test("respaldo válido con HTML en todos los textos: se restaura y no se ejecuta nada en ninguna pantalla", async ({
  page,
}) => {
  const dialogos = await vigilar(page);
  const errores = await abrirApp(page);
  const textos = {
    arete: X("arete"),
    nombre: X("nombre"),
    areteOficial: X("areteOficial"),
    raza: X("raza"),
    madre: X("madre"),
    padre: X("padre"),
    potrero: X("potrero"),
    notas: X("notas"),
  };
  const d = datos((d) => {
    Object.assign(d.animals[0], textos);
    Object.assign(d.events[0], {
      tipo: "Cambio de potrero",
      detalle: X("detalle"),
      potrero: X("potreroRegistro"),
    });
    d.reminders[0].texto = X("recordatorio");
    d.photos[0].nota = X("notaFoto");
  });
  await elegirRespaldo(page, await zip(d, [{ nombre: "fotos/p1.jpg", datos: await jpeg(page) }]));
  await revisar(page, "hoja de restaurar", dialogos);
  await tocarEnHoja(page, "Reemplazar todo lo que hay ahora");
  await expect(mensaje(page)).toHaveText("Respaldo restaurado");

  await irALista(page);
  await revisar(page, "lista", dialogos);
  await seVeTalCual(page, "lista", "nombre", textos.nombre);

  await page.locator("#lista .card").first().click();
  await expect(titulo(page), "[ficha] campo «arete»: el título no lo muestra tal cual").toHaveText(
    "Arete " + textos.arete,
  );
  await revisar(page, "ficha", dialogos);
  for (const [campo, t] of Object.entries(textos))
    if (campo !== "arete" && campo !== "potrero") await seVeTalCual(page, "ficha", campo, t);
  await seVeTalCual(page, "ficha · historial", "detalle", X("detalle"));
  await seVeTalCual(page, "ficha · historial", "potrero del registro", X("potreroRegistro"));
  await seVeTalCual(page, "ficha · pendientes", "recordatorio", X("recordatorio"));

  await page.locator("#app .hero").click();
  await expect(page.locator("#lbc"), "[visor] campo «nota»: no se ve tal cual").toContainText(
    X("notaFoto"),
  );
  await revisar(page, "visor", dialogos);
  await page.keyboard.press("Escape");

  await page.locator(".acts-ficha").getByRole("button", { name: "Editar" }).click();
  await revisar(page, "formulario de edición", dialogos);
  await expect(page.getByLabel("Notas"), "[formulario de edición] campo «Notas»").toHaveValue(
    textos.notas,
  );

  await pestana(page, "Pendientes");
  await revisar(page, "Pendientes", dialogos);
  await seVeTalCual(page, "Pendientes", "recordatorio", X("recordatorio"));
  expect(errores, "Errores de JavaScript en la página").toEqual([]);
});

test("id con HTML: se rechaza y no cambia nada", async ({ page }) => {
  const { dialogos } = await celularConDatos(page);
  const d = datos((d) => {
    d.animals[0].id = `a1"><img src=x onerror="__xss.push('id')">`;
    d.events = [];
    d.reminders = [];
    d.photos = [];
    d.animals[0].portadaId = null;
  });
  await elegirRespaldo(page, await zip(d, []));
  await rechazado(page, "id con HTML", DANADO, dialogos);
});

test("fecha con HTML: se rechaza y no cambia nada", async ({ page }) => {
  const { dialogos } = await celularConDatos(page);
  const d = datos((d) => {
    d.animals[0].nacimiento = `2026-01-01"><img src=x onerror="__xss.push('fecha')">`;
  });
  await elegirRespaldo(page, await zip(d, [{ nombre: "fotos/p1.jpg", datos: await jpeg(page) }]));
  await rechazado(page, "fecha con HTML", DANADO, dialogos);
});

test("una «foto» que en realidad es HTML o SVG con script: se rechaza y no cambia nada", async ({
  page,
}) => {
  const { dialogos } = await celularConDatos(page);
  const disfraces = {
    HTML: `<html><body><script>parent.__xss.push('foto')</script></body></html>`,
    SVG: `<svg xmlns="http://www.w3.org/2000/svg" onload="__xss.push('foto')"><script>__xss.push('foto')</script></svg>`,
  };
  for (const [tipo, contenido] of Object.entries(disfraces)) {
    await elegirRespaldo(
      page,
      await zip(datos(), [{ nombre: "fotos/p1.jpg", datos: new TextEncoder().encode(contenido) }]),
    );
    // Se revisa la foto ya al elegir «Reemplazar»: la hoja de restaurar sale y luego el error.
    await tocarEnHoja(page, "Reemplazar todo lo que hay ahora");
    await tocarEnHoja(page, "Reemplazar sin guardar");
    await rechazado(
      page,
      `foto que es ${tipo}`,
      /El respaldo está dañado|no es un respaldo válido/,
      dialogos,
    );
  }
});

test("nombres de archivo con ../ o fuera de fotos/: se rechaza y no cambia nada", async ({
  page,
}) => {
  const { dialogos } = await celularConDatos(page);
  for (const nombre of ["fotos/../index.html", "../sw.js", "fotos/p1.jpg/../../x.html"]) {
    await elegirRespaldo(
      page,
      await zip(datos(), [
        { nombre: "fotos/p1.jpg", datos: await jpeg(page) },
        { nombre, datos: new TextEncoder().encode("<script>__xss.push('nombre')</script>") },
      ]),
    );
    await rechazado(page, `entrada «${nombre}»`, DANADO, dialogos);
  }
});

test("respaldo de antes (JSON) con foto text/html o image/svg+xml: se rechaza y no cambia nada", async ({
  page,
}) => {
  const { dialogos } = await celularConDatos(page);
  for (const tipo of ["text/html", "image/svg+xml"]) {
    const contenido = btoa(
      `<svg xmlns="http://www.w3.org/2000/svg" onload="__xss.push('dataURL')"><script>__xss.push('dataURL')</script></svg>`,
    );
    const v1 = {
      ...datos(),
      version: 1,
      photos: [
        {
          id: "p1",
          animalId: "a1",
          fecha: "2026-02-01",
          nota: "",
          creado: 1,
          data: `data:${tipo};base64,${contenido}`,
        },
      ],
    };
    await elegirRespaldo(
      page,
      await archivoEnMemoria("mi-ganado-respaldo.json", JSON.stringify(v1), "application/json"),
    );
    await rechazado(page, `foto ${tipo} en JSON`, DANADO, dialogos);
  }
});

test("__proto__ y constructor en el respaldo: no contaminan la página", async ({ page }) => {
  const dialogos = await vigilar(page);
  await abrirApp(page);
  const d = datos();
  // Texto a mano: JSON.stringify no escribiría la clave __proto__.
  const texto = JSON.stringify(d)
    .replace(
      '"app":',
      '"__proto__":{"contaminado":"sí"},"constructor":{"prototype":{"contaminado":"sí"}},"app":',
    )
    .replace('"arete":"77"', '"__proto__":{"contaminado":"sí"},"arete":"77"');
  const archivo = await crearZip(
    [
      { nombre: "datos.json", datos: new TextEncoder().encode(texto) },
      { nombre: "fotos/p1.jpg", datos: await jpeg(page) },
    ],
    FECHA,
  );
  await elegirRespaldo(page, await archivoEnMemoria("mi-ganado-respaldo-2026-03-01.zip", archivo));
  await tocarEnHoja(page, "Reemplazar todo lo que hay ahora");
  await expect(mensaje(page)).toHaveText("Respaldo restaurado");
  await abrirFicha(page, "77", "Arete 77");
  await revisar(page, "ficha después de __proto__", dialogos);
});

test("una página HTML con nombre .zip: «no es un respaldo de Mi Ganado» y no cambia nada", async ({
  page,
}) => {
  const { dialogos } = await celularConDatos(page);
  await elegirRespaldo(
    page,
    await archivoEnMemoria(
      "mi-ganado-respaldo-2026-03-01.zip",
      `<!DOCTYPE html><script>__xss.push('archivo')</script>`,
    ),
  );
  await rechazado(page, "HTML con nombre .zip", /no es un respaldo de Mi Ganado/, dialogos);
});
