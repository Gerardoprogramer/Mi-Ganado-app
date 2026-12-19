import { $ } from "../lib/dom";
import { alquileresVencidos, urgentes } from "../model/queries";
import { plural } from "../lib/text";
import { IC } from "../ui/icons";

export type Pestana = "hato" | "pendientes" | "cuentas" | "ajustes";
export function tabs(active: Pestana | null) {
  const pagos = active ? alquileresVencidos() : 0,
    n = urgentes() + pagos;
  const t = $("#tabs");
  t.hidden = !active;
  if (!active) return;
  t.innerHTML = (
    [
      ["", "hato", "Mi hato"],
      ["pendientes", "pend", "Pendientes"],
      ["cuentas", "cuen", "Cuentas"],
      ["ajustes", "ajus", "Respaldo"],
    ] as const
  )
    .map(
      ([h, i, l]) =>
        '<a href="#' +
        h +
        '" class="' +
        (active === (h || "hato") ? "on" : "") +
        '"' +
        (active === (h || "hato") ? ' aria-current="page"' : "") +
        ">" +
        IC[i] +
        l +
        (h === "pendientes" && n
          ? '<span class="dot">' +
            n +
            '<span class="solo-lector">' +
            (n === 1 ? " para hoy o vencido" : " para hoy o vencidos") +
            (pagos ? ", " + plural(pagos, "pago de alquiler", "pagos de alquiler") : "") +
            "</span></span>"
          : "") +
        "</a>",
    )
    .join("");
}
