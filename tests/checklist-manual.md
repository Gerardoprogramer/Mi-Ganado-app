# Lista de revisión manual

Correr después de cualquier cambio que toque la interfaz, la base de datos o el service worker.
Primero en Chrome (modo dispositivo iPhone) y, antes de publicar, en un iPhone real desde el ícono de pantalla de inicio.

## Datos de prueba

- [ ] Respaldo → Restaurar → elegir `tests/fixtures/respaldo-v2.zip` → «Reemplazar todo».
- [ ] La lista muestra «1 animal en finca». Con el filtro «Todos» salen 3: Arete 1234 (en finca), Arete 55 (vendido) y Pinta (muerta).

## Hato

- [ ] Buscar por arete, nombre, potrero y con tildes («lucera» encuentra «Lucera»).
- [ ] Filtros En finca / Vendidos / Muertos / Todos y filtro de potrero.
- [ ] El aviso de respaldo aparece si nunca se ha respaldado o hace más de 14 días.

## Animal

- [ ] Crear animal con foto (cámara y galería), con fecha de nacimiento y con «edad aprox. en meses».
- [ ] Aviso de arete repetido en finca.
- [ ] Editar datos; cambiar estado a Vendido/Muerto muestra fecha y detalle de salida.
- [ ] Agregar foto desde la ficha; el visor permite deslizar, poner portada, editar fecha/nota y borrar.
- [ ] Registrar vacuna, peso (sale «Último peso») y cambio de potrero (cambia el potrero del animal).
- [ ] Registro con «Recordarme repetir en (días)» crea el recordatorio.
- [ ] Eliminar animal borra fotos, registros y recordatorios.

## Pendientes

- [ ] Grupos Vencidos / Hoy / Próximos 7 días / Más adelante; número rojo en la pestaña.
- [ ] Marcar hecho y desmarcar.

## Respaldo

- [ ] Preparar respaldo → Guardar/compartir (iPhone: «Guardar en Archivos») y Descargar. El archivo se llama `mi-ganado-respaldo-AAAA-MM-DD.zip`.
- [ ] Restaurar con «Reemplazar todo» y con «Combinar».
- [ ] «Reemplazar todo» con datos y sin respaldo de hoy pregunta «¿Guardar primero un respaldo?»; «Guardar respaldo primero» deja guardar el archivo y después reemplaza.
- [ ] Restaurar un respaldo `.json` de antes (`tests/fixtures/respaldo-v1.json`).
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

1. En la lista, toca el filtro de potrero: la pantalla no se agranda.
2. Toca dos veces rápido un texto de la ficha: no hace zoom. Con dos dedos sí se puede agrandar.
3. Gira el iPhone a horizontal (sin bloqueo de rotación): nada queda debajo del notch o de la isla, ni en la lista, ni en las hojas, ni en el visor de fotos.

### Fotos

1. **Tomar foto**: se guarda derecha (prueba vertical y horizontal) con la fecha de hoy.
2. **Galería**: elige 10 fotos a la vez, entre ellas una HEIC normal y, si tienes, una de 48 MP («HEIF Máx»). Se guardan todas, sin cerrarse la app.
3. Elige de la galería una foto vieja (de hace meses): debe quedar con la fecha en que se tomó, no la de hoy.
4. Android (Chrome): elige una foto HEIC (por ejemplo, una que te pasaron por Drive) junto con otras JPG. Las JPG se guardan y sale «…1 no se pudo abrir. Puede estar en un formato que este celular no abre (como HEIC)…».
5. Android: **Tomar foto** abre la cámara.

## Accesibilidad

### Al sol y con guantes

1. Con el brillo al máximo, al sol (o junto a una ventana): se leen las fechas grises, «Hoy» en naranja, el número de las insignias y el nombre sobre la portada, también con una foto clara.
2. En el formulario de animal y en las hojas se ve el borde de cada campo; las tarjetas se separan del fondo.
3. Modo oscuro: el número de las insignias (lista y pestaña Pendientes) y «Vendido» se leen en texto oscuro.
4. Con un guante o el dedo gordo: marca un recordatorio con el círculo, toca «1 semana» y los filtros de la lista sin fallar.
5. Al editar un registro o un recordatorio, «Borrar este registro» está abajo, aparte de Guardar.
6. En el visor, Borrar está arriba a la derecha; abajo solo ‹ Portada Editar ›.
7. Restaurar: «Reemplazar todo lo que hay ahora» se ve en rojo.
