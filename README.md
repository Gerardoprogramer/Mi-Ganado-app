# Mi Ganado

App para llevar el control del hato desde el celular, pensada para productores ganaderos de Costa Rica.

- **Dirección:** https://ganado.gerardomartinez.dev
- Es una app web que se instala en la pantalla de inicio (PWA).
- Funciona **sin internet**.
- **No hay cuentas ni servidor:** los datos viven solo en el celular.
- La única forma de moverlos o protegerlos es el **respaldo**, un archivo `.ganado`.

## Qué hace

- **Hato:** lista con búsqueda por arete, nombre, potrero, raza, madre o notas, y filtros por estado y potrero.
- **Ficha de cada animal:**
  - datos;
  - fotos a lo largo del tiempo, con la edad del animal en cada foto;
  - historial de vacunas, pesos, partos, cambios de potrero y demás;
  - recordatorios.
- **Registrar a varios:** la misma vacuna, desparasitación, tratamiento o nota a muchos animales de una vez, o el peso de cada uno (un campo por animal, con el último peso a mano para usarlo si se quiere), o pasarlos a otro potrero (Revisar dice de dónde salen, a dónde entran y si toca un alquiler ya pagado) (todos los de un potrero, o elegidos con búsqueda y filtros de potrero, sexo y raza), con un recordatorio para cada uno si se quiere. El último grupo se puede deshacer.
- **Potreros:** propios o alquilados. Un potrero alquilado lleva tarifa por cabeza al mes, cobrada por «Cabezas presentes» o «Por días». Si un animal sin fecha de entrada sale de un potrero alquilado, la app anota su entrada (el día desde el que ya se cobraba, con el detalle «Entrada anotada al salir (no tenía fecha)»): lo avisa antes de guardar y se puede corregir en su historial. Así los días que estuvo ahí se siguen cobrando.
- **Pendientes:** recordatorios y pagos de alquiler, en Vencidos, Hoy, Próximos 7 días y Más adelante.
- **Cuentas:**
  - gastos e ingresos por mes, año o rango, con «Ganancia» o «Pérdida» siempre en palabras;
  - categorías;
  - compra de animales;
  - venta por lote: peso y precio por kilo de cada animal;
  - **Reportes:** resultado por mes, ventas, alquileres y ganancia por animal.
- **Respaldo:** crear y restaurar el archivo, ver el espacio usado, instrucciones de instalación y borrar todo.

## Instalar y usar

### iPhone (Safari)

1. Abre https://ganado.gerardomartinez.dev en **Safari**, con internet.
2. Toca **Compartir** y luego **Agregar a pantalla de inicio**.
3. Abre Mi Ganado **desde el ícono**, una vez con internet. Desde ahí ya funciona sin conexión.

Ten en cuenta:

- En el iPhone, los datos de Safari y los de la app instalada están **separados**.
- Usa siempre el ícono.
- Borrar el ícono borra los datos: haz un respaldo antes.

### Android (Chrome)

1. Abre la dirección en **Chrome**, con internet.
2. Toca el menú ⋮ y luego **Instalar app** (o **Agregar a pantalla principal**).
3. Ábrela una vez con internet desde el ícono.

### Versiones nuevas

- Cuando hay una versión nueva, la app avisa «Hay una versión nueva de Mi Ganado». Tú eliges cuándo tocar **Actualizar**: nunca se recarga sola.
- Si no tocas Actualizar, la versión nueva entra la próxima vez que abras la app desde cero.

## Respaldos

- **Hacer un respaldo:**
  1. Ve a la pestaña **Respaldo**, toca **Preparar respaldo** y luego **Guardar respaldo**.
  2. Guarda el archivo `mi-ganado-respaldo-AAAA-MM-DD.ganado` en Archivos, iCloud, Drive o donde prefieras.
  - La lista avisa si nunca hiciste respaldo, o si el último tiene más de 14 días.
- **Restaurar:**
  1. Ve a **Respaldo** y toca **Elegir archivo de respaldo**.
  2. Elige el archivo.
  3. Elige **Reemplazar todo lo que hay ahora** o **Combinar con lo que ya tengo**:
     - **Reemplazar** deja el celular igual que el respaldo. Antes ofrece guardar un respaldo de lo que hay.
     - **Combinar** suma lo del archivo sin repetir lo que ya está.
- **Archivos que se pueden restaurar:** `.ganado` y los de antes (`.zip` y `.json`). La app los reconoce por su contenido, aunque WhatsApp o Drive les cambien el nombre.
- **Privacidad:** el respaldo incluye las cuentas. Guárdalo en un lugar privado.
- **Pasar a otro celular:** haz un respaldo en el viejo y restáuralo en el nuevo.

## Para desarrollar

Necesitas Node 20.19+ o 22.12+.

```bash
npm ci                 # instala exactamente lo de package-lock.json
npm run dev            # servidor de desarrollo (sin service worker)
npm run check          # tipos (TypeScript strict)
npm run lint           # oxlint
npm run format:check   # formato (Prettier); npm run format lo arregla
npm test               # Vitest
npm run test:coverage  # Vitest con cobertura (tope de 90 % en la lógica de datos)
npm run build          # compila a dist/ con sw.js y manifest.json
npm run preview        # sirve dist/ en http://localhost:4173, con service worker
npx playwright install chromium webkit   # la primera vez
npm run test:e2e       # pruebas de extremo a extremo (pantalla de iPhone y de Android)
```

