// Entorno de pruebas en Node: IndexedDB falso y lo mínimo del navegador que usa la app.
import "fake-indexeddb/auto";

globalThis.window ??= globalThis;

// FileReader.readAsDataURL, igual al del navegador: "data:<tipo>;base64,<datos>".
globalThis.FileReader ??= class {
  readAsDataURL(blob) {
    blob.arrayBuffer().then(
      ab => { this.result = "data:" + (blob.type || "application/octet-stream") + ";base64," + Buffer.from(ab).toString("base64"); this.onload?.(); },
      e => { this.error = e; this.onerror?.(); },
    );
  }
};
