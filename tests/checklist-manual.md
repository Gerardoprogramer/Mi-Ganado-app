# Lista de revisión manual

Correr después de cualquier cambio que toque la interfaz, la base de datos o el service worker.
Primero en Chrome (modo dispositivo iPhone) y, antes de publicar, en un iPhone real desde el ícono de pantalla de inicio.

`npm run test:e2e` ya recorre en un navegador el día de trabajo, las fotos, el respaldo de un celular a otro, abrir sin señal
y los intentos de inyección. No reemplaza esta lista: Playwright no es Safari de iOS. Lo que solo se ve en un iPhone
(cámara, «Guardar en Archivos», pantalla de inicio, teclado, letra del sistema, modo avión) se revisa siempre aquí.

## Datos de prueba

- [ ] Respaldo → Restaurar → elegir `tests/fixtures/respaldo-v2.zip` → «Reemplazar todo».
- [ ] La lista muestra «1 animal en finca». Con el filtro «Todos» salen 3: Arete 1234 (en finca), Arete 55 (vendido) y Pinta (muerta).

## Hato

- [ ] Buscar por arete, nombre, potrero y con tildes («lucera» encuentra «Lucera»).
- [ ] El arete escrito tal cual sale primero (con aretes 12, 112 y 120, buscar «12» deja al 12 arriba).
- [ ] Con un solo animal en la lista, «Buscar» del teclado abre su ficha; con varios, solo esconde el teclado.
- [ ] «123» cambia el teclado a números (se pone verde) y se puede volver a letras; al cerrar y abrir la app sigue como lo dejaste.
- [ ] Filtros En finca / Vendidos / Muertos / Todos y filtro de potrero, todos a la vista sin deslizar de lado.
- [ ] El aviso de respaldo aparece si nunca se ha respaldado o hace más de 14 días.

## Animal

- [ ] Crear animal con foto (cámara y galería), con fecha de nacimiento y con «edad aprox. en meses».
- [ ] Aviso de arete repetido en finca.
- [ ] Editar datos; cambiar estado a Vendido/Muerto muestra fecha y detalle de salida.
- [ ] «Foto» en la ficha abre la cámara directo; «Agregar fotos de la galería» (en Fotos) abre la galería. Sin fotos, tocar la portada vacía abre la cámara.
- [ ] El visor permite deslizar, poner portada, editar fecha/nota y borrar.
- [ ] Registrar vacuna, peso (sale «Último peso») y cambio de potrero (cambia el potrero del animal).
- [ ] Animal nuevo con potrero: el historial empieza con un «Cambio de potrero» de hoy. Editar sin tocar el potrero no agrega nada; cambiarlo por otro agrega uno de hoy; escribir el mismo con otras mayúsculas no agrega nada.

## Potreros

- [ ] Botón «Potreros» arriba en la lista; con letra grande baja a su propia fila sin cortar «Mi Ganado».
- [ ] Cada potrero dice cuántos animales en finca tiene.
- [ ] Renombrar: el nombre nuevo sale en la lista, el filtro, la ficha y el historial de todos sus animales.
- [ ] Nombre repetido exacto: el error sale debajo del campo y VoiceOver lo lee.
- [ ] «La Loma» y «la loma»: sale el aviso «Parecen el mismo potrero»; «Unir con otro potrero» los junta y el aviso se va.
- [ ] Un potrero en uso no muestra «Borrar»; uno sin animales ni registros sí (con confirmación).
- [ ] Tocar un potrero abre su pantalla; con el teclado abierto los seis campos del alquiler se pueden llenar y «Guardar» se alcanza.
- [ ] Archivar: no deja si tiene animales en finca; archivado sale aparte en Potreros y no se ofrece en el formulario; escribir su nombre en la ficha lo vuelve a usar.

## Alquiler de potreros

- [ ] Por días (prorrateo), verificable con calculadora: «La Loma» alquilado, ₡10 000 por cabeza al mes, día de pago 31, desde el 31 ene 2026. Animal A con «Cambio de potrero» a La Loma el 15 ene; animal B el 10 feb. Pendientes, pago del 28 feb: período del 31 ene al 27 feb, 28 días. A: 28 días → ₡10 000. B: del 10 al 27 feb = 18 días → 10 000 × 18 ÷ 28 = 6428,57 → ₡6 429. Total ₡16 429, 2 cabezas.
- [ ] Por cabezas (presentes), verificable con calculadora: «El Bajo» alquilado, ₡12 000, día de pago 5, desde el 6 feb 2026. Animal C entra el 20 feb; animal D entra el 20 feb y muere el 5 mar. Pago del 5 mar: 1 cabeza (D murió el día del pago, no cuenta) → ₡12 000. El del 5 abr sale «estimado» con las cabezas de hoy, sin «Pagar».
- [ ] Febrero con día de pago 29, 30 o 31 vence el 28 (o el 29 en año bisiesto).
- [ ] «Pagar» abre la hoja con el monto ya puesto; cambiarlo y «Marcar pagado»: el gasto «Alquiler de potrero» sale en Cuentas con el potrero y las cabezas.
- [ ] Tocar ese gasto en Cuentas: cambiar el monto cambia el pago; «Borrar este pago» pide confirmación y el período vuelve a Pendientes.
- [ ] Corregir la fecha de entrada de un animal después de pagar: Cuentas dice «Con el historial de hoy daría ₡X (pagaste ₡Y)» y no cambia nada.
- [ ] Un «desde» de hace varios meses: al guardar ofrece «Pagos al día hasta» ya puesto; el segundo «Guardar» guarda.
- [ ] Con pagos, el potrero no muestra «Borrar» ni «Unir» y dice «Tiene pagos registrados: archívalo en vez de borrarlo.»; volver a «Propio» da el error debajo y VoiceOver lo lee.
- [ ] VoiceOver: el botón «Pagar» se lee «Pagar alquiler de La Loma, vence el 28 feb 2026»; los montos, «16429 colones»; la pestaña, «…, 1 pago de alquiler».
- [ ] Letra al máximo: la fila de pago, la hoja de pagar y la pantalla del potrero sin texto cortado; los botones miden 44 px.
- [ ] Antes del merge, en la vista previa de Netlify: restaurar un respaldo real (de la app publicada) con «Reemplazar»; todo sigue ahí, los potreros quedan propios y sin archivar, y un respaldo nuevo se restaura bien en otro navegador.
- [ ] Registro con «Recordarme repetir en (días)» crea el recordatorio; «1 mes», «3 meses», «6 meses» y «1 año» llenan los días.
- [ ] En un registro nuevo, «Usados antes» muestra los detalles de ese tipo ya usados; tocar uno lo pone en Detalle.
- [ ] Eliminar animal borra fotos, registros y recordatorios.

