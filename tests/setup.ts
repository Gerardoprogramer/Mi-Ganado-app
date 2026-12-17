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
