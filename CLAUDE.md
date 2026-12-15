# CLAUDE.md — Mi Ganado

## Qué es

**Mi Ganado** es una PWA (aplicación web instalable) para llevar el control del hato de un productor ganadero en Costa Rica.

- Corre **100 % en el celular**. No hay servidor, ni cuentas, ni sincronización.
- Los datos viven en **IndexedDB** del navegador, incluidas las fotos (como `Blob` JPEG).
- Funciona **sin internet** gracias a un service worker que guarda la app en caché.
- La única forma de sacar o mover los datos es el **respaldo**: un archivo `.json` que el usuario guarda en Archivos, iCloud o Drive, y que se puede restaurar en otro celular.

Funciones principales:

- Lista del hato con búsqueda (arete, nombre, potrero, raza, madre, notas) y filtros por estado y potrero.
- Ficha de cada animal: datos, fotos a lo largo del tiempo (con edad del animal en cada foto), historial de registros y recordatorios.
- Registros (vacunas, pesos, cambios de potrero, partos, etc.), con opción de crear un recordatorio para repetir.
- Pestaña **Pendientes**: recordatorios agrupados en Vencidos / Hoy / Próximos 7 días / Más adelante.
- Pestaña **Respaldo**: crear y restaurar respaldos, ver espacio usado, pedir almacenamiento persistente, instrucciones de instalación y borrar todo.
- Aviso en la lista si no se ha hecho respaldo o si el último tiene más de 14 días.

## Estructura de archivos

No hay build, ni bundler, ni `package.json`. Lo que está en el repo es lo que se sirve.

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Toda la app: HTML, CSS (dos bloques `<style>`) y JavaScript (un solo `<script>` al final). |
| `manifest.json` | Manifiesto PWA: nombre, colores (`#2f6b3a` verde, `#f5f1e6` crema), `display: standalone`, orientación vertical, íconos. |
| `sw.js` | Service worker. Pre-cachea los archivos de la app. Estrategia *network-first*: intenta la red, guarda la respuesta en caché y, sin conexión, responde desde la caché (o `index.html` como respaldo). Nombre de caché: `mi-ganado-v1`. |
| `icon-192.png`, `icon-512.png` | Íconos del manifiesto (Android / Chrome). |
| `apple-touch-icon.png` | Ícono para "Agregar a pantalla de inicio" en iPhone. |

### Organización del JavaScript en `index.html`

El código está dividido por comentarios `/* ===== sección ===== */`:

- **utilidades**: `$`, `esc` (escapar HTML), `norm` (quitar tildes para buscar), `uid`, manejo de fechas como texto `YYYY-MM-DD` (`today`, `parse`, `addDays`, `addMonths`, `fmt` con locale `es-CR`, `daysDiff`), `edad()`. Listas fijas: `SEXO`, `TIPOS` (tipos de registro), `RAZAS`.
- **base de datos**: `openDB`, helpers `getAll/getOne/put/del/clear`, `loadAll()` que carga todo en el estado en memoria `S`. Estado de interfaz en `ui`.
- **avisos y ventanas**: `toast()`, hojas inferiores (`sheet`, `closeSheet`, `confirmBox`).
- **fotos**: redimensiona con `<canvas>` a dos tamaños (completa 1400 px, calidad 0.78; miniatura 360 px, calidad 0.7) y las guarda.
- **iconos**: SVG en línea (`IC`).
- **pendientes / vistas**: funciones `view*()` que devuelven HTML como texto; `renderList()` pinta la lista filtrada.
- **formularios en ventana**: `eventSheet`, `remSheet`, `photoSheet`.
- **visor de fotos**: `openLightbox` (deslizar, portada, editar fecha/nota, borrar).
- **respaldo**: `buildBackup`, `restaurar`, `markBackup`, `descargar`.
- **acciones**: un solo listener de `click` delegado con `data-act`, más listeners de `input`, `change` y `submit`.
- **router**: por `location.hash`. Rutas: `""` (hato), `#pendientes`, `#ajustes` (pestaña "Respaldo"), `#nuevo`, `#animal-<id>`, `#editar-<id>`.
- **arranque**: abre la base, renderiza, pide almacenamiento persistente y registra el service worker (solo en `http:`/`https:`).