## Cuentas

- [ ] Cuatro pestañas abajo (Mi hato, Pendientes, Cuentas, Respaldo). Con Ajustes → Accesibilidad → Texto más grande al máximo, ninguna palabra se sale ni se parte (iPhone SE y uno grande).
- [ ] «+ Gasto»: el teclado de números sale en «Monto en colones»; la fecha es hoy; las categorías usadas antes salen primero.
- [ ] Montos: «15.000», «15 000» y «₡15000» guardan 15 000; «1500,50» dice «Sin céntimos» debajo del campo y no guarda; 0 y vacío también avisan.
- [ ] El resumen dice Ingresos, Gastos y «Ganancia ₡…» o «Pérdida ₡…» (o «Sin ganancia ni pérdida»).
- [ ] VoiceOver: los montos se leen como «15000 colones», el resultado como «Pérdida de 15000 colones»; nunca «colón costarricense» ni el símbolo suelto.
- [ ] Este mes / Este año / Rango; en Rango, «Hasta» antes de «Desde» muestra el error debajo y VoiceOver lo lee.
- [ ] «+ Ingreso»: no sale «Venta de animales» (llega con la venta de animales).
- [ ] «+ Agregar categoría» dentro de la hoja: la nueva queda elegida; un nombre repetido avisa.
- [ ] Tocar un movimiento lo edita; «Borrar» pide confirmación.
- [ ] Categorías: archivar una la saca de la hoja, pero sus movimientos siguen con su nombre; una usada no se puede borrar; una sin usar sí.
- [ ] Respaldo dice «El respaldo incluye tus cuentas: guárdalo en un lugar privado» (también junto a «Guardar / compartir archivo»).

## Compra y venta

- [ ] Formulario: «Origen» → «Comprado» muestra «Precio de compra» y «Fecha de compra» (hoy). Guardar con 350.000: Cuentas tiene el gasto «Compra de animales» en esa fecha; tocarlo abre la ficha. Cambiar el precio no mueve la fecha; cambiar la fecha mueve el gasto; vaciar el precio lo borra.
- [ ] Pasar de «Comprado» a «Nacido en finca» con precio pregunta «Se borra el precio de compra ₡X…». Cancelar no cambia nada.
- [ ] Cuentas → «Vender animales»: paso 1 busca por arete y solo lista animales en finca; «Siguiente» sin elegir dice «Elige al menos un animal».
- [ ] Paso 2 con el teclado decimal del iPhone: la coma («452,5») funciona; «siguiente» del teclado pasa del peso al precio y al animal siguiente. «Aplicar a todos» no pisa un precio escrito a mano. «Usar este peso» pone el último peso registrado (no se pone solo). Errores: «452,55» → «Solo un decimal»; «1.500» en el peso → sin punto de miles.
- [ ] Paso 3: total por animal y del lote; fecha de hoy; comprador y notas. Guardar → «Venta guardada» y la venta con «Ganancia ₡…» o «Sin precio de compra» por animal.
- [ ] Ficha de un animal vendido: «Compra y venta» con la ganancia; sin «Vender este animal». Editar: estado bloqueado con «Vendido en la venta del X…». Eliminar el animal: dice que hay que borrar la venta primero.
- [ ] «Vender este animal» en la ficha abre el paso 2 con ese animal; «‹» vuelve al paso 1 para agregar más.
- [ ] Salir a medias (pestaña o «‹» del navegador) pregunta «¿Salir sin guardar la venta?»; el aviso de versión nueva no sale en la venta.
- [ ] Borrar venta (con confirmación): los animales vuelven a la finca y el ingreso se va de Cuentas.
- [ ] VoiceOver: cada monto se oye «… colones», cada peso «… kilos»; los pasos se anuncian; el error de un campo se lee al tocarlo.
- [ ] Texto más grande al máximo: los 3 pasos y la venta guardada se leen sin cortes; los botones siguen de al menos 44 px.

## Reportes

Datos (en un celular sin otras cuentas de enero a marzo de 2026; cada cifra se puede sacar con calculadora):

1. Ingreso «Venta de leche» ₡50 000 del 20 feb 2026; gasto «Alimento y suplementos» ₡20 000 del 15 feb 2026.
2. Animal 201 comprado en ₡300 000 (fecha de compra 10 ene 2025); 202 nacido en finca; 203 con «Cambio de potrero» a «El Alto» el 1 feb 2026.
3. Venta del 10 mar 2026 (cambiar la fecha en el paso 3) a «Subasta Upala»: 201 con 400 kg a ₡1000; 202 con 350,5 kg a ₡1100.
4. «El Alto» alquilado: cabezas presentes, ₡8000, día 1, desde el 1 feb 2026. Pagar el del 1 mar 2026 con fecha del pago 10 mar 2026.

