// Manifiesto de la app instalable. vite.config.ts lo pasa a vite-plugin-pwa, que lo escribe
// como manifest.json; tests/manifiesto.test.ts revisa los campos y los íconos.
//
// - id "/": es el mismo id que Chrome calculaba antes de declararlo (la raíz del sitio, que sale
//   de start_url). Cambiarlo haría que Android vea la app instalada como otra app distinta.
// - El ícono maskable va aparte: los "any" tienen el dibujo hasta el borde, y Android recortaría
//   las orejas de la vaca. El maskable deja el dibujo dentro del círculo seguro (80 % del lado).

/** Ícono del manifiesto: archivo dentro de public/, tamaño y uso. */
export interface Icono {
  src: string;
  sizes: string;
  type: "image/png";
  purpose: "any" | "maskable";
}

export const ICONOS: Icono[] = [
  { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

export const MANIFIESTO = {
  id: "/",
  name: "Mi Ganado",
  short_name: "Mi Ganado",
  description: "Control del hato con fotos, aretes, notas y recordatorios.",
  lang: "es",
  start_url: "./",
  scope: "./",
  display: "standalone" as const,
  orientation: "portrait" as const,
  background_color: "#f5f1e6",
  theme_color: "#2f6b3a",
  icons: ICONOS,
};