- En los e2e, «hoy» es siempre el 10 de marzo de 2026.
- `E2E_SOLO_CHROMIUM=1` corre todo con Chromium, como el CI.
- `E2E_ENTRE_MOTORES=1` agrega la prueba de respaldo entre WebKit y Chromium.
- `RESPALDOS_PRUEBA=1` corre las pruebas con respaldos grandes de la carpeta local `respaldos-prueba/`, que no está en el repositorio.

En el iPhone real se prueba a mano lo que un navegador de prueba no imita: cámara, «Guardar en Archivos», pantalla de inicio, teclado y VoiceOver. La lista está en [tests/checklist-manual.md](tests/checklist-manual.md).

### Publicar

- **Netlify** publica `main` en https://ganado.gerardomartinez.dev. Corre `npm run build` y sirve `dist/` (ver `netlify.toml`, que también pone las cabeceras de seguridad).
- Cada pull request tiene su **vista previa** en `deploy-preview-N--mi-ganado-app.netlify.app`. Es otro dominio: empieza vacía y no toca los datos de nadie.
- El **CI** (`.github/workflows/pruebas.yml`) corre en cada pull request: tipos, lint, formato, Vitest, cobertura, build y e2e.

### Estructura

```
index.html      esqueleto de la página
src/
  main.ts       arranque
  router.ts     pantallas por #hash
  actions.ts    botones (un solo listener por data-act)
  model/        reglas puras: cuentas, ventas, alquiler, reportes, potreros
  db/           IndexedDB: esquema y migraciones, operaciones en una transacción
  backup/       armar, leer, validar y restaurar respaldos (ZIP propio, sin dependencias)
  photos/       redimensionar fotos y leer la fecha EXIF
  views/        pantallas (HTML como texto)
  sheets/       hojas inferiores
  ui/           mensajes, ventanas, visor, letra, teclado
  styles/       CSS
tests/          Vitest + fake-indexeddb + jsdom/axe; fixtures de respaldo v1 a v6
e2e/            Playwright
```

El detalle de cada tabla, del formato del respaldo y de las reglas está en [CLAUDE.md](CLAUDE.md).

## Decisiones importantes

- **Sin servidor ni cuentas.** Nada sale del celular. La contracara es que el respaldo es responsabilidad del usuario, y la app insiste en él.
- **Sin dependencias en la app publicada** y sin frameworks ni CDNs. Solo hay herramientas de desarrollo (Vite, TypeScript, Vitest, Playwright…). Agregar un paquete se discute antes.
- **El dominio no se cambia.** IndexedDB depende del dominio: en otro dominio, la app aparecería vacía.
- **Los datos nunca se pierden sin aviso:**
  - cada cambio de la base es una migración nueva y numerada;
  - todo respaldo viejo se sigue restaurando;
  - restaurar se hace en una sola transacción: si algo falla, no cambia nada.

  Ver «Versionado de datos» en CLAUDE.md.
- **Dinero en colones enteros:**
  - nunca hay céntimos;
  - cada cálculo redondea al colón con una regla fija, a partir de enteros: el peso va en décimas de kilo.
- **Seguridad:**
  - CSP estricta: solo código propio y nada en línea;
  - todo texto del usuario pasa por `esc()`;
  - el respaldo se lee con un lector ZIP estricto, que revisa CRC, tamaños, nombres y topes.
- **iPhone primero:**
  - botones de 44 px;
  - letra de al menos 16 px en los campos;
  - respeta el tamaño de letra del sistema;
  - funciona con VoiceOver.
- **Español de Costa Rica**, con tuteo y vocabulario ganadero.
- **La app no inventa fechas a escondidas.** La entrada que se anota al sacar de un potrero alquilado a un animal sin fecha de entrada usa la misma fecha desde la que ya se cobraba, se ve antes de guardar y queda en el historial. No se anota en tres casos (ver CLAUDE.md): un cambio *hacia* ese mismo potrero, editar un registro que ya existía, y un potrero que se vuelve alquilado después de que el animal salió.

## Cómo continuar

- Trabaja en una rama y abre un pull request: la plantilla trae la lista de revisión. El CI tiene que pasar.
- Antes de cambiar la base o el respaldo, lee «Versionado de datos» en CLAUDE.md.
- Prueba en un iPhone real con la vista previa de Netlify, siguiendo `tests/checklist-manual.md`.

## Licencia

El código es de licencia [MIT](LICENSE): Copyright (c) 2026 Gerardo Martínez. Se puede usar, copiar y modificar, siempre que se conserve ese aviso.

La app publicada incluye código de terceros, también MIT: el service worker (`sw.js` y `workbox-*.js`) lo genera Workbox (Copyright 2018 Google LLC), y Vite agrega al inicio del JS un polyfill de `modulepreload` (Copyright (c) 2019-present, VoidZero Inc. and Vite contributors). Sus avisos y licencias completos están en [`public/AVISOS-TERCEROS.txt`](public/AVISOS-TERCEROS.txt), que se publica tal cual en https://ganado.gerardomartinez.dev/AVISOS-TERCEROS.txt. Ese archivo no entra al precache del service worker (no es js, css, html ni png) y el service worker lo deja pasar al servidor en vez de responder con la app. Las herramientas de desarrollo no se publican con la app.
