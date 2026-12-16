// Paso de las versiones que se actualizaban solas (skipWaiting) a las que avisan con «Actualizar».
// sw.js lo carga con importScripts (ver vite.config.ts).
//
// Una versión vieja no tiene el aviso: si la nueva esperara al botón, quien tiene la vieja abierta
// no la vería hasta cerrar la app del todo. Por eso, si en este celular todavía no corrió ninguna
// versión con el aviso (src/pwa.ts deja la marca), esta entra sola una última vez, como las de antes.
// Desde entonces, cada versión nueva espera a que el usuario toque Actualizar.
self.addEventListener("install", e => {
  e.waitUntil(
    caches.open("mi-ganado-ajustes")
      .then(c => c.match(new URL("aviso-version", self.registration.scope).href))
      .then(r => { if (!r) return self.skipWaiting() })
      .catch(() => {}),
  );
});