- [ ] Cuentas → Rango del 1 ene 2026 al 31 mar 2026 → «Reportes del período»: arriba el mismo rango; secciones Resultado por mes, Ventas, Alquileres y Ganancia por animal, en ese orden.
- [ ] Resultado por mes: Enero «Sin movimientos» (sin ₡0); Febrero 50 000 − 20 000 = «Ganancia ₡30 000»; Marzo 785 550 − 8000 = «Ganancia ₡777 550».
- [ ] Ventas: «2 animales · 750,5 kg · ₡1047 por kilo en promedio» (785 550 ÷ 750,5 = 1046,7) y ₡785 550 (400 × 1000 + 350,5 × 1100). Tocar la fila abre la venta; «‹» vuelve a Reportes, no a Cuentas.
- [ ] Alquileres: El Alto «Pagado en el período ₡8000 (1 pago)»; próximo pago ₡8000, vence el 1 abr 2026 · 1 cabeza; «Cabezas hoy 1 cabeza». Archivarlo (sin animales en finca): sale con «(archivado)» y «Archivado: no se cobra» en este rango, y desaparece en un rango sin pagos (p. ej. abril).
- [ ] Ganancia por animal: 201 «Ganancia ₡100 000» (400 000 − 300 000); 202 «Sin precio de compra» (nunca ₡0). Total «Animales con precio de compra (1): Ganancia ₡100 000», «1 animal sin precio de compra no entra en el total» y la nota «No incluye gastos generales…».
- [ ] Cambiar el período en Reportes (p. ej. solo febrero): las secciones cambian; «‹» vuelve a Cuentas con ese mismo período.
- [ ] «Este mes» no muestra Resultado por mes; «Este año» muestra de enero al mes de hoy, sin meses futuros. Un rango de más de 24 meses muestra los últimos 24 con el aviso.
- [ ] Un período sin nada: «Nada que reportar en este período».
- [ ] Antes del merge, en la vista previa de Netlify (otro dominio: empieza vacía y no toca los datos de la app publicada): restaurar un respaldo real de la finca y abrir Reportes con «Este año» y con un rango del año pasado; las cifras cuadran con Cuentas (la suma de los meses = el resumen del período).
- [ ] VoiceOver: cada sección se anuncia como encabezado; los montos se oyen «… colones»; «Ganancia de 30000 colones», «estimado … colones» en el próximo pago por cabezas antes del día.
- [ ] Texto más grande al máximo en el iPhone más angosto: nada se corta ni se sale por la derecha; los enlaces siguen de al menos 44 px.

## Registrar a varios

Datos: 3 animales en finca en el potrero «Norte» (301 hembra Brahman, 302 macho Brahman, 303 hembra Jersey) y 1 en «Sur» (304 hembra Brahman).

- [ ] Lista del hato: botón «Registrar a varios» arriba. Potreros → Norte: «Registrar a todos (3 animales en finca)».
- [ ] «Registrar a todos» en Norte: los 3 ya marcados, «3 animales elegidos», el filtro Potrero en Norte. «‹» sin tocar nada vuelve al potrero sin preguntar.
- [ ] Siguiente → Vacuna ya elegida, fecha de hoy, detalle «Aftosa», «En una fecha» 10 mar 2027 → Siguiente: «Se registra Vacuna · Aftosa», la fecha, «3 animales», «El 10 mar 2027, uno para cada animal» y «Vacuna: Aftosa (repetir)».
- [ ] «Guardar 3 registros»: mensaje «Registrado a 3 animales, con 3 recordatorios» y vuelve a Norte. Cada ficha (301, 302, 303) tiene un registro «Vacuna · Aftosa» de hoy; la de 304, no. Pendientes → Más adelante: 3 recordatorios «Vacuna: Aftosa (repetir)», uno por animal.
- [ ] Cerrar la app del todo y volver a abrirla: los 3 registros y los 3 recordatorios siguen.
- [ ] Lista → Registrar a varios: arriba la tarjeta «Último registro en grupo: Vacuna del (hoy), a 3 animales, con 3 recordatorios.».
- [ ] Filtros: Raza «Brahman» + Sexo «Hembras» → se ven 301 y 304; «Marcar los 2 que se ven» → «2 animales elegidos»; cambiar a Potrero «Sur» → «2 animales elegidos (1 no se ve aquí)». «Quitar todos» → «Ningún animal elegido»; Siguiente sin nadie: «Elige al menos un animal.».
- [ ] Paso 2: «Nota» sin texto → «Escribe la nota.» debajo del campo; «En unos días» con «0» → error de días; recordatorio en una fecha igual o anterior al registro → «La fecha del recordatorio tiene que ser después del registro.».
- [ ] Repetidos: volver a vacunar a los mismos 3 el mismo día → Revisar avisa «3 de estos animales ya tienen un registro de Vacuna el …». «Ver los 3 animales» → «Quitar» a uno → «Guardar 2 registros». Salir con «‹» o una pestaña pregunta «¿Salir sin guardar los registros?»; «Cancelar» sigue ahí.
- [ ] Doble toque rápido en «Guardar N registros»: se guarda una sola vez (N registros, no 2N).
- [ ] Deshacer: «Deshacer ese registro en grupo» → pregunta «¿Deshacer el registro en grupo? Se borran 3 registros de Vacuna del … y 3 recordatorios.» → «Deshacer»: mensaje «Se deshizo: 3 registros borrados y 3 recordatorios»; las fichas y Pendientes ya no los tienen y la tarjeta desaparece. Si antes se edita uno de los registros o se marca hecho un recordatorio, ese se queda y la pregunta lo dice.
- [ ] Un animal vendido en otra ventana o desde la ficha mientras se armaba el grupo: Guardar dice «El animal Arete … ya no está en la finca. Quítalo y vuelve a guardar. No se guardó nada.» y no se guarda ninguno.
- [ ] Antes del merge, en la vista previa de Netlify: restaurar un respaldo real de la finca; Potreros → el potrero con más animales → «Registrar a todos (N animales en finca)» → Vacuna con recordatorio «1 año» → Guardar: N registros (uno en cada ficha) y N recordatorios en Pendientes. Después restaurar otra vez ese respaldo (Combinar o Reemplazar): la tarjeta «Último registro en grupo» ya no sale.
- [ ] VoiceOver: al cambiar de paso lee «Registrar a varios» y el paso; cada casilla se lee «Arete 301, Brahman · Norte»; «Marcar los N que se ven» anuncia cuántos se marcaron y el total; los errores se leen con su campo.
- [ ] Texto más grande al máximo en el iPhone más angosto: en los 3 pasos nada se sale por la derecha y los botones siguen de al menos 44 px; con el teclado abierto en el detalle, el campo se ve.

