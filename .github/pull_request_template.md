## Qué cambia

<!-- Qué ve el ganadero y por qué. Una o dos frases. -->

## Datos

- [ ] No cambia la base ni el respaldo.
- [ ] Cambia la base: `DB_VERSION` sube, migración nueva **al final** de `MIGRACIONES` (ninguna publicada se toca), con su `tests/migracion-vN.test.ts` (esquema anterior congelado, nada se pierde, un fallo a mitad deja la base como estaba).
- [ ] Cambia el respaldo: versión del archivo nueva, `validar.ts` la revisa, los respaldos de antes se siguen restaurando, fixture nuevo en `tests/fixtures/` y `backup.test.ts` comparado byte a byte.

## Revisado

- [ ] `npm run check`, `npm run lint`, `npm run format:check`, `npm test`, `npm run test:coverage`, `npm run build` y `npm run test:e2e`.
- [ ] Todo texto del usuario que entra en HTML pasa por `esc()`; sin `style=` en línea (CSP); nada de otros dominios.
- [ ] Textos en español de Costa Rica (tuteo), sin jerga técnica.
- [ ] Funciona sin internet. Botones de 44 px, campos de 16 px, letra al máximo sin cortes, VoiceOver.
- [ ] Sin dependencias nuevas (o aprobadas antes, con su motivo en CLAUDE.md).
- [ ] CLAUDE.md, README.md y `tests/checklist-manual.md` al día.

## Pruebas a mano en el iPhone

<!-- Pasos y cifras que se puedan revisar con calculadora, en la vista previa de Netlify. -->