Patrón general: cada cambio escribe en IndexedDB, luego actualiza `S` (a menudo con `loadAll()`) y llama a `render(true)` (`true` = conservar el scroll).

## Modelo de datos

Base IndexedDB `mi-ganado`, **versión 1**. Todas las fechas de negocio son texto `YYYY-MM-DD` (fecha local). `creado` es un timestamp en milisegundos (`Date.now()`). Los `id` vienen de `uid()` (base36 de tiempo + aleatorio).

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
| `potrero` | string | Potrero actual. Se actualiza también con un registro "Cambio de potrero" nuevo. |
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

1. **Sin dependencias innecesarias.** Nada de frameworks, librerías, CDNs ni paso de build. HTML, CSS y JavaScript puros en los archivos que ya existen. Si algo parece necesitar una librería, preguntar antes.
2. **Textos de la interfaz en español de Costa Rica.** Tuteo ("Agrega", "Toca", "Haz"), vocabulario ganadero local (arete, potrero, hato, finca, desparasitar, monta). Fechas con locale `es-CR`. Nada de jerga técnica en pantalla.
3. **Funciona sin internet.** Toda función nueva debe operar offline. No llamar APIs externas ni cargar recursos de otros dominios. Si se agrega un archivo nuevo, sumarlo a `ASSETS` en `sw.js`. Al cambiar archivos cacheados, subir la versión de la caché (`mi-ganado-v1` → `v2`…).
4. **Prioridad al iPhone.** Probar primero en Safari de iOS y en modo "pantalla de inicio" (standalone). Respetar `env(safe-area-inset-*)`, botones de al menos ~44 px, `font-size` ≥ 16 px en campos (evita el zoom de iOS), `<input type="date">` nativo. Recordar que en iOS los datos de Safari y de la app instalada están **separados**.
5. **El usuario es un ganadero sin conocimientos técnicos.** Pantallas simples, botones grandes, uso con una mano, confirmación antes de borrar, mensajes claros cuando algo falla. Nunca perder datos sin aviso.
6. **Cuidar los datos existentes.** Cualquier cambio de estructura en IndexedDB requiere subir la versión en `indexedDB.open("mi-ganado", N)` y migrar en `onupgradeneeded` sin borrar lo que ya hay. Los respaldos viejos (`version: 1`) deben poder restaurarse.
7. **Seguridad básica.** Todo texto del usuario que se meta en HTML pasa por `esc()`.

## Cómo correr y probar

No hay instalación ni build. Hay que servir la carpeta por HTTP: el service worker no se registra con `file://`, aunque la app sí abre.

```bash
# desde la raíz del proyecto
python -m http.server 8000
# abrir http://localhost:8000
```

Pruebas en computadora:

- Chrome o Edge con DevTools en modo dispositivo (iPhone).
- **Application → IndexedDB → mi-ganado** para ver los datos.
- **Application → Service Workers** con "Offline" para probar sin internet.
- Probar modo oscuro (`prefers-color-scheme: dark`): la app tiene paleta propia.

Pruebas en iPhone:

- El service worker y la instalación necesitan **HTTPS** (o `localhost`). Para probar desde el celular, publicar la carpeta en un hosting estático con HTTPS o usar un túnel HTTPS hacia el servidor local.
- Abrir en Safari → Compartir → **Agregar a pantalla de inicio** → abrir desde el ícono.
- Probar: cámara y galería, crear/editar animal, registros, recordatorios, visor de fotos, respaldo con "Guardar en Archivos", restaurar, y modo avión.

No hay pruebas automáticas. Revisar a mano los flujos afectados por cada cambio.

## Detalles a tener en cuenta

- Los registros "Cambio de potrero" solo actualizan `animal.potrero` al **crearse**. Editar o borrar el registro no cambia el potrero del animal.
- El respaldo arma todo el JSON (fotos en base64) en memoria. Con muchas fotos puede pesar bastante en el iPhone.
- El visor de fotos carga todas las fotos completas del animal al abrirse.
- `sw.js` guarda en caché cualquier respuesta GET del mismo origen, incluso errores.
- `index.html` tiene un `<meta name="claude:search">` con una descripción de la app.