### Peso a varios

Datos: 5 animales en finca en el potrero «Corral» (501 a 505). Al 501, desde su ficha, un registro Peso de 412,5 kg con fecha 5 ene 2026.

- [ ] Potreros → Corral → «Registrar a todos (5 animales en finca)» → Siguiente → «Peso»: desaparece «Recordatorio para cada animal» y sale «Peso de cada animal» con 5 campos «Arete 501 (kg)» … «Arete 505 (kg)».
- [ ] Bajo el 501: «Último: 412,5 kg (5 ene 2026)» y «Usar el último peso». El campo sigue **vacío** hasta tocar el botón; los otros 4 no tienen sugerencia.
- [ ] «Siguiente: revisar» con todo vacío: «Escribe al menos un peso.» y el cursor en el campo del 501.
- [ ] Teclado del iPhone: tocar el campo del 501 sale el teclado de números con coma. Con las flechas ˄˅ de la barra de arriba del teclado se pasa al 502, 503… y de vuelta; cada campo al que se llega queda a la vista, no tapado por el teclado (también el 505, el último).
- [ ] Escribir: 501 «Usar el último peso» (412,5), 502 «455,5», 503 «380», 504 vacío, 505 «1.200» → Siguiente: bajo el 505 «Escribe el peso sin punto de miles…» y el cursor ahí. Cambiarlo a «501,5». Probar también «4,55» (error de un decimal) y «0» (mayor que cero) en un campo y volver a dejarlo bien.
- [ ] Cambiar a «Vacuna» y otra vez a «Peso»: los pesos escritos siguen ahí.
- [ ] Revisar: «4 pesos, uno por animal», «1 sin peso, no se registra.», sin fila de recordatorio, y la lista abierta: 501 412,5 kg, 502 455,5 kg, 503 380 kg, 505 501,5 kg, cada uno con «Quitar». «Guardar 4 pesos» → «Registrado a 4 animales».
- [ ] Cada ficha: 501 «Último peso 412.5 kg (hoy)», 502 «455.5 kg», 503 «380 kg», 505 «501.5 kg»; la del 504 no tiene peso. En el historial de cada una, un registro Peso de hoy.
- [ ] Lista → Registrar a varios → «Deshacer ese registro en grupo» → «Se deshizo: 4 registros borrados»; la ficha del 501 vuelve a «412.5 kg (5 ene 2026)».
- [ ] Texto más grande al máximo en el iPhone más angosto: cada «Arete 501 (kg)» se lee entero (sin cortes), el campo y «Usar el último peso» caben, y con el teclado abierto el campo donde se escribe se ve.
- [ ] VoiceOver: cada campo se lee «Arete 501 (kg)», campo de texto; el botón, «Usar 412,5 kilos para Arete 501»; al tocarlo anuncia «Peso puesto: 412,5 kilos»; en Revisar cada fila dice «412,5 kilos».

### Cambio de potrero a varios

Datos: 3 animales en finca en «Norte» (601, 602, 603, creados hoy con ese potrero) y 1 en «La Loma» (604). La Loma alquilada: ₡10 000 por cabeza al mes, día de pago 5, «Cabezas presentes», desde el 5 del mes pasado. Pendientes → el próximo pago de La Loma dice «1 cabeza (estimado: las de hoy)» y ₡10 000.

- [ ] Potreros → Norte → «Registrar a todos (3 animales en finca)» → Siguiente → «Cambio de potrero»: desaparece «Recordatorio para cada animal» y sale «A qué potrero van». «Siguiente: revisar» sin elegir: «Elige a qué potrero van.» debajo del campo.
- [ ] La lista trae los potreros sin archivar («La Loma (alquilado)»), «Sin potrero» y «Escribir otro potrero». Con «Escribir otro potrero» sale «Nombre del potrero»; vacío: «Escribe el nombre del potrero.».
- [ ] Elegir «La Loma (alquilado)», fecha de hoy → Revisar: «Van a La Loma (alquilado, cabezas presentes)», «3 animales» y «Qué cambia: Salen de Norte (propio): 3 → Entran a La Loma (alquilado, cabezas presentes)». «Guardar 3 cambios de potrero» → «Cambio de potrero de 3 animales a La Loma» y vuelve a Norte (0 animales en finca).
- [ ] Pendientes: el próximo pago de La Loma dice «4 cabezas (estimado: las de hoy)» y ₡40 000 (4 × 10 000). Cada ficha (601 a 603) dice Potrero «La Loma» y en el historial «Cambio de potrero → La Loma» de hoy.
- [ ] Otra vez con los 4 (Lista → Registrar a varios → marcar 601 a 604) → Cambio de potrero → «Escribir otro potrero» → «la loma» (en minúscula): Revisar dice «4 ya estaban en La Loma el (hoy): no se registran» y «Nadie cambia de potrero»; no hay botón de guardar. No se crea otro potrero «la loma».
- [ ] Con otros animales en Norte (agrega dos), a La Loma con fecha antes de su «desde» (por ejemplo el 1 del mes pasado): Revisar avisa «La fecha es antes de que empiece el alquiler de La Loma (desde el …): esos días no se cobran.», pero deja guardar.
- [ ] Pagar en Pendientes el pago vencido de La Loma; después mover a alguien a La Loma con una fecha dentro de ese período pagado: Revisar avisa «La fecha cae en un período ya pagado de La Loma: lo pagado no cambia…». Guardar: el pago no cambia y en Cuentas ese gasto dice «Con el historial de hoy daría ₡X (pagaste ₡Y)».
- [ ] Un animal con un cambio de potrero de una fecha posterior (desde su ficha, a «Sur» la semana que viene): en el grupo con fecha de hoy, Revisar avisa «1 de estos animales tiene un cambio de potrero con fecha después del …: sigue en el potrero de ese cambio.» Al guardar, su ficha sigue diciendo «Sur».
- [ ] Un potrero archivado (sin animales): «Escribir otro potrero» con su nombre → Revisar: «… estaba archivado: vuelve a usarse.»; al guardar ya no sale entre los archivados.
- [ ] Deshacer: Lista → Registrar a varios → la tarjeta dice «Cambio de potrero a La Loma del (hoy), a 3 animales.» → «Deshacer ese registro en grupo» → «¿Deshacer el cambio de potrero en grupo? Se borran 3 cambios a La Loma del … y esos animales vuelven al potrero que dice su historial.» → «Deshacer»: los 3 vuelven a Norte y Pendientes otra vez «1 cabeza». Si antes se edita uno de esos cambios en su ficha, ese se queda y la pregunta lo dice.
- [ ] Doble toque rápido en «Guardar N cambios de potrero»: un solo cambio por animal y, si el potrero era nuevo, un solo potrero.
- [ ] Texto más grande al máximo en el iPhone más angosto: el paso 2 con «Nombre del potrero» y Revisar con «Qué cambia» y los avisos caben sin salirse por la derecha.
- [ ] VoiceOver: «A qué potrero van», botón emergente; el error se lee con su campo; en Revisar, «Qué cambia» es un encabezado.

