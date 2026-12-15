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

- [ ] Instalar (Agregar a pantalla de inicio) y abrir desde el ícono.
- [ ] Modo avión: la app abre y funciona.
- [ ] Modo oscuro.
