// El proyecto no trae los tipos de Node: solo lo que usa la prueba de los respaldos grandes
// (tests/respaldos-prueba.test.ts), que corre en Node y lee archivos locales.
declare module "node:fs" {
  export function openAsBlob(ruta: string): Promise<Blob>;
  export function existsSync(ruta: string): boolean;
  export function readFileSync(ruta: string, codificacion: "utf8"): string;
}
declare const process: { env: Record<string, string | undefined> };