### Entrada anotada al salir (animal sin fecha de entrada)

Datos: Respaldo → restaurar `tests/fixtures/prueba-entrada-v1.json` con «Reemplazar todo» (en un celular de prueba: borra lo que haya). Queda el animal 801 («Prueba entrada»), anotado el 1 ene 2026 en «La Loma», sin ningún «Cambio de potrero». Potreros → La Loma → Alquilado: tarifa 9000, día de pago 5, «Por días», desde el 5 ene 2026 → Guardar. Si ofrece «Pagos al día hasta», bórralo y toca «Guardar» otra vez.

Cuentas para comprobar con calculadora (períodos del 5 al 4 del mes siguiente):

- 5 ene → 4 feb: 31 de 31 días → 9000 × 31 / 31 = **₡9000**.
- 5 feb → 4 mar: sale el 1 mar, cuenta del 5 al 28 feb = 24 de 28 días → 9000 × 24 / 28 = 7714,29 → **₡7714**.
- 5 mar → 4 abr: ya no está → **₡0**.
- Cabezas presentes: el 5 feb estaba → **₡9000**; el 5 mar ya no → **₡0**.

- [ ] Antes de mover: Pendientes → La Loma, «días del 5 ene 2026 al 4 feb 2026» ₡9000 y «días del 5 feb 2026 al 4 mar 2026» ₡9000, y la marca «sin fecha de entrada, se contó desde el 5 ene 2026» en 801.
- [ ] Ficha de 801 → Nuevo registro → «Cambio de potrero», «Nuevo potrero» vacío (Sin potrero), fecha 1 mar 2026: antes de guardar se ve «No tenía fecha de entrada a La Loma: se anota que entró el 5 ene 2026 (desde ese día ya se cobraba), con el detalle «Entrada anotada al salir (no tenía fecha)». Si sabes la fecha real, corrígela en su historial.».
- [ ] En esa hoja, escribir «La Loma» en «Nuevo potrero»: el aviso desaparece (es un cambio hacia el mismo potrero). Cambiar la fecha al 5 ene 2026: también desaparece (no hay días antes de la salida). Volver a vacío y 1 mar → el aviso vuelve.
- [ ] Guardar: el historial muestra dos «Cambio de potrero»: «→ La Loma» del 5 ene 2026 con «Entrada anotada al salir (no tenía fecha)», y el del 1 mar. La ficha dice sin potrero.
- [ ] Pendientes con calculadora: **₡9000** (5 ene–4 feb), **₡7714** (5 feb–4 mar), **₡0** o sin cobro (5 mar–4 abr). Ya no dice «sin fecha de entrada».
- [ ] La entrada se edita como cualquier registro: tocarla, cambiar la fecha al 20 ene 2026 → Guardar. Pendientes: 5 ene–4 feb pasa a 9000 × 16 / 31 = 4645,16 → **₡4645**.
- [ ] Cabezas presentes: restaurar otra vez el archivo, poner La Loma por «Cabezas presentes» y repetir la salida del 1 mar desde la hoja: **₡9000** (vence 5 feb) y **₡0** (vence 5 mar).
- [ ] Un pago ya hecho no cambia: restaurar otra vez, pagar en Pendientes el de 5 ene–4 feb (₡9000) y después hacer la salida del 1 mar. El pago y su gasto en Cuentas siguen en ₡9000 y Cuentas **no** dice «Con el historial de hoy daría…».
- [ ] Formulario: restaurar otra vez, Editar 801 → en «Potrero actual» escribir otro potrero (o borrarlo): bajo el campo sale el mismo aviso (la salida es de hoy). Volver a escribir «La Loma»: desaparece. Guardar con otro potrero: queda la entrada del 5 ene en el historial.
- [ ] En grupo: restaurar otra vez → Registrar a varios → marcar 801 → «Cambio de potrero» a «Sin potrero», fecha 1 mar 2026 → Revisar: «Entradas que se anotan», «1 animal no tenía fecha de entrada a La Loma…» y en la fila de 801 «Entró a La Loma el 5 ene 2026». Guardar → Pendientes ₡9000 y ₡7714.
- [ ] Guardar dos veces seguidas (doble toque en «Guardar 1 cambio de potrero»): una sola entrada en el historial.
- [ ] Deshacer ese grupo: la pregunta dice «También se borra 1 entrada anotada al salir.»; el mensaje «Se deshizo: 1 cambio de potrero borrado y 1 entrada anotada al salir, cada animal volvió a su potrero». 801 vuelve a La Loma, Pendientes otra vez ₡9000 y ₡9000 y «sin fecha de entrada».
- [ ] «Algo cambió»: con Revisar abierto en el grupo, abrir la app en otra pestaña de Safari (misma dirección: comparten los datos) y anotarle a 801 un «Cambio de potrero» a La Loma del 10 ene. Volver y tocar Guardar: «Algo cambió: vuelve a Revisar. No se guardó nada.»; Revisar ya no muestra la entrada.
- [ ] Texto más grande al máximo en el iPhone más angosto: el aviso de la hoja, el del formulario y «Entradas que se anotan» caben sin salirse por la derecha. VoiceOver lee el aviso de la hoja y del formulario al aparecer.

