# CLAUDE.md — Mi Ganado

## Qué es

**Mi Ganado** es una PWA (aplicación web instalable) para llevar el control del hato de un productor ganadero en Costa Rica.

- Corre **100 % en el celular**. No hay servidor, ni cuentas, ni sincronización.
- Los datos viven en **IndexedDB** del navegador, incluidas las fotos (como `Blob` JPEG). Solo una preferencia de pantalla va en `localStorage`: `mi-ganado-teclado-numeros` (botón «123» puesto). No entra en el respaldo.
- Funciona **sin internet** gracias a un service worker (Workbox) que guarda la app en caché.
- Se publica en **https://ganado.gerardomartinez.dev** (Netlify, desde GitHub). IndexedDB depende del origen: cambiar el dominio deja la app vacía para los usuarios (sus datos quedan en el dominio viejo).
- La única forma de sacar o mover los datos es el **respaldo**: un archivo `.ganado` (`mi-ganado-respaldo-AAAA-MM-DD.ganado`, por dentro un ZIP) que el usuario guarda en Archivos, iCloud o Drive, y que se puede restaurar en otro celular. Los respaldos `.zip` y `.json` de antes se siguen restaurando.

Funciones principales:

- Lista del hato con búsqueda (arete, nombre, potrero, raza, madre, notas; el arete exacto va primero, y «Buscar» abre la ficha si queda uno), botón «123» para el teclado de números y filtros por estado y potrero, todos a la vista.
- Ficha de cada animal: datos, fotos a lo largo del tiempo (con edad del animal en cada foto), historial de registros y recordatorios.
- Pantalla **Potreros** (`#potreros`, botón «Potreros» arriba en la lista): cada potrero con sus animales en finca, si es propio o alquilado, y los archivados aparte; agregar. Avisa los que solo cambian en mayúsculas o tildes. Tocar uno abre su pantalla (`#potrero-<id>`): renombrar (cambia en todos los animales y registros), propio o **alquilado** (tarifa por cabeza al mes, día de pago, modo «Cabezas presentes» o «Por días», desde, hasta y «Pagos al día hasta»), sus pagos, «Unir con otro potrero», archivar y borrar si nadie lo usa. Con pagos no se une ni se borra («Tiene pagos registrados: archívalo en vez de borrarlo.») ni vuelve a ser propio.
- Registros (vacunas, pesos, cambios de potrero, partos, etc.), con «Usados antes» (detalles ya usados en ese tipo) y opción de crear un recordatorio para repetir (atajos 1 mes a 1 año).
- **Registrar a varios** (`#registrar` desde el botón de la lista, `#registrar-<potreroId>` con «Registrar a todos» en la pantalla de un potrero, con sus animales en finca ya marcados), en pantalla completa y 3 pasos: elegir animales en finca (búsqueda por arete o nombre, filtros de potrero, «Sin potrero», sexo y raza sin importar mayúsculas ni tildes, «Marcar los N que se ven», «Quitar todos», contador «N animales elegidos (M no se ven aquí)»), qué registrar (Vacuna, Inyección / medicina, Desparasitación, Tratamiento, Peso, Cambio de potrero o Nota, que pide texto; fecha; detalle con «Usados antes»; recordatorio para cada animal «Sin recordatorio», «En unos días» con atajos o «En una fecha», después del registro; con **Peso**, un campo de kilos por animal elegido y sin recordatorio) y Revisar (qué, fecha, a cuántos, el recordatorio y su texto, cuántos ya tienen ese tipo en esa fecha, «Ver los N animales» con «Quitar»). Guardar hace en una transacción un registro normal por animal (y su recordatorio) y deja el grupo en meta `ultimoLote`; un animal que dejó de estar en finca hace fallar todo. Los ids se hacen una vez por animal: guardar dos veces no repite. En el paso 1, la tarjeta «Último registro en grupo» ofrece «Deshacer» (con confirmación): borra los registros que siguen iguales y los recordatorios sin hacer y sin cambios; lo cambiado se queda. Salir a medias pregunta «¿Salir sin guardar los registros?».
  - Peso (`revisarPesos` en `model/lote.ts`): cada campo se lee con `leerPeso` (0,1 a 3000 kg; «452,5» y «452.5» valen; la hoja de un solo animal sigue con su tope de 9999) y se guarda como texto «452.5» o «452», nunca «452.0» (`pesoGuardado`). Un campo vacío se salta y Revisar dice «N sin peso, no se registran»; si todos quedan vacíos, «Escribe al menos un peso.» y no sigue. Un peso mal escrito no deja seguir: su error va debajo de su campo (`aria-describedby`) y el foco va al primero. El detalle es opcional y el mismo para todos. Cambiar de tipo conserva los pesos escritos.
  - «Último: 412,5 kg (5 ene 2026) · Usar el último peso» sale bajo cada animal que tiene un peso legible (`ultimosPesos`, una sola pasada por los registros); nunca se pone solo. «Siguiente» del teclado (Enter en Android) pasa al campo que sigue y lo centra en la parte visible (`centrarEnVisible`, con `visualViewport`); en iPhone el teclado decimal no tiene «siguiente»: se pasa con las flechas ˄˅ de arriba del teclado. Sin barra fija abajo.
  - Revisar dice «N pesos, uno por animal», la lista abierta con el peso de cada uno y «Quitar», y «Guardar N pesos».
  - Cambio de potrero (`revisarCambio` y `destinoDe` en `model/lote.ts`): «A qué potrero van» (los potreros sin archivar, «Sin potrero» o «Escribir otro potrero», que usa el de nombre exacto, si no uno que solo cambie en mayúsculas o tildes, como `resolverPotrero`; uno nuevo se hace una vez por nombre y queda en el borrador: guardar dos veces no crea dos). Sin recordatorio. Dónde está cada animal se mira en su historial en esa fecha (`potreroEnFecha`: el último cambio hasta ese día; sin cambios, el de la ficha; con cambios solo después, no se sabe): los que ya están en el destino (o sin potrero, si el destino es «Sin potrero») se saltan y Revisar los lista aparte («N ya estaban en C el …: no se registran»; si son todos, «Nadie cambia de potrero»). Revisar: «Van a», «Qué cambia» («Salen de A (alquilado): 12 · de B (propio): 8 → Entran a C (alquilado, por días)») y avisos que no impiden guardar: destino nuevo, archivado («vuelve a usarse»), fecha antes del «desde» o después del «hasta» del destino alquilado, un pago de alquiler de A o de C que termina después de esa fecha («lo pagado no cambia»; Cuentas dirá «Con el historial de hoy daría…») y los que tienen un cambio con fecha posterior («siguen en el potrero de ese cambio»). Guardar (`guardarLote`): en la misma transacción el potrero nuevo o desarchivado, un «Cambio de potrero» normal por animal y el potrero de cada animal según su historial leído en la base (como `sincronizarPotrero`). Los que salen de un potrero alquilado sin fecha de entrada llevan su **entrada anotada al salir** (ver Alquiler): Revisar la muestra en «Entradas que se anotan» con la fecha de cada uno; al guardar se revisa en la base que cada uno siga en ese potrero y sin cambio hacia él, y si no, falla todo con `AlgoCambio` («Algo cambió: vuelve a Revisar. No se guardó nada.»). El alquiler lo cobra exactamente igual que hacerlo animal por animal (`tests/lote-potrero-repo.test.ts`). Deshacer borra los cambios que siguen iguales y cada uno de esos animales vuelve al potrero de su historial; si ya no le queda ningún cambio, al que tenía antes del grupo (`potrerosAntes`); la pregunta cuenta los cambios editados después, que se quedan. La entrada anotada de un animal se borra junto con su salida si sigue igual (la pregunta y el mensaje las cuentan: «También se borra 1 entrada anotada al salir.»); si la salida se editó, las dos se quedan. El potrero creado o desarchivado se queda. El paso de pesos se arma como texto: con 2000 animales tarda unos ms (`lote-repo` lo limita a 300 ms; guardar y deshacer 1800, a 3 s).
