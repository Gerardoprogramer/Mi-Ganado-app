import { today, diasDesde, edad } from "../lib/dates";
import { $, esc } from "../lib/dom";
import { norm } from "../lib/text";
import { SEXO } from "../model/constants";
import { coverOf, nombreA, nombrePotrero, olvidarIndiceFotos } from "../model/queries";
import { ordenarPotreros } from "../model/potreros";
import { thumbURL } from "../photos/urls";
import { S, ui } from "../state";
import type { Animal } from "../model/types";
import { entornoActual, enPestanaIOS, type Entorno } from "../lib/plataforma";
import { IC, ph_svg } from "../ui/icons";

/**
 * Aviso fijo cuando la app se usa en una pestaña del navegador de iOS: ahí los datos se pueden borrar
 * solos (si no se abre por unos días o falta espacio). Instalada en la pantalla de inicio no pasa.
 * Los datos de la pestaña no pasan solos a la app instalada: si hay datos, hay que respaldar antes.
 */
export function avisoPestanaHTML(e: Entorno, hayDatos: boolean, conBoton = true) {
  if (!enPestanaIOS(e)) return "";
  return (
    '<div class="banner fijo"><span>Estás usando Mi Ganado en Safari. Aquí tus datos se pueden borrar solos. Instálala en la pantalla de inicio.' +
    (hayDatos ? " Antes, haz un respaldo para pasar tus datos a la app instalada." : "") +
    "</span>" +
    (conBoton ? '<button data-act="go" data-v="ajustes">Cómo instalarla</button>' : "") +
    "</div>"
  );
}
export function nag() {
  if (!S.animals.length) return "";
  const d = S.lastBackup ? diasDesde(S.lastBackup) : null;
  if (d !== null && d <= 14) return "";
  return (
    '<div class="banner"><span>' +
    (d === null
      ? "Todavía no has hecho un respaldo."
      : "Hace " + d + " días que no haces un respaldo.") +
    '</span><button data-act="go" data-v="ajustes">Respaldar</button></div>'
  );
}
/**
 * Botón «123» del buscador: cambia el teclado a números (para aretes) y se recuerda en este celular.
 * Solo cambia el teclado: el campo sigue aceptando letras (pegadas, o con el botón apagado).
 */
const CLAVE_NUMEROS = "mi-ganado-teclado-numeros";
export function tecladoNumeros() {
  try {
    return localStorage.getItem(CLAVE_NUMEROS) === "1";
  } catch {
    return false;
  }
}
export function cambiarTecladoNumeros(q: HTMLInputElement, boton: HTMLElement) {
  const si = !tecladoNumeros();
  try {
    if (si) localStorage.setItem(CLAVE_NUMEROS, "1");
    else localStorage.removeItem(CLAVE_NUMEROS);
  } catch {
    /* sin almacenamiento: vale para esta vez */
  }
  q.inputMode = si ? "numeric" : "search";
  boton.setAttribute("aria-pressed", String(si));
  boton.classList.toggle("on", si);
  // El teclado abierto no cambia solo: se cierra y se vuelve a abrir con el nuevo.
  q.blur();
  q.focus();
  return si;
}
export function viewList() {
  const num = tecladoNumeros();
  // En el filtro, los potreros que tiene algún animal (de cualquier estado), como antes.
  const usados = new Set(S.animals.map((a) => a.potreroId));
  const potreros = ordenarPotreros(S.potreros.filter((p) => usados.has(p.id)));
  // El potrero del filtro se unió con otro o se borró: vuelve a «Todos los potreros».
  if (ui.potrero && !potreros.some((p) => p.id === ui.potrero)) ui.potrero = "";
  return (
    '<header class="top con-enlace"><div class="grow"><h1>Mi Ganado</h1><div class="sub" id="contador"></div></div>' +
    (S.potreros.length || S.animals.length
      ? '<a class="btn top-btn" href="#potreros">Potreros</a>'
      : "") +
    (S.animals.some((a) => a.estado === "finca")
      ? '<a class="btn top-btn" href="#registrar">Registrar a varios</a>'
      : "") +
    "</header>" +
    avisoPestanaHTML(entornoActual(), S.animals.length > 0) +
    nag() +
    '<div class="searchbar"><label for="q" class="solo-lector">Buscar animal</label><input id="q" type="search" inputmode="' +
    (num ? "numeric" : "search") +
    '" enterkeyhint="search" placeholder="Buscar arete, nombre, potrero…" autocomplete="off" value="' +
    esc(ui.q) +
    '">' +
    '<button type="button" class="num' +
    (num ? " on" : "") +
    '" data-act="teclado-num" aria-pressed="' +
    num +
    '" aria-label="123, teclado de números">123</button></div>' +
    '<div class="chips" role="group" aria-label="Filtrar">' +
    [
      ["finca", "En finca"],
      ["vendido", "Vendidos"],
      ["muerto", "Muertos"],
      ["todos", "Todos"],
    ]
      .map(
        ([v, l]) =>
          '<button type="button" class="chip ' +
          (ui.estado === v ? "on" : "") +
          '" data-act="estado" data-v="' +
          v +
          '" aria-pressed="' +
          (ui.estado === v) +
          '">' +
          l +
          "</button>",
      )
      .join("") +
    (potreros.length
      ? '<select class="chip ' +
        (ui.potrero ? "on" : "") +
        '" id="fpot" aria-label="Filtrar por potrero"><option value="">Todos los potreros</option>' +
        potreros
          .map(
            (p) =>
              "<option " +
              (ui.potrero === p.id ? "selected" : "") +
              ' value="' +
              esc(p.id) +
              '">' +
              esc(p.nombre) +
              "</option>",
          )
          .join("") +
        "</select>"
      : "") +
    '</div><div id="lista" class="list"></div><a class="fab" href="#nuevo" aria-label="Agregar animal">+</a>'
  );
}
/**
 * Animales que muestra la lista con la búsqueda y los filtros de ahora. Si lo buscado es justo el arete
 * (o el arete oficial) de un animal, ese va primero: escribir «12» no deja al 12 debajo del 112 o del 120.
 */