Casos que **no** se cubren (a propósito; la corrección es anotar a mano el «Cambio de potrero» de entrada en el historial):

- [ ] (1) Un cambio **hacia** el mismo potrero: 801 en La Loma sin fecha de entrada → hoja «Cambio de potrero» a «La Loma» con fecha de hoy: no hay aviso ni entrada, y La Loma deja de cobrar los días de antes (solo cuenta desde hoy).
- [ ] (2) Editar un registro que ya existe: una «Nota» de 801 cambiada a «Cambio de potrero» hacia otro potrero no muestra aviso ni anota entrada; solo un registro nuevo lo hace.
- [ ] (3) Un potrero que se vuelve alquilado después de que el animal salió: con La Loma **propia**, sacar a 801 el 1 mar (no hay aviso: no era alquilada); después volver La Loma alquilada desde el 5 ene: 801 no cuenta en La Loma.

## Pendientes

- [ ] Grupos Vencidos / Hoy / Próximos 7 días / Más adelante; número rojo en la pestaña (suma los pagos de alquiler vencidos).
- [ ] Con muchos pagos vencidos de un potrero: salen los 3 más viejos y «y N pagos vencidos más».
- [ ] Marcar hecho y desmarcar.

## Respaldo

- [ ] Preparar respaldo → Guardar/compartir (iPhone: «Guardar en Archivos») y Descargar. El archivo se llama `mi-ganado-respaldo-AAAA-MM-DD.ganado`, y la pantalla Respaldo dice ese nombre.
- [ ] Restaurar con «Reemplazar todo» y con «Combinar».
- [ ] «Reemplazar todo» con datos y sin respaldo de hoy pregunta «¿Guardar primero un respaldo?»; «Guardar respaldo primero» deja guardar el archivo y después reemplaza.
- [ ] Restaurar un respaldo `.zip` de antes (`tests/fixtures/respaldo-v2.zip`) y un `.json` de antes (`tests/fixtures/respaldo-v1.json`): los potreros salen en la pantalla Potreros.
- [ ] Combinar dos veces el mismo respaldo viejo: los potreros no se repiten.
- [ ] Con gastos anotados, «Reemplazar todo» con un respaldo de antes de las cuentas (`respaldo-v3.zip` o anterior) avisa «Este respaldo es de antes de las cuentas: si reemplazas, se borran tus gastos, ingresos y ventas». Cancelar no cambia nada.
- [ ] Con una venta guardada, «Reemplazar todo» con `respaldo-v4.zip` avisa «Este respaldo es de antes de las ventas: si reemplazas, se borran tus ventas y precios de compra».
- [ ] Restaurar `tests/fixtures/respaldo-v5.zip`: Cuentas tiene la venta del 10 dic 2026 (₡1 043 918, comprador con `<b>` visible como texto) y la compra de ₡350 000.
- [ ] Combinar dos veces el mismo `respaldo-v5.zip`: la venta no se repite y sus animales siguen vendidos.
- [ ] Restaurar `tests/fixtures/respaldo-v4.zip`: Cuentas muestra los gastos e ingresos de noviembre y diciembre de 2026 (Rango) y la categoría archivada «Venta de queso».
- [ ] Combinar un respaldo con una categoría del mismo nombre que una del celular: no se repite.
- [ ] Cerrar la app a mitad de una restauración grande: al abrir, los datos están como antes.
- [ ] Archivo que no es respaldo (una foto, un PDF): mensaje «Ese archivo no es un respaldo de Mi Ganado».
- [ ] Al crear y al restaurar sale la hoja de progreso: «N de M (P %)», la barra y «No cierres la app ni bloquees el celular hasta que termine». La pantalla no se apaga mientras tanto (o, si el celular no lo permite, sale el aviso de plan B).
- [ ] Respaldo de más de 300 MB: antes de empezar avisa cuánto puede tardar.
- [ ] Compartir el respaldo dice «Respaldo compartido…», no «guardado».
- [ ] iPhone, en una pestaña de Safari: aviso fijo arriba de la lista («Estás usando Mi Ganado en Safari…»).
- [ ] iPhone, app instalada: Respaldo dice «Si borras el ícono de Mi Ganado, se borran tus datos».
- [ ] Borrar todos los datos pide doble confirmación.

## PWA

- [ ] Modo oscuro.

### Instalación y primera apertura (iPhone)

1. En Safari, abre la app con internet. Toca Compartir → Agregar a pantalla de inicio.
2. Activa el modo avión **antes** de abrir el ícono por primera vez. Abre el ícono y anota si carga o queda en blanco (la app instalada guarda sus archivos aparte de Safari).
3. Cierra la app. Quita el modo avión, abre el ícono y entra a Respaldo: debe decir «✓ Lista para usar sin internet». Ciérrala del todo (desliza hacia arriba).
4. Activa el modo avión y abre el ícono: debe abrir con tus datos.
5. En Android (Chrome): menú ⋮ → Instalar app. El ícono debe verse completo (con la vaca entera) en la pantalla de inicio, sin orejas cortadas.

### Versión nueva

1. Con la app abierta en el celular, publica una versión nueva (deploy preview o producción).
2. Manda la app a segundo plano y vuelve. Debe salir «Hay una versión nueva de Mi Ganado» con **Más tarde** y **Actualizar**.
3. Toca **Más tarde**: el aviso se va. Sal de la app y vuelve: el aviso sale otra vez.
4. Toca **Actualizar**: recarga una vez y quedas en la versión nueva, con los mismos datos.
5. Con otra versión nueva publicada, empieza un respaldo (o una restauración, o abre «Nuevo registro» y escribe a medias): el aviso no debe salir hasta que termines o cierres la hoja.
6. Nunca debe recargarse sola, aunque la dejes abierta mucho rato.
7. Cuando la versión nueva cambia la base (por ejemplo la 6, ventas: todo sigue igual, cada animal con «Origen» sin indicar; la 5, cuentas: todo sigue igual y Cuentas abre vacía; o la 4, potreros): con datos de la versión de antes, al actualizar cada animal sigue en su potrero, las fotos se ven y la pantalla Potreros lista los de antes. Si tarda más de 2 s sale «Actualizando Mi Ganado»; con otra pestaña de Safari abierta en la versión vieja sale «Cierra las otras ventanas de Mi Ganado» y sigue sola al cerrarla.