- «Foto» en la ficha abre la cámara directo; la galería tiene su botón en la sección Fotos.
- Pestaña **Pendientes**: recordatorios y pagos de alquiler (los vencidos y el próximo de cada potrero alquilado sin archivar, con cabezas y monto, «estimado» en presentes antes del día del pago; de cada potrero, los 3 vencidos más viejos y «y N más») agrupados en Vencidos / Hoy / Próximos 7 días / Más adelante. «Pagar» (vencidos y los que vencen en 7 días) abre una hoja con el monto ya puesto y editable → «Marcar pagado». El punto de la pestaña suma los pagos vencidos («, N pagos de alquiler» para el lector).
- Pestaña **Cuentas** (`#cuentas`): gastos e ingresos de Este mes / Este año / un Rango (los dos días incluidos), con Ingresos, Gastos y el resultado siempre con la palabra («Ganancia», «Pérdida» o «Sin ganancia ni pérdida»), «+ Gasto» y «+ Ingreso», totales por categoría y la lista de movimientos (tocar uno lo edita o lo borra, con confirmación). Botón «Reportes del período» (`#reportes`): el mismo período (se cambia ahí y vuelve igual a Cuentas) en secciones que solo salen si tienen algo: Resultado por mes (tarjetas apiladas con la palabra; «Sin movimientos» en un mes vacío; no en «Este mes»; «Este año» hasta el mes de hoy; un rango recorta el primer y el último mes; tope de 24, los últimos), Ventas (una fila por venta con animales, kilos, precio promedio por kilo redondeado al colón y total; abre la venta y su «‹» vuelve a Reportes), Alquileres (cada potrero alquilado: pagado en el período por fecha de pago, el pendiente más viejo con cabezas y «estimado», cabezas hoy; un archivado solo si tiene pagos en el período y sin próximo) y Ganancia por animal (solo animales de ventas del período: venta menos compra o «Sin precio de compra»; el total solo con los que tienen compra, y «No incluye gastos generales»). Sin gráfico. Montos en colones enteros (`Intl.NumberFormat` es-CR, CRC, sin decimales); el lector de pantalla oye «1500000 colones» (texto aparte, el visible va con `aria-hidden`). Botón «Categorías» (`#categorias`): agregar, renombrar, archivar o volver a usar, y borrar solo si ningún movimiento la usa.
- **Compra y venta**: en el formulario, «Origen» (nacido en finca o comprado); si es comprado, precio y fecha de compra opcionales, que se guardan como gasto `compra_<id>` (nunca en el animal). **Venta por lote** a pantalla completa (`#venta` desde Cuentas, `#venta-<id>` con «Vender este animal» en la ficha), en 3 pasos: elegir animales en finca (búsqueda por arete o nombre), peso y precio por kilo de cada uno (precio «para todos» que no pisa el escrito a mano; el último peso registrado se ofrece con «Usar este peso», no se pone solo; «siguiente» del teclado pasa de campo), y revisar (total por animal y del lote, fecha, comprador y notas). Guardar hace en una sola transacción la venta, cada animal vendido y el ingreso «Venta de animales». `#ver-venta-<id>` la muestra con la ganancia o pérdida de cada animal (venta menos compra, o «Sin precio de compra») y «Borrar venta» (los animales vuelven a la finca y se borra el ingreso). Una venta no se edita: se borra y se hace de nuevo. Salir de una venta a medias pregunta «¿Salir sin guardar la venta?».
- Pestaña **Respaldo**: crear y restaurar respaldos (si hay cuentas, avisa «El respaldo incluye tus cuentas: guárdalo en un lugar privado»), ver espacio usado, si ya está «Lista para usar sin internet», pedir almacenamiento persistente, instrucciones de instalación (con «ábrela una vez con internet») y borrar todo.
- Aviso en la lista si no se ha hecho respaldo o si el último tiene más de 14 días.

## Estructura de archivos

Proyecto Vite + TypeScript (`strict`), sin framework de interfaz. Las vistas arman HTML como texto y un solo listener de `click` delegado atiende los botones (`data-act`).

```
index.html              esqueleto: meta, main#app (la única región «main»), #tabs, inputs de archivo, #toast
README.md               para personas: qué es, instalar en iPhone y Android, respaldos, desarrollar, publicar, decisiones, licencia
LICENSE                 MIT, Copyright (c) 2026 Gerardo Martínez (también "license" en package.json). El sw.js publicado lleva Workbox (MIT, Google): lo dice el README
public/                 íconos, sw-transicion.js y AVISOS-TERCEROS.txt (avisos MIT de Workbox y del polyfill de Vite que van en dist/; si entra otro código de terceros a dist/, se agrega ahí) (se copian tal cual a dist/)
src/
  main.ts               arranque: abre la base, carga, primer render, registra el SW
  pwa.ts                registro de sw.js, versión nueva (revisar, Actualizar) y borrado de la caché vieja "mi-ganado-v1"
  state.ts              S (copia en memoria de la base), ui (estado de pantalla), loadAll, onRender/requestRender
  router.ts             render() por hash y manejo del scroll
  nav.ts                go(hash), currentId()
  actions.ts            listeners delegados: click (data-act), input, change, submit del formulario de animal
  acciones-venta.ts     botones y campos de la pantalla de venta (pasos, aplicar a todos, siguiente, guardar, borrar)
  acciones-registrar.ts botones y campos de «Registrar a varios» (elegir, filtros, pasos, «Usados antes», guardar, deshacer)
  acciones-potrero.ts   pantalla de un potrero (guardar propio o alquilado, «Pagos al día hasta», unir, archivar, borrar) y abrir las hojas de pagar y de un pago
  lib/                  dom ($, esc, closestFrom, leerForm), text (norm, uid), dates (fechas "YYYY-MM-DD", edad), plataforma (iOS, pestaña o instalada), pantalla (Wake Lock), ocupado (trabajos largos en curso y cambios de pantalla)
  model/                types (formato de datos), constants (SEXO, TIPOS, RAZAS), queries (byId, photosOf, nombrePotrero, nombreCategoria, pendientes…), potreros (texto de antes a potreros, id del nombre, Combinar, potrero escrito en un formulario), cuentas (categorías fijas, leer y mostrar montos, períodos, totales, Combinar categorías), ventas (leer pesos, montos de línea, borrador de la venta, armar la venta y su ingreso, el gasto de compra, ganancia, la venta gana al combinar, cuentas reparadas para el respaldo), alquiler (fechas de pago, períodos, estancias, cálculo por presentes o por días, el pago congelado y lo que se revisa de él, combinar, alquileres reparados para el respaldo), reportes (meses del período, resultado por mes, ventas, alquileres y ganancia por animal; solo consultas), lote (registrar a varios: elegir y filtrar, revisar el paso 2, armar un registro y un recordatorio por animal, repetidos y qué borra «Deshacer»)
  db/                   schema (migraciones numeradas), idb (conexión y acceso tipado por tabla), repo (operaciones en una transacción), huerfanos (datos sueltos), errores (sin espacio), blobs (si el navegador guarda fotos)
  photos/               process (redimensionar con canvas), urls (object URLs de miniaturas), intake (cámara/galería), exif (fecha de la toma)
  backup/               zip (escritor y lector estricto), validar, leer (ZIP v2 o JSON v1), export (armar respaldo), restore (por etapas y las hojas de restaurar)
  ui/                   toast (mensajes breves, región #avisos que lee VoiceOver y hoja de error con «Entendido», y escuchar() para listeners async: si un error se escapa, sale esa hoja), ventana (hojas y visor como ventana modal: foco, Escape, resto inerte), sheet (hojas inferiores y confirmBox), progreso (hoja de progreso de respaldos), lightbox (visor de fotos), version (aviso «Hay una versión nueva»), icons (SVG), letra (tamaño de letra del sistema), teclado (hojas sobre el teclado de iOS)
  views/                list, animal, form, pendientes, potreros, potrero (pantalla de un potrero), cuentas, categorias, reportes, venta (los 3 pasos y ver una venta), registrar (los 3 pasos de registrar a varios y la tarjeta de deshacer), ajustes (pestaña Respaldo), tabs, aviso (pantallas de la base), common (remRow, fechaTag)
  sheets/               event (registro), reminder (recordatorio), potrero (agregar), pago (pagar un período; cambiar o borrar un pago), movimiento (gasto o ingreso), categoria (agregar; renombrar, archivar, borrar)
  styles/               base.css (variables, modo oscuro con color-scheme, letra en rem), app.css (componentes)
tests/                  Vitest + fake-indexeddb; fixtures/respaldo-v1.json, respaldo-v2.zip, respaldo-v3.zip, respaldo-v4.zip, respaldo-v5.zip y respaldo-v6.zip, y prueba-entrada-v1.json (un animal sin fecha de entrada, para la prueba manual); checklist-manual.md;
                        migracion-ayudas.ts (esquemas v3 y v4 congelados y la regla de «no perder nada»), migracion-v4.test.ts y migracion-v5.test.ts;
                        cuentas-ejemplo.ts (las cuentas del fixture v4), cuentas-modelo, cuentas-repo, cuentas-pantalla y respaldo-v4;
                        ventas-ejemplo.ts (compra y venta del fixture v5), ventas-modelo, ventas-repo, ventas-pantalla, respaldo-v5 y migracion-v6;
                        alquiler-ejemplo.ts (alquileres y pagos del fixture v6), alquiler-modelo (tabla de casos), alquiler-repo, alquiler-pantalla, respaldo-v6 y migracion-v7;
                        reportes-modelo (una prueba por regla) y reportes-pantalla;
                        lote-modelo (una prueba por regla), lote-repo (una transacción, doble guardado, deshacer, restaurar lo quita, pesos distintos y 2000 animales con tiempo máximo) y registrar-pantalla;
                        lote-potrero-modelo (cambio de potrero en grupo, una prueba por regla) y lote-potrero-repo (el mismo cobro de alquiler que animal por animal en los dos modos, sin fecha de entrada, fecha anterior a otro cambio, ida y vuelta el mismo día, destino archivado, deshacer con potrero y cobro de antes, 2000 animales con tiempo máximo);
                        entrada-alquiler-modelo (entrada anotada al salir: el ejemplo del informe a mano, cuándo sí y cuándo no, la fecha, el grupo y deshacer), entrada-alquiler-repo (hoja y grupo con ₡9000 / ₡7714 / ₡0, pago hecho sin cambios ni «daría», guardar dos veces, deshacer entradas y salidas juntas, AlgoCambio, respaldo de ida y vuelta, fixtures/prueba-entrada-v1.json de la prueba manual, 2000 animales) y entrada-alquiler-pantalla (el aviso en la hoja, el formulario y Revisar, y «Algo cambió»);
                        respaldos-prueba.test.ts (los respaldos grandes de respaldos-prueba/, solo local con RESPALDOS_PRUEBA=1);
                        ciclo-completo.test.ts (datos de todo tipo: exportar, borrar todo, restaurar y comparar cada tabla fila por fila; combinar sin duplicar; el mismo archivo como .zip);
                        a11y-entorno.ts (la app en jsdom con datos de ejemplo; `dibujada(hash)` y `marcaDibujo()` dicen si la pantalla ya se volvió a dibujar) y a11y.test.ts (axe-core en cada pantalla y hoja);
                        helpers.ts (`filas`, `hastaQue(condición, qué)`: espera con tope de 3 s y dice qué no pasó, y `fijarDia`: «hoy» fijo);
                        zona-horaria.ts (globalSetup: TZ de Costa Rica) y zona-horaria.test.ts (falla si no es UTC−6);
                        contraste, estilos y letra revisan el CSS como texto (contraste WCAG, 44 px, 16 px en campos, topes de letra)
e2e/                    Playwright: la app compilada en pantalla de iPhone y de Android. ayudas.ts (abrir con fecha fija, llenar,
                        registrar, anotar un gasto, respaldar), vigilar.ts (cargas de inyección y qué cuenta como «se ejecutó»), fixtures/ (JPEG reales);
                        dia-de-trabajo, cuentas (gasto → Cuentas), venta (venta de 3 animales: elegir, pesos y precios, guardar, Cuentas, borrar), alquiler (potrero alquilado por días y por cabezas → Pendientes → pagar → Cuentas), reportes (Cuentas → Reportes con cifras a mano, cambiar el período, letra al máximo en 320 px), registrar (vacunar a los 3 de un potrero con recordatorio → fichas y Pendientes → volver a abrir → filtros y quitar → deshacer, y cada paso a 320 px con la letra al máximo; pesar a 5 de un potrero con pesos distintos y uno vacío → cada ficha → deshacer, y el paso de pesos a 320 px; mover los 3 de un potrero a uno alquilado por cabezas → Pendientes con las cabezas → deshacer, y el paso 2 y Revisar a 320 px; sacar de un alquilado por días a uno sin fecha de entrada → Revisar con la entrada → Pendientes ₡9000 y ₡7714 → deshacer), pestanas (las 4 pestañas a 320, 375 y 430 px con la letra al máximo), fotos, respaldo, sin-internet, inyeccion, respaldo-manipulado y respaldo-llegada (Android: otros nombres y tipos, archivo cambiado o borrado), y entre-motores (respaldo de WebKit restaurado en Chromium y al revés, con la estructura de los dos ZIP comparada campo por campo; solo con `E2E_ENTRE_MOTORES=1`, job propio del CI en Linux). `node.d.ts`: lo poco de Node que usan los e2e
.github/workflows/      pruebas.yml: en cada PR, tipos, Vitest, cobertura, build y e2e (Chromium)
.github/pull_request_template.md  lista de revisión de cada PR (datos, pruebas, esc, CSP, textos, iPhone)
.gitignore              también respaldos (*.ganado, mi-ganado-respaldo-*), respaldos-prueba/ y .env: el repositorio es público
.oxlintrc.json          oxlint: reglas activas y las apagadas a propósito, cada una con su motivo
.prettierrc.json        Prettier (printWidth 100) y .prettierignore (lo que no formatea)
.git-blame-ignore-revs  commits de solo formato, que «Blame» salta
vite.config.ts          Vite (compila para Safari 16 en adelante), vite-plugin-pwa (sw.js) y Vitest (con el tope de cobertura)
playwright.config.ts    proyectos iphone y android, y el servidor de prueba (build + preview)
manifest.ts             manifiesto de la app instalable (lo usa vite.config.ts)
netlify.toml            build, carpeta dist, Node 22 y cabeceras de caché
```

