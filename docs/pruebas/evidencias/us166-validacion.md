# US-166: Verificador de captura de Yape: validación

Rama `dev/veronica`. La IA siempre en modo simulado en pruebas (`IA_SIMULADA=1`): el CI nunca
llama a Claude. Sin migraciones: el n.º de operación repetido usa `payments.reference` y el
destinatario se compara con `restaurants.wallet_holder_name` (de US-102).

## Qué hace (texto oficial de Jira)

- Captura JPG, PNG o WebP de hasta **4 MB**, validada en el servidor. Recorte obligatorio (canvas
  nativo, con el dedo a 360 px) que deja solo monto, destinatario, fecha y n.º de operación.
- Salida estructurada de Claude: `{ monto, numeroOperacion, destinatario, fecha, legible }`.
- Comparación sin IA. Tres estados: **Coincide** (verde), **No coincide** con motivo (rojo: monto
  distinto, fecha que no es de hoy, destinatario distinto) y **Posible duplicado** (naranja: n.º ya
  usado en otro pago del restaurante). **No se pudo leer** es un aviso aparte con los campos vacíos.
- La persona siempre confirma con su botón; la IA nunca registra ni confirma un pago.
- Componente reutilizable `VerificadorYape` (caja y, cuando Alexander lo apruebe, Cuentas del admin).
- La imagen no se guarda (base ni storage) y no aparece en logs (`console`, errores ni `ai_usage`).

## Documentación oficial revisada

Guía de visión de Claude (platform.claude.com, «Vision»): bloque `image` con
`source: { type: "base64", media_type, data }`, mejor antes del texto; formatos JPEG, PNG, GIF y
WebP; hasta 10 MB por imagen en base64 en la API y 8000×8000 px. `claude.ts` ya lo usaba así y no
cambió; 4 MB de imagen ≈ 5.3 MB en base64. Sin `imagen`, la llamada queda igual que antes.

## Pruebas automáticas

| Qué | Archivo | Casos |
|---|---|---|
| Imagen opcional en `preguntarAClaude` | `tests/unit/ia-base.test.ts` | imagen antes del texto y fuera del límite de caracteres, datos personales en el texto, gif / tipo falso / base64 inválido / vacía / más de 4 MB rechazados sin llamar a Claude ni a la base, png-jpg-webp hasta 4 MB exactos, modo simulado con imagen, sin imagen igual que antes |
| Comparación sin IA | `tests/unit/verificar-yape-reglas.test.ts` | Coincide, monto distinto, fecha que no es de hoy, destinatario distinto o sin titular, Posible duplicado (y con otros motivos), n.º distinto al registrado (admin), datos null, no legible, nombres cortados y siglas, valores raros, celular o correo descartados |
| Acción de servidor | `tests/unit/verificar-yape-actions.test.ts` | roles (CAJA en cobro; OWNER/ADMIN en pago), restaurante de la sesión, cuenta o pago de otro restaurante, datos e imagen inválidos, salida estructurada + low + 300 tokens, los tres estados, modo simulado, IA caída → campos vacíos sin romper, **la imagen y su base64 no llegan a `console` ni a `ai_usage`** |
| Componente y recorte | `tests/unit/verificar-yape-objetivo.test.ts`, `tests/unit/verificar-yape-recorte.test.ts` | datos que manda cada modo (solo ids y la captura), tipos y tamaño, dedo → fracciones, teclado, tamaño de salida |
| E2E (Supabase local, IA simulada) | `tests/e2e/verificar-yape.spec.ts` | a 360 px y con el **dedo** (pointer events `touch`): «Verificar captura» desactivado hasta recortar, «Coincide» rellena monto y n.º sin registrar nada, la caja registra, la misma captura otra vez → «Posible duplicado» |

Resultados locales: `npm test`, `npm run typecheck`, `npm run build` y `npx eslint` en los archivos
tocados, sin errores.

> **El E2E se valida en el CI del PR** (`.github/workflows/e2e.yml`), que levanta su propia
> Supabase local con migraciones y seed. No se corrió en la máquina de Verónica (no hay Docker) y
> nunca se corre contra la base compartida.

## Prueba real con Claude

Pendiente: una sola vez al final, con la clave local de Verónica y 2 o 3 capturas de prueba suyas
(no de clientes). Solo hasta «Verificar captura», nunca «Registrar Yape». Capturas a 360 px y en
escritorio, y los tokens de cada consulta.