### Señal mala

1. iPhone: Ajustes → Desarrollador → Network Link Conditioner → perfil **100% Loss** o **Very Bad Network** (para que aparezca «Desarrollador», conecta una vez el iPhone a una Mac con Xcode). Sin Mac: ve a donde haya una rayita de señal en la finca.
2. Abre la app desde el ícono: debe abrir en menos de 1 s, sin quedarse cargando.
3. Agrega un animal con foto y un registro: todo se guarda sin esperar la red.
4. Modo avión: la app abre y funciona igual.

### Teclado

1. Abre un animal → **Registro**. Toca **Detalle**: el campo y el botón **Guardar** deben verse sobre el teclado (o llegar a ellos deslizando la hoja hacia arriba).
2. Repite con **Recordatorio** y con **Nuevo animal** (el último campo, Notas).
3. Toca **Buscar** en la lista: las pestañas de abajo y el botón + se esconden mientras escribes y vuelven al terminar.
4. Si en algún iPhone la hoja queda mal puesta (salta, queda corrida o tapa algo), anota el modelo y la versión de iOS. Se puede dejar solo el plan B con `AJUSTE_TECLADO = false` en `src/ui/teclado.ts`.

### Zoom y orientación

1. En la lista, toca el filtro de potrero y el buscador (también con «123» puesto): la pantalla no se agranda.
2. Toca dos veces rápido un texto de la ficha: no hace zoom. Con dos dedos sí se puede agrandar.
3. Gira el iPhone a horizontal (sin bloqueo de rotación): nada queda debajo del notch o de la isla, ni en la lista, ni en las hojas, ni en el visor de fotos.

### Fotos

1. **Foto** en la ficha (o **Tomar foto** en el formulario de animal): abre la cámara sin hoja de por medio y se guarda derecha (prueba vertical y horizontal) con la fecha de hoy.
2. **Agregar fotos de la galería** en la ficha (o **Galería** en el formulario): elige 10 fotos a la vez, entre ellas una HEIC normal y, si tienes, una de 48 MP («HEIF Máx»). Se guardan todas, sin cerrarse la app.
3. Elige de la galería una foto vieja (de hace meses): debe quedar con la fecha en que se tomó, no la de hoy.
4. Android (Chrome): elige una foto HEIC (por ejemplo, una que te pasaron por Drive) junto con otras JPG. Las JPG se guardan y sale «…1 no se pudo abrir. Puede estar en un formato que este celular no abre (como HEIC)…».
5. Android: **Foto** en la ficha y **Tomar foto** en el formulario abren la cámara.

## Compatibilidad del navegador (iPhone real)

Lo que Playwright no confirma porque su WebKit no es Safari de iOS. Antes de empezar, anota la versión de iOS
(Ajustes → General → Información). Todo desde el ícono de pantalla de inicio, salvo donde dice «Safari».

| # | API | Pasos | Qué debe pasar | Si no pasa |
|---|---|---|---|---|
| 1 | IndexedDB con Blob | Ficha → **Foto** → toma una. Cierra la app del todo (desliza hacia arriba) y ábrela. Toca la foto. | La foto sigue ahí y el visor la muestra nítida (la completa, no la miniatura). Nunca sale «Este celular no puede guardar fotos». | Si sale ese aviso, el iPhone no guarda Blob: anota la versión de iOS. |
| 2 | createImageBitmap (orientación) | Desde la galería: una foto vertical, una horizontal, una con el iPhone de cabeza y una selfie. | Las cuatro quedan derechas en la miniatura y en el visor, como en Fotos. | Si alguna sale girada, falla `imageOrientation: "from-image"`: anota cuál. |
| 3 | createImageBitmap (HEIC) | Ajustes → Cámara → Formatos → **Alta eficiencia**. Toma una foto con la cámara de iOS y elígela de la galería. | Se guarda derecha, sin «no se pudo abrir». | Anota si falla con «Más compatible» también. |
| 4 | canvas.toBlob (memoria) | Galería → elige 20 fotos a la vez. Después, en otro animal, 20 más. | Se guardan todas; la app no se recarga ni se cierra. | Si la app se recarga, el canvas se quedó sin memoria: anota cuántas fotos. |
| 5 | navigator.share con archivo | Respaldo → **Crear respaldo** → al terminar, **Guardar** → **Guardar en Archivos** → En mi iPhone. Abre Archivos. | Sale la hoja de compartir con el `.ganado`. En Archivos el `.ganado` pesa más de 0 KB. La app dice «Respaldo compartido…». | Si en vez de la hoja sale una descarga, `canShare` dijo que no: anota la versión de iOS. |
| 6 | navigator.share (cancelar) | Repite el 5 pero cierra la hoja de compartir sin elegir nada. | No sale ningún mensaje y el aviso de «último respaldo» no cambia. | Si dice «Respaldo compartido», el `AbortError` no llegó. |
| 7 | navigator.share (doble toque) | Repite el 5 tocando **Guardar** dos veces rápido. | Sale una sola hoja de compartir, sin descarga extra. | Anotar. |
| 8 | storage.persist / persisted | Respaldo, en la app instalada. Después lo mismo en una pestaña de Safari. | Instalada: «✓ El celular protege estos datos de borrado automático». En Safari puede salir el botón **Pedir protección de datos**: tócalo y debe salir un mensaje. | Si la instalada no está protegida, anota la versión de iOS (WebKit lo da por heurística). |
| 9 | storage.estimate | Respaldo. | iOS 17 o más nuevo: «Espacio usado: N MB». iOS 16: solo los animales y fotos, sin MB, y sin error. | Anotar. |
| 10 | Service worker | Ver «Instalación y primera apertura»: Respaldo dice «✓ Lista para usar sin internet»; con modo avión la app abre desde cero y guarda un registro. | Abre sin señal y guarda. | Si queda en blanco, el service worker no tomó la app. |
| 11 | input capture | Ficha → **Foto**. | Abre la cámara directo, sin el menú «Fototeca / Tomar foto / Elegir archivo». | Si sale el menú, anótalo con la versión de iOS (igual se puede elegir «Tomar foto»). |
| 12 | display-mode / navigator.standalone | Abre la app desde el ícono y entra a Respaldo. Después ábrela en una pestaña de Safari y mira la lista. | Instalada: sale «Si borras el ícono de Mi Ganado, se borran tus datos» y no salen las instrucciones de instalar. Safari: aviso fijo «Estás usando Mi Ganado en Safari…». | Si la instalada pide instalarse, falló la detección. |
| 13 | Wake Lock (pantalla encendida) | Ajustes → Pantalla y brillo → Bloqueo automático: **30 segundos**. Con 100 fotos o más, crea un respaldo y no toques la pantalla. | iOS 18.4 o más nuevo: la pantalla no se apaga hasta que termina. iOS 16.4 a 18.3: WebKit no la mantenía encendida en apps instaladas: puede apagarse. | Anota la versión de iOS, si se apagó y si salió el aviso de plan B. |
| 14 | Archivo `.ganado` en iPhone | Guarda un respaldo en Archivos (fila 5). Abre Archivos y toca el `.ganado`. Después, en Mi Ganado → Respaldo → **Elegir archivo de respaldo**, busca ese archivo. | Archivos no lo descomprime ni crea una carpeta. En el selector, el `.ganado` se puede tocar (no sale en gris) y abre la hoja «Restaurar respaldo». Un `.zip` viejo también se puede elegir. | Si sale en gris, iOS no acepta `application/octet-stream` para `.ganado`: anota la versión de iOS. |
| 15 | Archivo `.ganado` por WhatsApp | Desde Archivos, comparte el `.ganado` por WhatsApp (como documento) a otro celular y restáuralo allá. | Llega con el mismo nombre y restaura. Si algo falla, el mensaje termina con «Código: …». | Anota el código. |
| 16 | Android | En Chrome de Android: Respaldo → **Guardar / compartir archivo**. Después **Elegir archivo de respaldo** desde Descargas. | Se descarga `mi-ganado-respaldo-AAAA-MM-DD.ganado` en Descargas (Chrome no comparte `.ganado`), y el selector lo deja elegir. | Si se guarda con otro nombre o extensión, anótalo. |