- Rutas: `""` (hato), `#pendientes`, `#cuentas`, `#categorias`, `#reportes`, `#ajustes` (pestaña «Respaldo»), `#potreros`, `#potrero-<id>`, `#nuevo`, `#animal-<id>`, `#editar-<id>`, `#venta`, `#venta-<id>` (venta que empieza con ese animal, en el paso 2), `#ver-venta-<id>`, `#registrar`, `#registrar-<potreroId>` (registrar a varios con los animales en finca de ese potrero ya marcados).
- Patrón general: cada cambio escribe en IndexedDB, actualiza `S` (a menudo con `loadAll()`) y llama a `requestRender(true)` (`true` = conservar el scroll). Los módulos no importan el router: `router.ts` registra `render` con `onRender`.
- Fotos: completa 1400 px (JPEG 0.78) en la tabla `full`; miniatura 360 px (JPEG 0.7) en `photos`. Cada imagen se suelta al terminar (`close()`, `revokeObjectURL`, canvas a 0×0: Safari tiene tope de memoria para canvas). Si de varias fotos alguna no se puede abrir (por ejemplo HEIC en Chrome de Android), se guardan las demás y se dice cuántas fallaron.
- Manifiesto: `manifest.ts`, que `vite.config.ts` escribe como `manifest.json` (`id: "/"`, nombre, colores `#2f6b3a` y `#f5f1e6`, `standalone`, vertical, íconos 192 y 512 `any` y uno `maskable` aparte con el dibujo dentro del círculo seguro). No cambiar el `id`: Android vería otra app.
- Service worker: `sw.js` generado por Workbox (`generateSW`). Pre-cachea index.html, JS, CSS, íconos y manifiesto; sin conexión, toda navegación responde con `index.html`, salvo `/AVISOS-TERCEROS.txt` (`navigateFallbackDenylist`: se pide al servidor; no está en el precache). Versión nueva (modo `prompt`, sin `skipWaiting`):
  - se revisa al abrir y al volver a la app (como mucho cada hora); se descarga y queda esperando;
  - aviso «Hay una versión nueva de Mi Ganado» con **Más tarde** y **Actualizar**. Actualizar manda `SKIP_WAITING` y recarga una vez cuando la versión nueva ya manda;
  - nunca se recarga sola. El aviso no sale con un respaldo, una restauración o fotos en curso (`lib/ocupado.ts`), con una hoja abierta, el visor, el formulario de animal, la pantalla de venta o la de registrar a varios;
  - si nadie toca Actualizar, la versión nueva entra al abrir la app desde cero.
  - transición (`public/sw-transicion.js`, cargado con `importScripts`): si en el celular nunca corrió una versión con el aviso (marca `aviso-version` en la caché `mi-ganado-ajustes`, la deja `src/pwa.ts`), la versión nueva entra sola una última vez, como las de antes. No borrar ese archivo mientras queden usuarios con versiones de antes de este cambio.

## Modelo de datos

Los tipos están en `src/model/types.ts` y el esquema en `src/db/schema.ts`. Base IndexedDB `mi-ganado`, **versión 7**. Todas las fechas de negocio son texto `YYYY-MM-DD` (fecha local). `creado` es un timestamp en milisegundos (`Date.now()`). Los `id` vienen de `uid()` (base36 de tiempo + aleatorio).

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
| `potreroId` | string | Id del potrero actual (tabla `potreros`) o `""`. Al crear, editar o borrar un registro "Cambio de potrero" pasa a ser el del cambio más reciente (`sincronizarPotrero` en `src/db/repo.ts`). Un cambio a «Sin potrero» (`potreroId` `""`) también cuenta. Si no queda ninguno, no se toca. Hasta la v3 era `potrero`, el nombre como texto. |
| `estado` | `"finca"` \| `"vendido"` \| `"muerto"` | |
| `estadoFecha` | string | Fecha de salida; `""` si está en finca. |
| `estadoNota` | string | Comprador, precio, causa…; `""` si está en finca. |
| `notas` | string | |
| `origen` | `""` \| `"comprado"` \| `"nacido"` | Desde la v6, último campo. `""` = sin indicar (la migración v6 lo pone en los de antes). El precio de compra no va aquí: es el movimiento `compra_<id>`. |

- Un animal que está en una venta no puede cambiar `estado` ni `estadoFecha` a mano (`AnimalEnVenta`): el formulario dice «Vendido en la venta del X. Para devolverlo a la finca, borra la venta.». Tampoco se puede eliminar; eliminar otro animal borra su `compra_<id>` en la misma transacción.

Se exige al menos `arete`, `nombre` o `areteOficial`. Si el arete ya existe en otro animal **en finca**, se pide confirmación.

### `photos` (keyPath `id`, índice `animalId`)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | |
| `animalId` | string | |
| `fecha` | string | `YYYY-MM-DD`. Hoy si viene de la cámara. De la galería, la fecha de la toma del EXIF (`photos/exif.ts`, lector mínimo que solo lee esa fecha); si no la trae, `lastModified` del archivo. Editable. |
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
| `potreroId` | string | Id del potrero, solo si `tipo === "Cambio de potrero"`; si no, `""`. Hasta la v3 era `potrero` (texto). |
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

