import { fmt, edad } from "../lib/dates";
import { esc } from "../lib/dom";
import { SEXO } from "../model/constants";
import { byId, photosOf, coverOf, nombreA, nombrePotrero } from "../model/queries";
import { thumbURL } from "../photos/urls";
import { S } from "../state";
import { IC, ph_svg } from "../ui/icons";
import { remRow } from "./common";
import { plural } from "../lib/text";

export function viewAnimal(id: string | null) {
  const a = byId(id);
  if (!a)
    return '<header class="top"><button class="back" data-act="go" data-v="" aria-label="Volver">‹</button><h1>No encontrado</h1></header>';
  const ph = photosOf(id),
    c = coverOf(a);
  const evs = S.events
    .filter((e) => e.animalId === id)
    .sort((x, y) => y.fecha.localeCompare(x.fecha) || y.creado - x.creado);
  const rems = S.reminders.filter((r) => r.animalId === id);
  const pend = rems.filter((r) => !r.hecho).sort((x, y) => x.fecha.localeCompare(y.fecha)),
    hechos = rems.filter((r) => r.hecho).sort((x, y) => y.fecha.localeCompare(x.fecha));
  const peso = evs.find((e) => e.tipo === "Peso" && e.peso);
  const dd = [
    ["Arete oficial", a.areteOficial],
    ["Nombre", a.nombre],
    ["Sexo", SEXO[a.sexo]],
    ["Raza", a.raza],
    ["Nacimiento", a.nacimiento ? fmt(a.nacimiento) + " (" + edad(a.nacimiento) + ")" : ""],
    ["Madre", a.madre],
    ["Padre", a.padre],
    ["Potrero", nombrePotrero(a.potreroId)],
    ["Último peso", peso ? peso.peso + " kg (" + fmt(peso.fecha) + ")" : ""],
    [
      "Estado",
      a.estado === "finca"
        ? ""
        : (a.estado === "vendido" ? "Vendido" : "Muerto") +
          (a.estadoFecha ? " el " + fmt(a.estadoFecha) : ""),
    ],
    ["Detalle salida", a.estadoNota],
    ["Notas", a.notas],
  ].filter((x) => x[1]) as [string, string][];
  return (
    '<header class="top"><button class="back" data-act="go" data-v="" aria-label="Volver">‹</button><div class="grow"><h1>' +
    esc(nombreA(a)) +
    '</h1><div class="sub">' +
    esc(
      [a.nombre && a.arete ? a.nombre : "", SEXO[a.sexo], edad(a.nacimiento)]
        .filter(Boolean)
        .join(" · "),
    ) +
    "</div></div></header>" +
    '<button type="button" class="hero" ' +
    (c
      ? 'data-act="open-photo" data-id="' +
        esc(c.id) +
        '" aria-label="Ver fotos: ' +
        esc(
          nombreA(a) +
            ", " +
            fmt(c.fecha) +
            (a.nacimiento ? " · " + edad(a.nacimiento, c.fecha) : ""),
        ) +
        '"'
      : 'data-act="foto-cam"') +
    ">" +
    (c
      ? '<img alt="" src="' +
        esc(thumbURL(c)) +
        '" id="heroimg"><span class="over"><b>' +
        esc(nombreA(a)) +
        "</b><span>" +
        esc(fmt(c.fecha) + (a.nacimiento ? " · " + edad(a.nacimiento, c.fecha) : "")) +
        "</span></span>"
      : '<span class="hero-vacio">' +
        ph_svg +
        "<span>Toca para tomar la primera foto</span></span>") +
    "</button>" +
    (a.estado !== "finca"
      ? '<div class="pills"><span class="pill st">' +
        (a.estado === "vendido" ? "Vendido" : "Muerto") +
        "</span></div>"
      : "") +
    '<div class="acts acts-ficha"><button data-act="foto-cam">' +
    IC.foto +
    'Foto</button><button data-act="ev-new">' +
    IC.reg +
    'Registrar</button><button data-act="rem-new">' +
    IC.rec +
    'Recordar</button><button data-act="go" data-v="editar-' +
    esc(a.id) +
    '">' +
    IC.edit +
    "Editar</button></div>" +
    (pend.length
      ? '<div class="sec"><h2>Pendientes</h2></div><div class="card">' +
        pend.map((r) => remRow(r)).join("") +
        "</div>"
      : "") +
    '<div class="sec"><h2>Datos</h2></div><dl class="card dl">' +
    (dd.length
      ? dd.map(([k, v]) => "<dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd>").join("")
      : '<dt class="dl-vacio">Sin datos todavía</dt>') +
    "</dl>" +
    '<div class="sec"><h2>Fotos</h2><small>' +
    ph.length +
    (ph.length === 1 ? " foto" : " fotos") +
    "</small></div>" +
    '<button type="button" class="btn block galeria" data-act="foto-gal">' +
    IC.gal +
    "Agregar fotos de la galería</button>" +
    (ph.length
      ? '<div class="grid">' +
        [...ph]
          .reverse()
          .map(
            (p) =>
              '<button type="button" data-act="open-photo" data-id="' +
              esc(p.id) +
              '" aria-label="Foto del ' +
              esc(fmt(p.fecha)) +
              '"><img alt="" loading="lazy" decoding="async" src="' +
              esc(thumbURL(p)) +
              '"><span>' +
              esc(fmt(p.fecha)) +
              "</span></button>",
          )
          .join("") +
        "</div>"
      : '<div class="card panel sin-margen"><p>Aún no hay fotos. Toma una hoy y otra más adelante para ver cómo crece.</p></div>') +
    '<div class="sec"><h2>Historial</h2><small>' +
    plural(evs.length, "registro", "registros") +
    "</small></div>" +
    (evs.length
      ? '<div class="card">' +
        evs
          .map(
            (e) =>
              '<button type="button" class="row" data-act="ev-edit" data-id="' +
              esc(e.id) +
              '"><span class="grow"><span class="tp">' +
              esc(e.tipo) +
              '</span><span class="dt">' +
              esc(fmt(e.fecha)) +
              "</span>" +
              (e.detalle ? '<span class="tx">' + esc(e.detalle) + "</span>" : "") +
              (e.peso ? '<span class="tag">' + esc(e.peso) + " kg</span>" : "") +
              (nombrePotrero(e.potreroId)
                ? '<span class="tag">→ ' + esc(nombrePotrero(e.potreroId)) + "</span>"
                : "") +
              "</span></button>",
          )
          .join("") +
        "</div>"
      : '<div class="card panel sin-margen"><p>Aquí queda el historial de vacunas, pesos, cambios de potrero y notas.</p></div>') +
    (hechos.length
      ? '<details class="cumplidos"><summary>Recordatorios cumplidos (' +
        hechos.length +
        ')</summary><div class="card">' +
        hechos.map((r) => remRow(r)).join("") +
        "</div></details>"
      : "") +
    '<div class="zona-borrar"><button class="btn danger block" data-act="del-animal">Eliminar este animal</button></div>'
  );
}
