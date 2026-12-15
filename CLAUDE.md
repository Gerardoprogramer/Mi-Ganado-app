# CLAUDE.md — Mi Ganado

## Qué es

**Mi Ganado** es una PWA (aplicación web instalable) para llevar el control del hato de un productor ganadero en Costa Rica.

- Corre **100 % en el celular**. No hay servidor, ni cuentas, ni sincronización.
- Los datos viven en **IndexedDB** del navegador, incluidas las fotos (como `Blob` JPEG).
- Funciona **sin internet** gracias a un service worker (Workbox) que guarda la app en caché.
- Se publica en **https://ganado.gerardomartinez.dev** (Netlify, desde GitHub). IndexedDB depende del origen: cambiar el dominio deja la app vacía para los usuarios (sus datos quedan en el dominio viejo).
- La única forma de sacar o mover los datos es el **respaldo**: un archivo `.json` que el usuario guarda en Archivos, iCloud o Drive, y que se puede restaurar en otro celular.

Funciones principales:

- Lista del hato con búsqueda (arete, nombre, potrero, raza, madre, notas) y filtros por estado y potrero.
- Ficha de cada animal: datos, fotos a lo largo del tiempo (con edad del animal en cada foto), historial de registros y recordatorios.
- Registros (vacunas, pesos, cambios de potrero, partos, etc.), con opción de crear un recordatorio para repetir.
- Pestaña **Pendientes**: recordatorios agrupados en Vencidos / Hoy / Próximos 7 días / Más adelante.
- Pestaña **Respaldo**: crear y restaurar respaldos, ver espacio usado, pedir almacenamiento persistente, instrucciones de instalación y borrar todo.
- Aviso en la lista si no se ha hecho respaldo o si el último tiene más de 14 días.

## Estructura de archivos

Proyecto Vite + TypeScript (`strict`), sin framework de interfaz. Las vistas arman HTML como texto y un solo listener de `click` delegado atiende los botones (`data-act`).

```
index.html              esqueleto: meta, #app, #tabs, inputs de archivo, #toast
public/                 íconos (se copian tal cual a dist/)
src/
  main.ts               arranque: abre la base, carga, primer render, registra el SW
  pwa.ts                registro de sw.js y borrado de la caché vieja "mi-ganado-v1"
  state.ts              S (copia en memoria de la base), ui (estado de pantalla), loadAll, onRender/requestRender
  router.ts             render() por hash y manejo del scroll
  nav.ts                go(hash), currentId()
  actions.ts            listeners delegados: click (data-act), input, change, submit del formulario de animal
  lib/                  dom ($, esc, closestFrom, leerForm), text (norm, uid), dates (fechas "YYYY-MM-DD", edad)
  model/                types (formato de datos), constants (SEXO, TIPOS, RAZAS), queries (byId, photosOf, pendientes…)
  db/                   schema (migraciones numeradas), idb (conexión y acceso tipado por tabla), repo (operaciones en una transacción), huerfanos (datos sueltos), errores (sin espacio)
  photos/               process (redimensionar con canvas), urls (object URLs de miniaturas), intake (cámara/galería)
  backup/               export (armar respaldo), restore (leerRespaldo, aplicarRespaldo y la hoja de restaurar)
  ui/                   toast, sheet (hojas inferiores y confirmBox), lightbox (visor de fotos), icons (SVG)
  views/                list, animal, form, pendientes, ajustes (pestaña Respaldo), tabs, common (remRow, fechaTag)
  sheets/               event (registro), reminder (recordatorio), photo (cámara o galería)
  styles/               base.css (variables, modo oscuro), app.css (componentes)
tests/                  Vitest + fake-indexeddb; fixtures/respaldo-v1.json; checklist-manual.md
vite.config.ts          Vite, vite-plugin-pwa (manifiesto + sw.js) y Vitest
netlify.toml            build, carpeta dist, Node 22 y cabeceras de caché
```

- Rutas: `""` (hato), `#pendientes`, `#ajustes` (pestaña «Respaldo»), `#nuevo`, `#animal-<id>`, `#editar-<id>`.
- Patrón general: cada cambio escribe en IndexedDB, actualiza `S` (a menudo con `loadAll()`) y llama a `requestRender(true)` (`true` = conservar el scroll). Los módulos no importan el router: `router.ts` registra `render` con `onRender`.
- Fotos: completa 1400 px (JPEG 0.78) en la tabla `full`; miniatura 360 px (JPEG 0.7) en `photos`.
- Manifiesto: se genera desde `vite.config.ts` como `manifest.json` (nombre, colores `#2f6b3a` y `#f5f1e6`, `standalone`, vertical, íconos).
- Service worker: `sw.js` generado por Workbox (`generateSW`). Pre-cachea index.html, JS, CSS, íconos y manifiesto; sin conexión, toda navegación responde con `index.html`. `skipWaiting` + `clientsClaim` sin recargar la página: la versión nueva se ve al volver a abrir la app.