### `potreros` (keyPath `id`) — desde la versión 4

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | `uid()` si se creó en la app. Los que vienen del texto de antes (migración v4, respaldos v1 y v2): `pt-` + hash del nombre (`idDeNombre` en `model/potreros.ts`), el mismo en cualquier celular; lleva `-`, que `uid()` no usa. |
| `creado` | number | ms. Del texto de antes: el `creado` más viejo de las filas que lo usaban (0 si ninguna). |
| `nombre` | string | Sin espacios en los bordes, nunca vacío. Otro potrero no puede tener el mismo nombre exacto (sí con otras mayúsculas: los une el usuario). |
| `tipo` | `"propio"` \| `"alquilado"` | |
| `archivado` | boolean | Desde la v7 (la migración lo pone en false al final de cada potrero). No sale para elegir en el formulario ni en Pendientes. Solo sin animales en finca. Escribir su nombre en el formulario lo vuelve a usar. |
| `tarifa` | number | Solo alquilado (los propios no llevan estos campos). Colones enteros por cabeza al mes, de 1 a 100 000 000. |
| `diaPago` | number | Solo alquilado. 1 a 31. La fecha de pago del mes es min(día, días del mes): con 31, el 28 o 29 feb. Pago a mes vencido. |
| `modo` | `"presentes"` \| `"prorrateo"` | Solo alquilado. |
| `desde` | string | Solo alquilado. `YYYY-MM-DD`, del 2000 en adelante. |
| `hasta` | string | Solo alquilado. Último día que cuenta (incluido), o `""`. El último período vence en la fecha de pago normal siguiente. |
| `alDiaHasta` | string | Solo alquilado. Los pagos que vencen hasta esa fecha se pagaron fuera de la app, o `""`. Si al guardar hay más de un vencido, el formulario la ofrece ya puesta. |

- Alquiler (`model/alquiler.ts`, puro):
  - estancia de un animal: [entrada, salida). Cada «Cambio de potrero» la abre (ese día cuenta) y el siguiente la cierra (ese día ya no cuenta); un cambio a «Sin potrero» también. Salida final: la fecha de venta o muerte (no cuenta). A→B→C el mismo día: B suma 0;
  - períodos: [fecha de pago anterior, fecha de pago), vence en la fecha de pago. El primero empieza en `desde`; los días ya pagados nunca se cobran otra vez (si cambió el día de pago, el primer período sin pagar empieza donde terminó el último pagado);
  - presentes: tarifa × cabezas con entrada ≤ día del pago < salida (en el último período, el día `hasta`); antes de ese día cuenta las de hoy y dice «estimado»;
  - prorrateo: cada animal paga `Math.round(tarifa × días / días del período completo)`, como mucho una tarifa; el total es la suma de lo ya redondeado;
  - sin fecha de entrada (sin cambio a ese potrero): cuenta desde el día más tardío entre `desde`, el día en que se anotó, el nacimiento (si nació en la finca), la fecha de compra (del gasto `compra_<id>`) y el último cambio. Vendido o muerto sin fecha: sale el día de su último registro. Los dos quedan marcados en Pendientes y en Pagar, con enlace para corregir.
  - **entrada anotada al salir** (`entradaAlSalir`, `eventoEntrada`, `DETALLE_ENTRADA`): al crear un «Cambio de potrero» nuevo que saca a un animal de un potrero alquilado (archivado también) al que nunca tuvo un cambio de entrada, se guarda en la misma transacción otro «Cambio de potrero» normal hacia ese potrero, con la fecha de «sin fecha de entrada» y el detalle «Entrada anotada al salir (no tenía fecha)». Solo si esa fecha es anterior a la salida (una salida a «Sin potrero» también cuenta). Sin ella, el cálculo dejaba de ver al animal en ese potrero y los períodos pendientes perdían sus días (el ejemplo: por días ₡9000 desde el 5 ene, sale el 1 mar → ₡9000, ₡7714 y ₡0, en vez de 0, 0 y 0; en cabezas presentes ₡9000 y ₡0). Se ve antes de guardar: en la hoja de registro (`#e-entrada`), bajo «Potrero actual» del formulario (`#f-entrada`, la salida es de hoy) y en Revisar del grupo. Los pagos hechos no cambian, y el «daría» de Cuentas sigue igual a lo pagado. Sin migración ni cambio del respaldo: es un registro normal, editable en el historial.
  - **casos no cubiertos** (documentados a propósito): (1) un cambio *hacia* el mismo potrero de un animal que está en él sin fecha de entrada (por ejemplo, desde la hoja con fecha de hoy) pierde los días de antes igual que antes del arreglo: no se anota entrada porque no es una salida; (2) editar un registro que ya existe (volverlo «Cambio de potrero» o cambiarle potrero o fecha) no anota entrada, solo crear uno nuevo; (3) un potrero que se vuelve alquilado después de que el animal salió, con un «desde» anterior a esa salida: al salir era propio y no se anotó nada. En los tres, la corrección es anotar a mano el «Cambio de potrero» de entrada en su historial.

- Al escribir un potrero en el formulario o en un registro (`resolverPotrero`): primero el de nombre exacto, si no uno que solo cambie en mayúsculas o tildes (el más viejo), si no se crea uno, en la misma transacción.
- «Cambio de potrero» automático: al crear un animal con potrero, o al cambiarlo en el formulario por otro, se guarda un registro "Cambio de potrero" con fecha de hoy (`potreroAlGuardar` en `db/repo.ts`). No se crea si el potrero no cambió. Vaciar el campo (con un potrero de antes) guarda un cambio a «Sin potrero» (`potreroId` `""`).
- Unir (`unirPotreros`) pasa animales y registros al otro y borra el primero; borrar (`borrarPotrero`) solo si nadie lo usa. Los dos buscan en la base dentro de una sola transacción, y fallan con `PotreroConPagos` si el que desaparece tiene pagos de alquiler. `guardarPotrero` revisa el alquiler como el respaldo, no deja volver a propio con pagos (`PotreroConPagos`) ni archivar con animales en finca (`PotreroConAnimales`). Alquilado → propio sin pagos borra los datos del alquiler.

### `categorias` (keyPath `id`) — categorías propias, desde la versión 5

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | `uid()`. Nunca empieza con `fija-` (reservado). |
| `creado` | number | ms |
| `nombre` | string | Sin espacios en los bordes, nunca vacío, hasta 60. No se repite con otra (fija o propia) del mismo tipo, sin importar mayúsculas ni tildes. |
| `tipo` | `"gasto"` \| `"ingreso"` | |
| `archivada` | boolean | No sale para elegir al anotar; sus movimientos y totales siguen con su nombre. |

Las **fijas** no se guardan: están en `CATEGORIAS_FIJAS` (`model/cuentas.ts`) con ids `fija-…` que no cambian nunca (los guardan los movimientos y los respaldos). Gasto: Medicina y veterinario, Alimento y suplementos, Mano de obra, Alquiler de potrero, Mantenimiento y cercas, Transporte, Compra de animales, Otros gastos. Ingreso: Venta de animales (`automatica`: solo la pone la app al guardar una venta; no se elige a mano), Venta de leche, Otros ingresos. Al elegir, primero las usadas antes (la más reciente arriba).

### `movimientos` (keyPath `id`, índices `fecha` y `animalId`) — gastos e ingresos, desde la versión 5

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | |
| `creado` | number | ms |
| `tipo` | `"gasto"` \| `"ingreso"` | |
| `fecha` | string | `YYYY-MM-DD`. Hoy por defecto; puede ser futura. |
| `monto` | number | Colones enteros, de 1 a 100 000 000 000 (`Number.isSafeInteger`). Al escribirlo (`leerMonto`) se quitan ₡, espacios y los puntos o comas de miles; si termina en separador con 1 o 2 cifras es error «Sin céntimos» (nunca se lee «1500,50» como 150 050). |
| `categoriaId` | string | Fija o propia, del mismo tipo. |
| `detalle` | string | Opcional, hasta 2000. |
| `animalId` | string | El animal, solo en la compra; si no, `""`. |
| `origen` | `"manual"` \| `"compra"` \| `"venta"` \| `"alquiler"` | |
| `refId` | string | El id de la venta en su ingreso, o el del pago en su gasto de alquiler; si no, `""`. |

