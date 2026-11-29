# US-166: Verificador de captura de Yape (rol CAJA): validación

Rama `dev/veronica`. La IA siempre en modo simulado en pruebas (`IA_SIMULADA=1`): el CI nunca
llama a Claude. Sin migraciones (el n.º de operación repetido usa `payments.reference`).

## Pruebas automáticas

| Qué | Archivo | Casos |
|---|---|---|
| Imagen opcional en `preguntarAClaude` | `tests/unit/ia-base.test.ts` | imagen antes del texto y fuera del límite de caracteres, datos personales en el texto, gif / tipo falso / base64 inválido / vacía / más de 2 MB rechazados sin llamar a Claude ni a la base, png-jpg-webp hasta 2 MB exactos, modo simulado con imagen, sin imagen igual que antes |
| Comparación sin IA | `tests/unit/verificar-yape-reglas.test.ts` | monto exacto, monto distinto (con los dos montos), fecha vieja / de otro día / futura, operación repetida, varios motivos, datos null, no legible, JSON roto, valores raros, celular o correo en el n.º |
| Acción de servidor | `tests/unit/verificar-yape-actions.test.ts` | OWNER/ADMIN/WAITER/KITCHEN y sin sesión rechazados, restaurante de la sesión, cuenta de otro restaurante o cerrada, datos de cuenta inválidos, imagen inválida, salida estructurada + low + 300 tokens, Coincide / Revisar / No se pudo leer, modo simulado, IA caída / límite / base del límite caída → campos vacíos sin romper |
| Recorte | `tests/unit/verificar-yape-recorte.test.ts` | tipos y tamaño, dedo → fracciones, arrastre en cualquier dirección, toque sin arrastre no vale, teclado, tamaño de salida |
| E2E (Supabase local, IA simulada) | `tests/e2e/verificar-yape.spec.ts` | a 360 px y con el **dedo** (pointer events `touch`): «Verificar captura» desactivado hasta recortar, «Coincide» rellena monto y n.º sin registrar nada, la caja registra, la misma captura otra vez → «Revisar: n.º de operación ya usado» |

Resultados locales: `npm test` 2054/2054, `npm run typecheck` y `npm run build` sin errores,
`npx eslint` sin avisos en los archivos tocados. El E2E necesita Supabase local (Docker): corre
en el CI del PR (`e2e.yml`), nunca contra la base compartida.

## Prueba real con Claude

Pendiente: se hace una sola vez al final con la clave local de Verónica, con capturas a 360 px y
en escritorio y los tokens de cada consulta.
