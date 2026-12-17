import type { FalloBase } from "../db/idb";

/** Pantalla completa cuando no se puede usar la base, o mientras otra ventana bloquea la actualización. */
export function avisoBaseHTML(f: FalloBase | "bloqueada") {
  const volver = (t: string) =>
    '<button class="btn primary" data-act="recargar">' + t + "</button>";
  switch (f) {
    case "bloqueada":
      return '<div class="empty"><h2>Actualizando Mi Ganado</h2><p>Cierra las otras pestañas o ventanas de Mi Ganado que tengas abiertas. La actualización sigue sola cuando se cierren. Tus datos están a salvo.</p></div>';
    case "nueva-version":
      return (
        '<div class="empty"><h2>Hay una versión nueva de Mi Ganado</h2><p>Se abrió en otra pestaña o ventana. Cierra esta y vuelve a abrir la app. Tus datos están a salvo.</p>' +
        volver("Abrir la versión nueva") +
        "</div>"
      );
    case "copia-vieja":
      return (
        '<div class="empty"><h2>Esta copia de Mi Ganado está desactualizada</h2><p>Tus datos ya usan una versión más nueva. Cierra la app y vuelve a abrirla para actualizarla. Tus datos están a salvo.</p>' +
        volver("Volver a abrir") +
        "</div>"
      );
    case "error":
      return (
        '<div class="empty"><h2>No se pudieron abrir tus datos</h2><p>Cierra la app por completo y vuelve a abrirla. Tus datos no se borraron.</p>' +
        volver("Volver a abrir") +
        "</div>"
      );
    case "sin-soporte":
      return '<div class="empty"><h2>No se pueden guardar datos</h2><p>Este navegador no permite el almacenamiento. Abre la página en Safari o Chrome normal (no en modo privado).</p></div>';
  }
}