- `guardarMovimiento` (lo que se anota a mano) exige lo mismo que el respaldo (monto, categoría del mismo tipo, no automática, origen manual): nada que no se pueda restaurar llega a la base.
- **Compra** (`origen: "compra"`): id fijo `compra_<animalId>`, gasto, «Compra de animales», `animalId` del animal, fecha la de «Fecha de compra» (hoy por omisión). Lo guarda `guardarAnimal` en la misma transacción: cambiar el precio no cambia la fecha; vaciarlo lo borra; pasar de comprado a nacido pide confirmación («Se borra el precio de compra ₡X»). «Compra de animales» se sigue pudiendo elegir a mano. Tocarlo en Cuentas abre la ficha.
- **Ingreso de una venta** (`origen: "venta"`): id `venta_<ventaId>`, «Venta de animales», monto = total de la venta, misma fecha, `refId` = la venta. Tocarlo en Cuentas abre la venta.
- **Gasto de un alquiler** (`origen: "alquiler"`): mismo id que su pago (`alq_…`), «Alquiler de potrero», monto y fecha los del pago, `refId` = el pago. Tocarlo en Cuentas abre la hoja del pago: cambiar monto, fecha o detalle cambia pago y gasto en una transacción (la categoría no cambia); borrarlo (con confirmación) borra el pago y el período vuelve a pendiente. «Alquiler de potrero» se sigue eligiendo a mano: esos gastos no cuentan como pagos. Si el historial cambió después de pagar, Cuentas dice «Con el historial de hoy daría ₡X (pagaste ₡Y)» sin cambiar nada.
- Borrar un animal no borra movimientos manuales.

### `pagosAlquiler` (keyPath `id`, sin índices) — desde la versión 7

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | `alq_<potreroId>_<AAAAMMDD>` (el vence): nunca dos pagos del mismo período. |
| `creado` | number | ms |
| `potreroId` | string | Un potrero alquilado. |
| `vence` | string | Fecha de pago del período, válida para `diaPago` (del pago). |
| `periodoDesde`, `periodoHasta` | string | Los días pagados: [desde, hasta). |
| `diasPeriodo` | number | Días del período completo (28 a 31). |
| `conteo` | string | Presentes: el día en que se contaron las cabezas; prorrateo: `""`. |
| `tarifa`, `modo`, `diaPago` | | Congelados al pagar. |
| `cabezas`, `animalDias`, `estimado` | | La foto del cálculo. |
| `calculado` | number | Lo que daba el cálculo (= suma del detalle). |
| `monto` | number | Lo pagado (editable al pagar; colones enteros). |
| `fechaPago` | string | Fecha del gasto (hoy por omisión, editable). |
| `movimientoId` | string | = `id`: su gasto. |
| `detalle` | `{animalId, dias, monto}[]` | Por animal: monto = tarifa (presentes) o `Math.round(tarifa × dias / diasPeriodo)`. |

- Un período pagado nunca cambia solo. `pagarAlquiler` guarda pago y gasto en una transacción y falla con `PagoRepetido` si ese período ya tiene pago. Todo pago pasa por `problemaDePago` (lo mismo que el respaldo).

### `ventas` (keyPath `id`, sin índices) — desde la versión 6

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | `uid()` |
| `creado` | number | ms |
| `fecha` | string | `YYYY-MM-DD`, hoy por omisión. Cada animal queda vendido con `estadoFecha` = esta fecha y `estadoNota` = comprador. |
| `comprador` | string | Opcional, hasta 200. |
| `notas` | string | Opcional, hasta 2000. |
| `total` | number | Suma de los `monto` de las líneas; hasta ₡100 000 000 000. |
| `movimientoId` | string | `venta_<id>`: su ingreso. |
| `lineas` | LineaVenta[] | Dentro de la venta, al menos una. |

Cada línea: `animalId`, `arete` y `nombre` (copia al vender), `pesoDecimas` (kg × 10, entero, de 1 a 30000), `precioKilo` (colones enteros) y `monto` = `Math.round(pesoDecimas × precioKilo / 10)`.

- Peso (`leerPeso`): «452,5» y «452.5» son 4525; dos decimales o más dan «Solo un decimal»; separador seguido de 3 cifras, error de punto de miles; de 0,1 a 3000 kg. El precio usa `leerMonto` («Sin céntimos»).
- Un animal va en una sola línea y en una sola venta. `guardarVenta` hace todo en una transacción (venta, animales vendidos, ingreso) y falla sin cambiar nada si un animal no existe, no está en finca o ya está en otra venta (`AnimalNoDisponible`). `borrarVenta` devuelve los animales a la finca (`estadoFecha` y `estadoNota` vacíos) y borra el ingreso y la venta, también en una.

### `etapa` (keyPath `id`) — restauración en curso

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Id de la foto. |
| `foto` | Foto | Fila lista para `photos` (con miniatura). |
| `full` | Blob | Foto completa ya recodificada. |

Solo tiene filas mientras se restaura. Se vacía al abrir la app, antes y después de restaurar.

### `meta` (keyPath `k`)

| `k` | `v` |
|---|---|
| `"lastBackup"` | Fecha ISO completa (`toISOString()`) del último respaldo guardado o descargado. |
| `"fotosSoloMiniatura"` | Ids de fotos que la migración a v2 conservó copiando la miniatura como foto completa (no tenían `full`). Se avisa en Respaldo. |
| `"ultimoLote"` | El último «Registrar a varios»: `{creado, tipo, fecha, eventos, recordatorios}`, las filas tal como se guardaron, para «Deshacer»; un cambio de potrero lleva además `potrerosAntes` (animal → potrero de su ficha antes del grupo), `potrero` (el destino creado o desarchivado, o null) y, si hubo, `entradas` (las entradas anotadas al salir, una por animal). Una clave nueva de `meta` no cambia la estructura: no subió `DB_VERSION`. No va en el respaldo; restaurar (reemplazar o combinar) y «Borrar todo» la quitan, así que después de restaurar no se ofrece deshacer. |

### Versiones y migraciones

- `MIGRACIONES` en `src/db/schema.ts`: la posición `i` lleva de la versión `i` a la `i+1`; `DB_VERSION` es cuántas hay. Nunca cambiar una publicada; agregar al final. Una migración no borra datos del usuario.
- v1: tablas originales. v2: sin cambio de tablas; las fotos sin `full` reciben su miniatura como `full`. v3: tabla `etapa`. v4: tabla `potreros`; cada nombre distinto de `animals.potrero` y `events.potrero` (sin espacios en los bordes; los vacíos no; también los de datos sueltos) es un potrero propio, y cada fila cambia `potrero` por `potreroId` en el mismo lugar. No une nombres que solo cambian en mayúsculas. v5: tablas `categorias` y `movimientos`, vacías; no toca ninguna fila. v6: tabla `ventas` (vacía) y `origen: ""` al final de cada animal que no lo tenga; no toca nada más. v7: tabla `pagosAlquiler` (vacía) y `archivado: false` al final de cada potrero que no lo tenga (todos quedan propios); no toca nada más.
- Cada migración recibe `listo` y la siguiente empieza cuando la anterior la llama (al terminar su cursor). Sin eso, al subir varias versiones de una vez (v3 → v6), el cursor de la v6 leía animales antes de que la v4 les pusiera `potreroId` y los pisaba con la fila vieja. Las migraciones publicadas solo agregaron esa llamada, sin cambiar lo que hacen.
- `tests/migracion.test.ts` congela el esquema v1, lo llena con el fixture y huérfanos, y comprueba que migra sin perder nada y que una instalación nueva llega al mismo esquema.
- `tests/migracion-v7.test.ts` congela el esquema v6 y hace lo mismo con la v7 (un fallo a mitad deja la v6 intacta), y prueba la cadena de v3 a v7 de una vez.
- `tests/migracion-v6.test.ts` congela el esquema v5 y hace lo mismo con la v6 (cada animal igual más `origen: ""` al final; un fallo a mitad deja la v5 intacta), y prueba subir de v3 a v6 de una vez.
- `tests/migracion-v5.test.ts` congela el esquema v4, lo llena con datos raros y huérfanos y revisa que cada tabla queda igual (mismas filas, mismos campos en el mismo orden, fotos por tipo, tamaño y CRC) y las nuevas vacías; un fallo a mitad deja la base en v4 intacta.
- `tests/migracion-v4.test.ts` congela el esquema v3 y prueba la v4 con datos raros (vacíos, solo espacios, repetidos con espacios, mayúsculas, HTML, emojis, el tope de 200, huérfanos) con la regla de `migracion-ayudas.ts`: mismas filas, mismos campos en el mismo orden, fotos por tipo, tamaño y CRC, e ida y vuelta del nombre. También que un fallo a mitad (lanzado, `DataError` del motor o `ConstraintError` asíncrono) deja la base en v3 intacta. `e2e/migracion.spec.ts` lo hace en un navegador de verdad, y `tests/respaldos-prueba.test.ts` con los respaldos grandes (3000 fotos: 164 ms en fake-indexeddb).
- Si otra pestaña o ventana con una versión vieja tiene la base abierta, la actualización espera con el aviso «Cierra las otras ventanas de Mi Ganado». Si una actualización con datos tarda más de 2 s (`MS_AVISO_ACTUALIZANDO` en `db/idb.ts`), la pantalla dice «Actualizando Mi Ganado» y no se puede tocar nada hasta que termine. Una conexión abierta recibe `versionchange`, se cierra y muestra «Hay una versión nueva».
- Datos sueltos (huérfanos: fotos, registros o recordatorios de un animal que no existe, `full` sin foto, gastos e ingresos de una categoría que no existe, una compra de un animal que no existe, un ingreso de venta sin su venta, una venta sin su ingreso, un pago de alquiler sin su gasto, un gasto de alquiler sin su pago, o un pago de un potrero que no existe): se cuentan en Respaldo y solo se borran con el botón «Limpiar datos sueltos». Una venta sin ingreso no se borra: «Limpiar» le vuelve a hacer el ingreso; a un pago sin gasto, igual. Un gasto de alquiler sin pago queda como gasto anotado a mano (`rec-<id>`). Un pago de un potrero que no existe se borra (solo con el botón). Un movimiento manual de un animal borrado no es suelto.
- Al respaldar, primero `alquilerParaRespaldo` (`model/alquiler.ts`): cada pago lleva su gasto (rehecho si falta), un gasto de alquiler sin pago va como gasto a mano `rec-<id>`, un pago de un potrero que no existe va con un «Potrero recuperado» archivado y uno de un potrero propio lo deja alquilado. Después `cuentasParaRespaldo` (`model/ventas.ts`): el archivo siempre se puede restaurar: cada venta lleva su ingreso (rehecho si falta), un ingreso de venta sin venta y una compra sin animal van como movimientos manuales con id `rec-<id>` («… (recuperada)»), y cada categoría perdida que usa un movimiento va como «Categoría recuperada» archivada (`categoriasParaRespaldo`).

