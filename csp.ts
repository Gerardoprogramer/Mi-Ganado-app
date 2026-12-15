// Content Security Policy de Mi Ganado: una sola fuente para la cabecera (netlify.toml)
// y para el <meta> que vite.config.ts mete en index.html al compilar.
// tests/csp.test.ts revisa que netlify.toml diga exactamente lo mismo.
//
// - Todo el código y el CSS salen del mismo origen: sin 'unsafe-inline' ni 'unsafe-eval'.
// - img-src blob: porque las fotos se muestran con URL.createObjectURL.
// - connect-src 'self' hace falta para el service worker: la misma cabecera llega a sw.js
//   y el precache de Workbox usa fetch().
// - form-action 'none': los formularios se manejan con JavaScript y nunca navegan.

/** Directivas, en orden. */
export const CSP: [string, string][] = [
  ["default-src", "'none'"],
  ["script-src", "'self'"],
  ["style-src", "'self'"],
  ["img-src", "'self' blob:"],
  ["connect-src", "'self'"],
  ["worker-src", "'self'"],
  ["manifest-src", "'self'"],
  ["base-uri", "'none'"],
  ["form-action", "'none'"],
  ["frame-ancestors", "'none'"],
  ["object-src", "'none'"],
  ["upgrade-insecure-requests", ""],
];

const texto = (l: [string, string][]) => l.map(([k, v]) => (v ? k + " " + v : k)).join("; ");

/** Valor de la cabecera Content-Security-Policy. */
export const cspCabecera = texto(CSP);
/** Valor del <meta http-equiv>: frame-ancestors no funciona en <meta>, así que se quita. */
export const cspMeta = texto(CSP.filter(([k]) => k !== "frame-ancestors"));
