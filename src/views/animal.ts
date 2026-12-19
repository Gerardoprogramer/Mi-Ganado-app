import { fmt, edad } from "../lib/dates";
import { esc } from "../lib/dom";
import { SEXO } from "../model/constants";
import { byId, photosOf, coverOf, nombreA, nombrePotrero } from "../model/queries";
import { thumbURL } from "../photos/urls";
import { S } from "../state";
import { IC, ph_svg } from "../ui/icons";
import { remRow } from "./common";
import { plural } from "../lib/text";
import { compraDe, formatoPeso, pesoParaLector, ventaDe } from "../model/ventas";
import { formatoMonto, montoParaLector } from "../model/cuentas";
import { montoHTML } from "./cuentas";
import { gananciaHTML } from "./venta";

const ORIGEN = { comprado: "Comprado", nacido: "Nacido en finca" } as const;

/**
 * Compra y venta del animal: el precio de compra y, si está vendido en una venta, peso, precio por
 * kilo, monto y la ganancia o pérdida (o «Sin precio de compra»: nunca un ₡0 inventado).
 */
function compraVentaHTML(id: string) {
  const c = compraDe(id, S.movimientos),
    v = ventaDe(id, S.ventas),
    l = v?.lineas.find((x) => x.animalId === id);
  if (!c && !l) return "";
  const fila = (k: string, html: string) => "<dt>" + k + "</dt><dd>" + html + "</dd>";
  return (
    '<div class="sec"><h2>Compra y venta</h2></div><dl class="card dl compra-venta">' +
    (c ? fila("Compra", montoHTML(c.monto) + " · " + esc(fmt(c.fecha))) : "") +
    (v && l
      ? fila("Venta", montoHTML(l.monto) + " · " + esc(fmt(v.fecha))) +
        fila(
          "Peso y precio",
          '<span aria-hidden="true">' +
            esc(formatoPeso(l.pesoDecimas) + " × " + formatoMonto(l.precioKilo) + " por kilo") +
            '</span><span class="solo-lector">' +
            esc(
              pesoParaLector(l.pesoDecimas) + " a " + montoParaLector(l.precioKilo) + " por kilo",
            ) +
            "</span>",
        ) +
        fila("Resultado", gananciaHTML(l.monto, id)) +
        '<dd class="dl-vacio"><a class="btn block" href="#ver-venta-' +
        esc(v.id) +
        '">Ver la venta</a></dd>'
      : "") +
    "</dl>"
  );
}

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
    ["Origen", a.origen ? ORIGEN[a.origen] : ""],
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
    (a.estado === "finca"
      ? '<a class="btn block vender" href="#venta-' + esc(a.id) + '">Vender este animal</a>'
      : "") +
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
    compraVentaHTML(a.id) +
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
              (e.tipo === "Cambio de potrero" && !e.potreroId
                ? '<span class="tag">→ Sin potrero</span>'
                : nombrePotrero(e.potreroId)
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