## Modelo de datos

Los tipos están en `src/model/types.ts` y el esquema en `src/db/schema.ts`. Base IndexedDB `mi-ganado`, **versión 2**. Todas las fechas de negocio son texto `YYYY-MM-DD` (fecha local). `creado` es un timestamp en milisegundos (`Date.now()`). Los `id` vienen de `uid()` (base36 de tiempo + aleatorio).

### `animals` (keyPath `id`)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | |
| `creado` | number | ms |
| `portadaId` | string \| null | id de la foto de portada. Si es null se usa la foto más reciente. |
| `arete` | string | Número de arete de la finca. Identificador principal en pantalla. |
| `nombre` | string | Opcional. |
| `areteOficial` | string | Arete oficial de trazabilidad. |
| `sexo` | `"H"` \| `"M"` | Hembra / Macho. |
| `raza` | string | Texto libre con sugerencias de `RAZAS`. |
| `nacimiento` | string | `YYYY-MM-DD` o `""`. Si se da "edad aprox. en meses", se calcula restando meses a hoy. |
| `madre` | string | Arete de la madre, texto libre (no es enlace a otro animal). |
| `padre` | string | Padre / toro, texto libre. |
| `potrero` | string | Potrero actual. Al crear, editar o borrar un registro "Cambio de potrero" pasa a ser el del cambio más reciente (`sincronizarPotrero` en `src/db/repo.ts`). Si no queda ninguno, no se toca. |
| `estado` | `"finca"` \| `"vendido"` \| `"muerto"` | |
| `estadoFecha` | string | Fecha de salida; `""` si está en finca. |
| `estadoNota` | string | Comprador, precio, causa…; `""` si está en finca. |
| `notas` | string | |

Se exige al menos `arete`, `nombre` o `areteOficial`. Si el arete ya existe en otro animal **en finca**, se pide confirmación.

### `photos` (keyPath `id`, índice `animalId`)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | |
| `animalId` | string | |
| `fecha` | string | `YYYY-MM-DD`. Hoy si viene de la cámara; `lastModified` del archivo si viene de la galería. Editable. |
| `nota` | string | |
| `thumb` | Blob | JPEG 360 px. |
| `creado` | number | ms |

### `full` (keyPath `id`)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Mismo `id` que la foto en `photos`. |
| `blob` | Blob | JPEG 1400 px. Separado para no cargar imágenes grandes al listar. |

### `events` (keyPath `id`, índice `animalId`) — "registros" / historial

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | |
| `animalId` | string | |
| `tipo` | string | Uno de `TIPOS`: Vacuna, Inyección / medicina, Desparasitación, Cambio de potrero, Peso, Tratamiento, Servicio / monta, Parto, Nota. |
| `fecha` | string | `YYYY-MM-DD` |
| `detalle` | string | |
| `peso` | string | Kg, solo si `tipo === "Peso"`; si no, `""`. Se guarda como texto. |
| `potrero` | string | Solo si `tipo === "Cambio de potrero"`; si no, `""`. |
| `creado` | number | ms |

### `reminders` (keyPath `id`, índice `animalId`) — recordatorios

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | |
| `animalId` | string | |
| `fecha` | string | `YYYY-MM-DD` en que vence. |
| `texto` | string | Qué hay que hacer. |
| `hecho` | boolean | |
| `hechoFecha` | string \| null | Fecha en que se marcó hecho. Puede faltar en recordatorios creados desde un registro ("repetir en N días"). |
| `creado` | number | ms |

En Pendientes solo salen recordatorios no hechos de animales **en finca**.

### `meta` (keyPath `k`)

| `k` | `v` |
|---|---|
| `"lastBackup"` | Fecha ISO completa (`toISOString()`) del último respaldo guardado o descargado. |
| `"fotosSoloMiniatura"` | Ids de fotos que la migración a v2 conservó copiando la miniatura como foto completa (no tenían `full`). Se avisa en Respaldo. |

### Versiones y migraciones

- `MIGRACIONES` en `src/db/schema.ts`: la posición `i` lleva de la versión `i` a la `i+1`; `DB_VERSION` es cuántas hay. Nunca cambiar una publicada; agregar al final. Una migración no borra datos del usuario.
- v1: tablas originales. v2: sin cambio de tablas; las fotos sin `full` reciben su miniatura como `full`.
- `tests/migracion.test.ts` congela el esquema v1, lo llena con el fixture y huérfanos, y comprueba que migra sin perder nada y que una instalación nueva llega al mismo esquema.
- Si otra pestaña o ventana con una versión vieja tiene la base abierta, la actualización espera (aviso «Actualizando Mi Ganado»). Una conexión abierta recibe `versionchange`, se cierra y muestra «Hay una versión nueva».
- Datos sueltos (huérfanos: fotos, registros o recordatorios de un animal que no existe, o `full` sin foto): se cuentan en Respaldo y solo se borran con el botón «Limpiar datos sueltos».