## Accesibilidad

### Al sol y con guantes

1. Con el brillo al máximo, al sol (o junto a una ventana): se leen las fechas grises, «Hoy» en naranja, el número de las insignias y el nombre sobre la portada, también con una foto clara.
2. En el formulario de animal y en las hojas se ve el borde de cada campo; las tarjetas se separan del fondo.
3. Modo oscuro: el número de las insignias (lista y pestaña Pendientes) y «Vendido» se leen en texto oscuro.
4. Con un guante o el dedo gordo: marca un recordatorio con el círculo, toca «1 semana» y los filtros de la lista sin fallar.
5. Al editar un registro o un recordatorio, «Borrar este registro» está abajo, aparte de Guardar.
6. En el visor, Borrar está arriba a la derecha; abajo solo ‹ Portada Editar ›.
7. Restaurar: «Reemplazar todo lo que hay ahora» se ve en rojo.

### Tamaño de letra

En iPhone: Ajustes → Accesibilidad → Pantalla y tamaño del texto → Texto más grande (con «Tamaños más grandes» activado para llegar al máximo). Probar en la app instalada.

1. Con la letra al mínimo: todo se lee y los campos no agrandan la pantalla al tocarlos.
2. Con la letra al máximo, en la lista, la ficha, Registrar, Recordar, editar un registro, el visor, Pendientes, Respaldo y el formulario de animal:
   - no hay texto cortado ni nada que obligue a deslizar de lado;
   - los botones bajan de fila en vez de salirse;
   - en Datos de la ficha, el valor baja debajo de su etiqueta;
   - las pestañas de abajo se leen y el botón + no las tapa.
3. Plan B, si algo se rompe en un iPhone: `LETRA_SISTEMA = false` en `src/ui/letra.ts`. La letra deja de seguir a Ajustes (queda solo el zoom de Safari).
4. Modo oscuro: el ícono del calendario en los campos de fecha se ve (no negro sobre oscuro).

### VoiceOver (iPhone) y teclado

Activar VoiceOver: Ajustes → Accesibilidad → VoiceOver (o triple clic al botón lateral si está configurado).

1. Lista: el buscador se lee «Buscar animal»; el botón de al lado, «123, teclado de números» con su estado. Los filtros dicen «seleccionado» en el que está puesto. La insignia se lee «2 recordatorios pendientes, con alguno para hoy o vencido»; la pestaña, «Pendientes, 1 para hoy o vencido».
2. Abre un animal: VoiceOver empieza en su título. La portada se lee «Ver fotos: …, botón». Las filas del historial y de recordatorios se leen como botones; el círculo dice «Marcar como hecho: <texto>».
3. Toca Registrar: VoiceOver lee «Nuevo registro». Con un dedo deslizando no se sale de la hoja a la página de atrás. Toca Cancelar: vuelve a «Registrar».
4. Guarda un registro: se oye «Guardado».
5. Visor: «Fotos de <animal>», cada foto con su fecha, «Foto siguiente», «2 de 3». Cierra: vuelve a la portada.
6. Formulario de animal nuevo vacío → Guardar: el error queda debajo del arete y VoiceOver lo lee con el campo.
7. Error (por ejemplo, restaurar un archivo que no es respaldo): sale una hoja con «Entendido», que no se va sola.
8. Vuelve a la lista desde un animal: VoiceOver queda en la tarjeta de ese animal.
9. Con teclado (Chrome de escritorio): Tab recorre todo; en una hoja, Tab da la vuelta adentro y Escape la cierra.
