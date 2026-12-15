# Lista de revisión manual

Correr después de cualquier cambio que toque la interfaz, la base de datos o el service worker.
Primero en Chrome (modo dispositivo iPhone) y, antes de publicar, en un iPhone real desde el ícono de pantalla de inicio.

## Datos de prueba

- [ ] Respaldo → Restaurar → elegir `tests/fixtures/respaldo-v1.json` → «Reemplazar todo».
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

- [ ] Preparar respaldo → Guardar/compartir (iPhone: «Guardar en Archivos») y Descargar.
- [ ] Restaurar con «Reemplazar todo» y con «Combinar».
- [ ] Archivo que no es respaldo: mensaje «Ese archivo no es un respaldo de Mi Ganado».
- [ ] Borrar todos los datos pide doble confirmación.

## PWA

- [ ] Instalar (Agregar a pantalla de inicio) y abrir desde el ícono.
- [ ] Modo avión: la app abre y funciona.
- [ ] Modo oscuro.