### Formato del archivo de respaldo

**v6 (actual): ZIP sin compresión ("store")**, `mi-ganado-respaldo-AAAA-MM-DD.ganado` (hasta diciembre de 2026 se llamaba `.zip`; el contenido es el mismo):

```
datos.json        { "app": "mi-ganado", "version": 6, "fecha": "<ISO>", "potreros": [...], "animals": [...],
                    "events": [...], "reminders": [...], "categorias": [...], "movimientos": [...],
                    "ventas": [...], "pagosAlquiler": [...],
                    "photos": [{ "id", "animalId", "fecha", "nota", "creado" }] }
fotos/<id>.jpg    la foto completa de cada foto de datos.json (si falta, la miniatura)
```

- v6 trae `pagosAlquiler`, y cada potrero con `archivado` y, si es alquilado, sus datos (tipo y modo de su lista, tarifa entera de 1 a 100 000 000, día 1 a 31, fechas del 2000 en adelante, `hasta` no antes de `desde`). Cada pago, sin recalcular nada (si no, `DANADO`): id = `alq_<potrero>_<vence>`, de un potrero alquilado del archivo, `vence` es fecha de pago de su propio `diaPago`, período y conteo dentro de sus límites, detalle y `calculado` que cuadran, montos enteros; pago y gasto se apuntan entre sí (mismo id, monto y fecha, «Alquiler de potrero»). Un cambio a «Sin potrero» se acepta. Los v1 a v5 llegan con cada potrero `archivado: false` y sin pagos.
- **v5** (respaldos de antes de los alquileres) se sigue restaurando. Una app que conoce hasta v5 rechaza un v6 con `VERSION`.
- v5 trae `ventas` y `origen` en cada animal. Se revisa sin recalcular nada (si no, `DANADO`): cada `monto` = `Math.round(pesoDecimas × precioKilo / 10)` y `total` = la suma; un animal en una sola línea y en una sola venta, y que exista en el archivo; `movimientoId` = `venta_<id>` y ese ingreso existe con `refId` = la venta, el mismo total y la misma fecha; cada `compra_<id>` es un gasto de «Compra de animales» de un animal del archivo. Los v1 a v4 llegan con `origen: ""` y sin ventas.
- **v4** (respaldos de antes de las ventas) se sigue restaurando. Una app que conoce hasta v4 rechaza un v5 con `VERSION`.
- v4 trae las cuentas: categorías propias (id que no empieza con `fija-`, nombre limpio de hasta 60, tipo, `archivada` booleano) y movimientos (monto entero seguro de 1 a 100 000 000 000, categoría fija o del archivo y del mismo tipo, nunca la automática, origen `manual`, `animalId` y `refId` vacíos). Si no, `DANADO`.
- **v3** (respaldos de antes de las cuentas) se sigue restaurando: llega sin categorías ni movimientos. Una app que conoce hasta v3 rechaza un v4 con `VERSION`.
- v3 y v4 traen la tabla `potreros`, y animales y registros con `potreroId`. Cada `potreroId` es `""` o un potrero del mismo archivo (si no, `DANADO`). Dos potreros con el mismo nombre se aceptan (rechazarlos dejaría el archivo sin poder restaurar).
- **v2** (respaldos de antes, mismo ZIP con `"version": 2` y el potrero como texto) se sigue restaurando: el texto pasa a potreros igual que en la migración v4, con los mismos ids. Una app que conoce hasta v2 rechaza un v3 con `VERSION` (el validador v2 descartaba en silencio lo que no conocía: por eso cada dato nuevo sube la versión).

- Lo escribe y lo lee `src/backup/zip.ts`, sin dependencias. Fecha y hora de las entradas en UTC.
- Extensión `.ganado` y tipo `application/octet-stream` (`nombreRespaldo` y `TIPO_RESPALDO` en `backup/export.ts`): Archivos de iOS no lo descomprime al tocarlo (eso armaba ZIP que daban `REEMPACADO`).
  - Compartir: Safari comparte cualquier tipo. Chrome solo comparte una lista de extensiones y tipos, donde no están ni `.ganado` ni `.zip`: `canShare` dice que sí, pero `share()` da `NotAllowedError` y el respaldo se descarga (`entregarRespaldo`).
  - El campo de restaurar (`#inRestore` en `index.html`) lleva `accept=".ganado,.zip,.json,application/octet-stream"`. iOS no conoce `.ganado`; sin `application/octet-stream`, los tipos que sí conoce (zip, json) dejarían el `.ganado` en gris. No poner `application/zip` ni `application/json`. En Android el tipo genérico quita el filtro del selector.
- El lector es estricto:
  - solo acepta los nombres `datos.json` y `fotos/<id>.jpg`, sin `..` y sin repetidos;
  - sin compresión, cifrado, campos extra ni comentario;
  - las entradas van seguidas, sin huecos;
  - revisa el CRC y que el tamaño declarado sea el real;
  - topes: 20001 entradas, 64 MB para `datos.json` y 15 MB por foto.
- Cada foto de `datos.json` tiene exactamente su archivo, y no sobra ninguno. Se revisa que sea JPEG y se recodifica al restaurar.
- Al elegir un archivo se miran los primeros bytes, no el nombre ni el tipo (cambian al pasar por WhatsApp, Drive o Descargas): `PK` es ZIP y `{` es JSON v1. Cualquier otra cosa da el mensaje «no es un respaldo de Mi Ganado».
- Si el archivo no sirve, cada causa tiene su mensaje y termina con «Código: …» (`motivoArchivo` en `backup/restore.ts`): `NO-ES` (ni ZIP ni JSON de la app), `VACIO` (0 bytes; Chrome también da 0 si el archivo se borró después de elegirlo), `INCOMPLETO` (ZIP sin su final o JSON cortado), `REEMPACADO` (otra app volvió a armar el ZIP: compresión, «data descriptor», campos extra, comentario o los archivos dentro de una carpeta, como al descomprimir y comprimir en Archivos de iOS), `SIN-LECTURA` (el navegador no deja leer: `NotReadableError`, `NotFoundError`, `SecurityError`…; se movió, se borró o cambió después de elegirlo), `VERSION` (de una versión más nueva de la app), `GRANDE` y `DANADO` (lo demás: CRC, estructura, datos). Un error de lectura nunca se muestra como «dañado».

**v1 (respaldos de antes): JSON**, que se sigue restaurando:

```json
{ "app": "mi-ganado", "version": 1, "fecha": "<ISO>", "animals": [...], "events": [...], "reminders": [...],
  "photos": [{ "id", "animalId", "fecha", "nota", "creado", "data": "data:image/jpeg;base64,..." }] }
```

En los dos formatos:

- Va solo la foto completa. La miniatura se regenera al restaurar.
- No incluyen `meta`.
- Restaurar ofrece **Reemplazar todo** (vacía las tablas antes, también `potreros`, `categorias`, `movimientos`, `ventas` y `pagosAlquiler`) o **Combinar** (`put` por `id`: si el `id` ya existe, lo sobrescribe). Al combinar, un potrero del archivo con otro id pero el mismo nombre exacto que uno que queda usa ese (`combinarPotreros`), y una categoría con el mismo nombre exacto y el mismo tipo, igual (`combinarCategorias`, sus movimientos pasan a la del celular): no se repiten.
- Al combinar, los pagos de un potrero que se juntó por nombre pasan a ese potrero con el id rehecho; si ese período ya está pagado en el celular, se queda el del celular y el mensaje final dice cuántos se saltaron. El alquiler que queda es el del celular (`combinarPagos`).
- Al combinar, la venta gana: un animal que está en una venta queda vendido aunque el otro lado diga «en finca» (`conVentas`). Si el mismo animal está en dos ventas distintas (una en el celular y otra en el archivo), no cambia nada y dice «El animal con arete X está vendido en dos ventas distintas… Código: DANADO.».
- Reemplazar con un respaldo de antes (`avisoAlReemplazar`) avisa antes:
  - v1 a v3, si el celular tiene movimientos, categorías propias o ventas: «Este respaldo es de antes de las cuentas: si reemplazas, se borran tus gastos, ingresos, ventas, alquileres y pagos.»
  - v4, si el celular tiene ventas o precios de compra: «Este respaldo es de antes de las ventas: si reemplazas, se borran tus ventas, precios de compra, alquileres y pagos.»
  - v5, si el celular tiene pagos o potreros alquilados: «Este respaldo es de antes de los alquileres: si reemplazas, se borran tus alquileres y pagos.»
