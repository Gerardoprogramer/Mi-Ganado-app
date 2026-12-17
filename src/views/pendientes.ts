import type { Recordatorio } from "../model/types";
import { today, daysDiff } from "../lib/dates";
import { pendientes } from "../model/queries";
import { remRow } from "./common";

export function viewPend() {
  const L = pendientes(),
    t = today();
  const g: [string, Recordatorio[]][] = [
    ["Vencidos", L.filter((r) => r.fecha < t)],
    ["Hoy", L.filter((r) => r.fecha === t)],
    ["Próximos 7 días", L.filter((r) => r.fecha > t && daysDiff(r.fecha, t) <= 7)],
    ["Más adelante", L.filter((r) => daysDiff(r.fecha, t) > 7)],
  ];
  return (
    '<header class="top"><div class="grow"><h1>Pendientes</h1><div class="sub">' +
    L.length +
    (L.length === 1 ? " recordatorio" : " recordatorios") +
    "</div></div></header>" +
    (L.length
      ? g
          .filter((x) => x[1].length)
          .map(
            ([n, l]) =>
              '<h2 class="grp">' +
              n +
              '</h2><div class="card">' +
              l.map((r) => remRow(r, true)).join("") +
              "</div>",
          )
          .join("")
      : '<div class="empty"><h2>Todo al día</h2><p>Cuando agregues recordatorios (vacunas, desparasitar, mover de potrero) van a salir aquí.</p></div>')
  );
}