export function filtrados() {
  const q = norm(ui.q.trim());
  let L = S.animals.filter((a) => ui.estado === "todos" || a.estado === ui.estado);
  if (ui.potrero) L = L.filter((a) => a.potreroId === ui.potrero);
  if (q) {
    const nombres = new Map(S.potreros.map((p) => [p.id, p.nombre]));
    L = L.filter((a) =>
      norm(
        [
          a.arete,
          a.areteOficial,
          a.nombre,
          nombres.get(a.potreroId) ?? "",
          a.raza,
          a.madre,
          a.notas,
        ].join(" "),
      ).includes(q),
    );
  }
  const exacto = (a: Animal) =>
    q !== "" && (norm(a.arete.trim()) === q || norm(a.areteOficial.trim()) === q) ? 0 : 1;
  return L.sort(
    (a, b) =>
      exacto(a) - exacto(b) ||
      (a.arete || a.nombre || "~").localeCompare(b.arete || b.nombre || "~", "es", {
        numeric: true,
      }),
  );
}
/** «Ir» del teclado en el buscador: si queda un solo animal, abre su ficha. */
export function irAlUnico() {
  const L = filtrados();
  return L.length === 1 ? L[0].id : null;
}
export function renderList() {
  olvidarIndiceFotos();
  const L = filtrados();
  const enF = S.animals.filter((a) => a.estado === "finca");
  $("#contador").textContent =
    enF.length +
    (enF.length === 1 ? " animal en finca" : " animales en finca") +
    (L.length !== enF.length || ui.estado !== "finca" ? " · mostrando " + L.length : "");
  const el = $("#lista");
  if (!S.animals.length) {
    el.innerHTML =
      '<div class="empty">' +
      IC.hato.replace("<svg", '<svg width="64" height="64"') +
      '<h2>Todavía no hay animales</h2><p>Agrega el primero con su foto y el número de arete.</p><a class="btn primary" href="#nuevo">Agregar animal</a></div>';
    return;
  }
  if (!L.length) {
    el.innerHTML =
      '<div class="empty"><h2>Sin resultados</h2><p>Prueba con otro número o cambia el filtro.</p></div>';
    return;
  }
  el.innerHTML = L.map(animalCard).join("");
}
/** Tarjeta de un animal en la lista del hato. */
export function animalCard(a: Animal) {
  const c = coverOf(a),
    pn = S.reminders.filter((r) => r.animalId === a.id && !r.hecho).length,
    late = S.reminders.some((r) => r.animalId === a.id && !r.hecho && r.fecha <= today());
  const m = [SEXO[a.sexo], edad(a.nacimiento), nombrePotrero(a.potreroId)]
    .filter(Boolean)
    .join(" · ");
  return (
    '<a class="card animal" href="#animal-' +
    esc(a.id) +
    '">' +
    (c
      ? '<img class="thumb" alt="" loading="lazy" decoding="async" src="' + esc(thumbURL(c)) + '">'
      : '<div class="thumb">' + ph_svg + "</div>") +
    '<div class="info"><div class="t">' +
    esc(nombreA(a)) +
    "</div>" +
    (a.nombre && a.arete ? '<div class="n">' + esc(a.nombre) + "</div>" : "") +
    '<div class="m">' +
    esc(m) +
    (a.estado !== "finca" ? " · " + (a.estado === "vendido" ? "Vendido" : "Muerto") : "") +
    "</div></div>" +
    (pn
      ? '<span class="badge ' +
        (late ? "red" : "") +
        '">' +
        pn +
        '<span class="solo-lector">' +
        (pn === 1 ? " recordatorio pendiente" : " recordatorios pendientes") +
        (late ? ", con alguno para hoy o vencido" : "") +
        "</span></span>"
      : "") +
    "</a>"
  );
}