- Antes de reemplazar, si hay datos (animales, fotos o movimientos) y el último respaldo no es de hoy, pregunta «¿Guardar primero un respaldo?».
- Crear y restaurar muestran una hoja de progreso (`ui/progreso.ts`) con:
  - «N de M (P %)» y una barra;
  - el aviso «No cierres la app ni bloquees el celular hasta que termine»;
  - la pantalla encendida con Wake Lock. Si el celular no lo permite, se muestra un plan B.
- Si el respaldo pasa de 300 MB, antes de empezar avisa cuánto puede tardar (`backup/duracion.ts`).
- Al compartir el archivo dice «Respaldo compartido», porque no se puede saber si el destino lo guardó.
- Restaurar va por etapas:
  1. Cada foto se revisa, se recodifica y se guarda en `etapa`, en tandas de 8.
  2. Al final, una sola transacción pasa todo a las tablas reales. Si algo falla, no cambia nada.

## Versionado de datos

Hay dos números distintos, y cada uno sube por su lado:

- **Versión de la base** (`DB_VERSION` en `src/db/schema.ts`, hoy **7**): la estructura de IndexedDB en el celular. Sube cuando cambia una tabla, un índice o la forma de una fila.
- **Versión del respaldo** (`"version"` en `datos.json`, hoy **6**): el formato del archivo. Sube cuando el archivo trae un dato nuevo, aunque la base no cambie de forma.

| Base | Qué agregó | Respaldo | Qué agregó |
|---|---|---|---|
| v1 | tablas originales | v1 | JSON con fotos en base64 |
| v2 | `full` para fotos sin completa | v2 | ZIP «store», potrero como texto |
| v3 | tabla `etapa` | v3 | tabla `potreros` y `potreroId` |
| v4 | tabla `potreros`, `potreroId` | v4 | categorías y movimientos |
| v5 | `categorias`, `movimientos` | v5 | ventas y `origen` del animal |
| v6 | `ventas`, `origen` | v6 | alquileres y `pagosAlquiler`, `archivado` |
| v7 | `pagosAlquiler`, `archivado` | | |

Reglas (no negociables):

1. **Una migración publicada no se toca nunca.** `MIGRACIONES[i]` lleva de la versión `i` a la `i+1`; un cambio nuevo es una migración nueva **al final**, y `DB_VERSION` es su cantidad. Un celular puede llegar desde cualquier versión vieja y correrá todas en orden, cada una cuando la anterior llama a `listo`.
2. **Una migración no borra datos del usuario** y, si falla a mitad, la base queda como estaba (lo prueba cada `tests/migracion-vN.test.ts` con el esquema anterior congelado). `tests/migracion.test.ts` lleva una base v1 hasta la versión actual de una vez.
3. **Todo respaldo viejo se restaura siempre** (v1 a v6, con sus fixtures en `tests/fixtures/`). Un dato nuevo en el archivo sube la versión del respaldo: una app vieja rechaza un archivo nuevo con `VERSION` en vez de perder en silencio lo que no conoce.
4. **El formato actual está congelado byte a byte** contra `tests/fixtures/respaldo-v6.zip` (`tests/backup.test.ts`). Si esa prueba falla, cambió el formato: o fue sin querer, o toca versión nueva de respaldo con su fixture nuevo (los viejos se quedan).
5. Antes de publicar un cambio de base o de respaldo: probar la vista previa de Netlify restaurando un respaldo real.

## Reglas del proyecto

1. **Cero dependencias en la app publicada; solo dependencias de desarrollo justificadas.** Hoy: `vite`, `typescript`, `vite-plugin-pwa`, `vitest`, `@vitest/coverage-v8`, `fake-indexeddb`, `axe-core`, `jsdom`, `@playwright/test`, `oxlint`, `oxlint-tsgolint` y `prettier`. Ninguna entra en `dist/`.
   - `axe-core` revisa la accesibilidad (WCAG 2.2 A/AA) de cada pantalla y hoja en las pruebas, y `jsdom` le da el DOM que Node no tiene; los dos solo corren en `tests/`.
   - `@vitest/coverage-v8` mide la cobertura (`npm run test:coverage`) con el motor del propio Node, sin instrumentar el código; pone el tope de 90 % a la lógica de datos.
   - `@playwright/test` corre las pruebas de extremo a extremo (`e2e/`). jsdom no tiene canvas, service worker, CSP aplicada ni pantalla: solo un navegador de verdad prueba el recorrido completo (pantalla → IndexedDB → pantalla), las fotos por el canvas, abrir sin internet y que la CSP no deje ejecutar nada. Los navegadores se bajan aparte (`npx playwright install`), fuera del repositorio.
   - `oxlint` y `oxlint-tsgolint` revisan el código (`npm run lint`), con versión exacta (sin `^` ni `~`) y la configuración en `.oxlintrc.json`. `oxlint-tsgolint` agrega las reglas que usan los tipos (`no-floating-promises`, `no-misused-promises`, `await-thenable`): trae typescript-go dentro de su binario, no es otra copia del paquete `typescript`.
     - No se usa ESLint porque `typescript-eslint` no funciona con TypeScript 7: TS 7 no tiene la API de JavaScript que usa (ni siquiera para las reglas sin tipos).
     - Reevaluarlo cuando `typescript-eslint` soporte TypeScript 7.1.
   - `prettier` da al código un formato único y automático (`npm run format`), para que nadie formatee a mano y los cambios muestren solo lo que cambió. Versión exacta, sin plugins; las opciones de siempre salvo `printWidth: 100` (`.prettierrc.json`). No toca los `.md`, `package-lock.json`, `tests/fixtures/`, el CSS (`src/styles/`), `index.html` ni `public/` (`.prettierignore`): varias pruebas leen ese CSS y ese HTML como texto, y `public/` se publica tal cual (formatearlo cambiaría `sw.js` y la app avisaría una versión nueva sin cambios). No choca con oxlint, que no tiene reglas de estilo prendidas: por eso no hace falta `eslint-config-prettier`.
     - El commit que formateó todo está en `.git-blame-ignore-revs`: GitHub lo salta en «Blame». En local: `git config blame.ignoreRevsFile .git-blame-ignore-revs`.

   Nada de frameworks ni CDNs. Antes de agregar cualquier paquete, preguntar.
2. **Textos de la interfaz en español de Costa Rica.** Tuteo ("Agrega", "Toca", "Haz"), vocabulario ganadero local (arete, potrero, hato, finca, desparasitar, monta). Fechas con locale `es-CR`. Nada de jerga técnica en pantalla.
3. **Funciona sin internet.** Toda función nueva debe operar offline. No llamar APIs externas ni cargar recursos de otros dominios. Los archivos nuevos entran solos al precache si coinciden con `globPatterns` en `vite.config.ts` (js, css, html, png); otro tipo de archivo hay que agregarlo ahí.
4. **Prioridad al iPhone.** Probar primero en Safari de iOS y en modo "pantalla de inicio" (standalone). Respetar `env(safe-area-inset-*)`, botones de al menos ~44 px, `font-size` ≥ 16 px en campos (evita el zoom de iOS), `<input type="date">` nativo. Recordar que en iOS los datos de Safari y de la app instalada están **separados**.
5. **El usuario es un ganadero sin conocimientos técnicos.** Pantallas simples, botones grandes, uso con una mano, confirmación antes de borrar, mensajes claros cuando algo falla. Nunca perder datos sin aviso.
6. **Cuidar los datos existentes.** Cualquier cambio de estructura en IndexedDB requiere subir `DB_VERSION` en `src/db/schema.ts` y agregar la migración en `upgrade()` sin borrar lo que ya hay. Los respaldos viejos (JSON `version: 1`) deben poder restaurarse siempre. `tests/backup.test.ts` restaura `tests/fixtures/respaldo-v1.json` (y `respaldo-v2.zip` a `respaldo-v5.zip`), le suma las cuentas de `tests/cuentas-ejemplo.ts`, las ventas de `tests/ventas-ejemplo.ts` y los alquileres de `tests/alquiler-ejemplo.ts` y compara byte a byte el respaldo nuevo contra `tests/fixtures/respaldo-v6.zip`: si esa prueba falla, cambió el formato.
7. **Seguridad básica.** Todo texto del usuario que se meta en HTML pasa por `esc()`.

## Cómo correr y probar

Requiere Node 20.19+ o 22.12+.

```bash
npm install
npm run dev       # servidor de desarrollo (sin service worker)
npm run check     # revisión de tipos
npm run lint      # oxlint con reglas por tipos (.oxlintrc.json)
npm run format    # Prettier: formatea todo (format:check solo revisa, como en el CI)
npm test          # pruebas (Vitest)
npm run test:coverage  # Vitest con cobertura; falla si la lógica de datos baja de 90 % (informe en coverage/)
npm run test:e2e  # Playwright: compila, sirve con preview y corre e2e/ en iPhone y Android
npm run build     # tsc + build a dist/ con sw.js y manifest.json
npm run preview   # sirve dist/ en http://localhost:4173, con service worker
```

