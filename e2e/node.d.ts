// El proyecto no trae los tipos de Node: solo lo que usan las pruebas e2e (corren en Node).
declare module "node:fs/promises" {
  export function readFile(ruta: string): Promise<Uint8Array>;
}