### Formato del archivo de respaldo

```json
{
  "app": "mi-ganado",
  "version": 1,
  "fecha": "<ISO>",
  "animals": [...],
  "events": [...],
  "reminders": [...],
  "photos": [{ "id", "animalId", "fecha", "nota", "creado", "data": "data:image/jpeg;base64,..." }]
}
```

- Solo incluye la foto completa (`full`) en base64. La miniatura se regenera al restaurar.
- No incluye `meta`.
- Restaurar ofrece **Reemplazar todo** (vacía las tablas antes) o **Combinar** (`put` por `id`: si el `id` ya existe, lo sobrescribe).

## Reglas del proyecto

1. **Cero dependencias en la app publicada; solo dependencias de desarrollo justificadas.** Hoy: `vite`, `typescript`, `vite-plugin-pwa`, `vitest`, `fake-indexeddb`. Nada de frameworks ni CDNs. Antes de agregar cualquier paquete, preguntar.
2. **Textos de la interfaz en español de Costa Rica.** Tuteo ("Agrega", "Toca", "Haz"), vocabulario ganadero local (arete, potrero, hato, finca, desparasitar, monta). Fechas con locale `es-CR`. Nada de jerga técnica en pantalla.
3. **Funciona sin internet.** Toda función nueva debe operar offline. No llamar APIs externas ni cargar recursos de otros dominios. Los archivos nuevos entran solos al precache si coinciden con `globPatterns` en `vite.config.ts` (js, css, html, png); otro tipo de archivo hay que agregarlo ahí.
4. **Prioridad al iPhone.** Probar primero en Safari de iOS y en modo "pantalla de inicio" (standalone). Respetar `env(safe-area-inset-*)`, botones de al menos ~44 px, `font-size` ≥ 16 px en campos (evita el zoom de iOS), `<input type="date">` nativo. Recordar que en iOS los datos de Safari y de la app instalada están **separados**.
5. **El usuario es un ganadero sin conocimientos técnicos.** Pantallas simples, botones grandes, uso con una mano, confirmación antes de borrar, mensajes claros cuando algo falla. Nunca perder datos sin aviso.
6. **Cuidar los datos existentes.** Cualquier cambio de estructura en IndexedDB requiere subir `DB_VERSION` en `src/db/schema.ts` y agregar la migración en `upgrade()` sin borrar lo que ya hay. Los respaldos viejos (`version: 1`) deben poder restaurarse. `tests/backup.test.ts` compara byte a byte contra `tests/fixtures/respaldo-v1.json`: si esa prueba falla, se rompió el formato.
7. **Seguridad básica.** Todo texto del usuario que se meta en HTML pasa por `esc()`.

## Cómo correr y probar

Requiere Node 20.19+ o 22.12+.

```bash
npm install
npm run dev       # servidor de desarrollo (sin service worker)
npm run check     # revisión de tipos
npm test          # pruebas (Vitest)
npm run build     # tsc + build a dist/ con sw.js y manifest.json
npm run preview   # sirve dist/ en http://localhost:4173, con service worker
```

Netlify corre `npm run build` y publica `dist/` (ver `netlify.toml`).

Pruebas en computadora:

- Restaurar `tests/fixtures/respaldo-v1.json` para tener datos de ejemplo.
- Seguir `tests/checklist-manual.md`.
- Chrome o Edge con DevTools en modo dispositivo (iPhone). **Application → IndexedDB → mi-ganado** para ver los datos; **Application → Service Workers** con "Offline" para probar sin internet (usar `npm run preview`, no `dev`).
- Probar modo oscuro (`prefers-color-scheme: dark`).

Pruebas en iPhone:

- El service worker y la instalación necesitan **HTTPS**. Probar en el sitio de Netlify (o en un deploy preview) desde Safari → Compartir → **Agregar a pantalla de inicio** → abrir desde el ícono.
- Probar: cámara y galería, crear/editar animal, registros, recordatorios, visor de fotos, respaldo con "Guardar en Archivos", restaurar y modo avión.

## Detalles a tener en cuenta

- `animal.potrero` sigue al "Cambio de potrero" más reciente (fecha y, si empatan, `creado`). Si el usuario lo cambia a mano en el formulario y después edita un cambio de potrero, gana el historial.
- El respaldo arma todo el JSON (fotos en base64) en memoria. Con muchas fotos puede pesar bastante en el iPhone.
- El visor de fotos carga todas las fotos completas del animal al abrirse.
- `index.html` tiene un `<meta name="claude:search">` con una descripción de la app.