Netlify corre `npm run build` y publica `dist/` (ver `netlify.toml`).

Esperas en Vitest: una prueba espera una condición real con `hastaQue` (la pantalla dibujada, la hoja abierta o cerrada, el dato en la base), nunca un número fijo de vueltas. Si la acción recarga datos, se espera también el dibujo (`marcaDibujo`/`dibujada`): `loadAll()` llena `S` tabla por tabla, y una recarga que sigue corriendo pisa los datos de la prueba siguiente. Una sola vuelta (`tanda`) queda solo para revisar que algo **no** pasó.

Fechas y reloj (regla):

- La app usa siempre la fecha local del celular: `today()` y `ymd()` de `lib/dates.ts` (`getFullYear`, `getMonth`, `getDate`). Un instante guardado como ISO (la `fecha` del respaldo, `lastBackup`) se pasa a día local con `ymd(new Date(iso))` o `diasDesde`, nunca con `.slice(0, 10)`: eso da el día UTC, uno de más de 18:00 a 23:59 en Costa Rica.
- `toISOString()` y `getUTC*` solo donde el formato pide UTC: la `fecha` de `datos.json`, `lastBackup` y la fecha y hora de las entradas del ZIP (`backup/zip.ts`).
- Las pruebas fijan el reloj (`fijarDia(año, mes, día)` de `tests/helpers.ts`, mediodía local, solo `Date`; `vi.useRealTimers()` al final) en vez de usar el reloj real: con datos de fechas fijas, el reloj real rompe la prueba el día que llega esa fecha, y cerca de medianoche «hoy» cambia a mitad de la prueba.
- Vitest corre siempre con la hora de Costa Rica: `tests/zona-horaria.ts` (globalSetup en `vite.config.ts`) pone `TZ=America/Costa_Rica` antes de crear los workers, también en el CI (que está en UTC), y `tests/zona-horaria.test.ts` falla si no se aplicó (offset distinto de 360).

Cobertura: el tope de 90 % (sentencias, ramas, funciones y líneas) es solo para la lógica de datos, `src/{db,backup,model,lib,photos}` en conjunto, y para `restore.ts`, `export.ts`, `intake.ts` e `idb.ts` por separado. Las pantallas no llevan tope: las cubren los e2e, que no cuentan en la cobertura de Vitest.

Pruebas de extremo a extremo (`e2e/`):

- La primera vez: `npx playwright install chromium webkit`.
- Corren contra la app compilada en `http://localhost:4173` (si ya hay un `npm run preview` abierto, lo usan tal cual: cerrarlo para probar cambios nuevos).
- «Hoy» es siempre el 10 de marzo de 2026 (`page.clock`), para que Pendientes no dependa del día.
- Proyecto `iphone`: WebKit con pantalla de iPhone 13. En Windows usa Chromium con esa pantalla: en los contextos efímeros que arma Playwright (como la navegación privada) WebKit no guarda `Blob` en IndexedDB, en Windows y en Linux (no se pueden guardar fotos). Con perfil persistente sí (`launchPersistentContext`, como hace `entre-motores.spec.ts`). `IPHONE_WEBKIT=1` lo fuerza. Proyecto `android`: Chromium con pantalla de Pixel 7.
- En WebKit la prueba quita `upgrade-insecure-requests` del `index.html` que sirve (WebKit lo aplica también a `http://localhost`). El resto de la CSP se aplica igual.
- Seguridad: `inyeccion.spec.ts` corre cada carga con la CSP y sin ella (`bypassCSP`), para probar `esc()` solo. Una prueba falla si algo se ejecutó, si la CSP bloqueó algo (llegó al HTML sin escapar), si aparecen elementos o atributos `on*`, o si el texto no se ve tal cual; el mensaje dice la pantalla y el campo.
- WebKit de Playwright no es Safari de iOS: cámara, «Guardar en Archivos», pantalla de inicio y teclado se siguen probando a mano.
- Sin regresión visual por capturas: mantenerla cuesta más de lo que aporta aquí.

CI (`.github/workflows/pruebas.yml`): en cada pull request y en `main`, `npm ci`, tipos, `npm run lint`, `npm run format:check`, `npm test`, la cobertura con su tope, `npm run build` y los e2e. Un job aparte, «entre-motores», instala WebKit y Chromium y corre solo `e2e/entre-motores.spec.ts`, en paralelo; deja los dos respaldos como artefacto. Los e2e corren solo con Chromium (`E2E_SOLO_CHROMIUM=1`), con pantalla de iPhone y de Android: instalar WebKit y sus dependencias en Linux suma minutos a cada corrida, y el motor de Safari se prueba en un iPhone real. Si un e2e falla, el informe de Playwright queda como artefacto del job.

Pruebas en computadora:

- Restaurar `tests/fixtures/respaldo-v2.zip` (o el `respaldo-v1.json`) para tener datos de ejemplo.
- Seguir `tests/checklist-manual.md`.
- Chrome o Edge con DevTools en modo dispositivo (iPhone). **Application → IndexedDB → mi-ganado** para ver los datos; **Application → Service Workers** con "Offline" para probar sin internet (usar `npm run preview`, no `dev`).
- Probar modo oscuro (`prefers-color-scheme: dark`).

Pruebas en iPhone:

- El service worker y la instalación necesitan **HTTPS**. Probar en el sitio de Netlify (o en un deploy preview) desde Safari → Compartir → **Agregar a pantalla de inicio** → abrir desde el ícono.
- Probar: cámara y galería, crear/editar animal, registros, recordatorios, visor de fotos, respaldo con "Guardar en Archivos", restaurar y modo avión.

## Detalles a tener en cuenta

- Pestañas: con cuatro, la letra tiene tope de 17 px y de 4.3vw (`min(.7812rem,17px,4.3vw)`, unos 14 px a 320, 16 a 375 y 17 desde 395) y `overflow-wrap:normal` (sin partir «Pendientes»). Es la excepción documentada en `tests/letra.test.ts` (el resto de los títulos crece hasta el doble); `e2e/pestanas.spec.ts` lo mide.
- `body` lleva `overflow-wrap:anywhere`: una palabra más larga que la pantalla (un código de lote, un enlace pegado) se corta en vez de ensanchar la página y correr las hojas.
- `animal.potreroId` sigue al "Cambio de potrero" más reciente (fecha y, si empatan, `creado`). Si el usuario lo cambia a mano en el formulario y después edita un cambio de potrero, gana el historial.
- El respaldo ZIP no copia las fotos a memoria: las lee de a una para el CRC y el archivo final las referencia. Con 3000 fotos (665 MB) se arma en unos 8 s en Chrome de escritorio.
- El visor de fotos carga todas las fotos completas del animal al abrirse.
- `db/blobs.ts` prueba si el navegador guarda un `Blob` en IndexedDB: donde no se puede, la escritura puede quedar colgada sin error. Corre la primera vez que se va a guardar una foto o restaurar un respaldo con fotos (no al abrir), en una base aparte (`mi-ganado-prueba-fotos`, se borra) y con tope de 5 s. Si dice que no, se repite una vez (un celular lento); el resultado vale para la sesión. Si las dos dicen que no, avisa antes de empezar («Este celular no puede guardar fotos…») y no cambia nada. En Vitest se da por buena (`tests/setup.ts`, `usarPrueba`).
- `drawBlob` exige que `toBlob` entregue `image/jpeg`: si el navegador no sabe hacer JPEG entrega PNG sin avisar, y el respaldo (que exige JPEG) no se podría restaurar.
- En iOS, la app instalada responde `(display-mode: standalone)` en false (bug 264218 de WebKit): la detección usa también `navigator.standalone`.
- `index.html` tiene un `<meta name="claude:search">` con una descripción de la app.
- iOS:
  - En una pestaña de Safari los datos se pueden borrar solos: la lista muestra un aviso fijo para instalarla.
  - En la app instalada, borrar el ícono borra los datos: Respaldo lo avisa.
  - Letra (`ui/letra.ts`): todo el CSS va en rem. En Safari, `html.letra-sistema` usa `font:-apple-system-body`, que sigue a Ajustes → Texto más grande (de 14 a 53 px). Los campos usan `max(16px,min(…rem,32px))`: nunca menos de 16 px (iOS agranda la pantalla) ni tanto que se corte lo escrito. Títulos, pestañas y visor tienen tope (`min(…rem,…px)`, al menos el doble del tamaño normal). Plan B: `LETRA_SISTEMA = false` deja solo rem.
  - Teclado (`ui/teclado.ts`): el teclado no achica la página y tapa las hojas de abajo. Con `visualViewport` la hoja se pone en la parte visible (clase `teclado` en `<html>`). Si eso falla en algún iPhone, `AJUSTE_TECLADO = false` deja el plan B: hoja de 92 % de alto como mucho, desplazable. En Android lo resuelve `interactive-widget=resizes-content` en el viewport. Mientras se escribe se esconden pestañas, botón + y aviso de versión.
