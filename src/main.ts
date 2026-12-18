import "./styles/base.css";
import "./styles/app.css";
import { db, setDB, openDB, alCerrarPorVersion, setFalloBase, NoSeAbrio } from "./db/idb";
import { loadAll, requestRender } from "./state";
import { $ } from "./lib/dom";
import { tabs } from "./views/tabs";
import { avisoBaseHTML } from "./views/aviso";
import { initPhotoInputs } from "./photos/intake";
import { initRestoreInput, vaciarEtapa } from "./backup/restore";
import { initActions } from "./actions";
import { initRouter, startRouter } from "./router";
import { registerSW } from "./pwa";
import { initTeclado } from "./ui/teclado";
import { initLetra } from "./ui/letra";
import { cerrarHojas } from "./ui/sheet";
import { cerrarVisor } from "./ui/lightbox";

initLetra();
initPhotoInputs();
initRestoreInput();
initActions();
initRouter();
initTeclado();

void (async () => {
  // Si otra ventana actualiza la base, esta cierra su conexión: quitar hojas abiertas y mostrar el aviso.
  alCerrarPorVersion(() => {
    cerrarHojas();
    cerrarVisor();
    document.body.classList.remove("noscroll");
    requestRender();
  });
  try {
    // Mientras la base se actualiza no hay nada que tocar: si tarda, la pantalla lo dice.
    const tapar = (que: "bloqueada" | "actualizando") => {
      $("#app").innerHTML = avisoBaseHTML(que);
      tabs(null);
    };
    setDB(
      await openDB(
        () => tapar("bloqueada"),
        () => tapar("actualizando"),
      ),
    );
    await loadAll();
    // Si la app se cerró a mitad de una restauración, quedan fotos en `etapa`: se descartan (los datos no se tocaron).
    try {
      await vaciarEtapa();
    } catch (e) {
      console.warn("No se pudo vaciar la etapa:", e);
    }
  } catch (e) {
    console.warn("No se pudo abrir la base:", e);
    db?.close();
    setDB(null);
    setFalloBase(e instanceof NoSeAbrio ? e.motivo : "error");
  }
  startRouter();
  // Pedir que el navegador no borre los datos solo. Es un extra: si falla, Respaldo ofrece pedirlo con un botón.
  try {
    if (db && navigator.storage && navigator.storage.persist)
      navigator.storage.persist().catch((e) => console.warn("No se pudo pedir la protección:", e));
  } catch (e) {
    console.warn("No se pudo pedir la protección:", e);
  }
  registerSW();
})();
