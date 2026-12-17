// Entorno de pruebas en Node: IndexedDB falso y lo mínimo del navegador que usa la app.
import "fake-indexeddb/auto";

const g = globalThis as Record<string, unknown>;
g.window ??= globalThis;

/** FileReader.readAsDataURL, igual al del navegador: "data:<tipo>;base64,<datos>". */
class FileReaderNode {
  result: string | null = null;
  error: unknown = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readAsDataURL(blob: Blob) {
    blob.arrayBuffer().then(
      (ab) => {
        const bytes = new Uint8Array(ab);
        let bin = "";
        for (let i = 0; i < bytes.length; i += 0x8000)
          bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        this.result = "data:" + (blob.type || "application/octet-stream") + ";base64," + btoa(bin);
        this.onload?.();
      },
      (e) => {
        this.error = e;
        this.onerror?.();
      },
    );
  }
}
g.FileReader ??= FileReaderNode;

// ¿El navegador guarda fotos? En jsdom, fake-indexeddb no devuelve un Blob de jsdom al leer, y la
// prueba de src/db/blobs.ts diría que no: aquí se da por buena. tests/blobs.test.ts prueba la de verdad.
import { usarPrueba } from "../src/db/blobs";
usarPrueba(async () => true);
