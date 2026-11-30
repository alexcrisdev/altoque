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
- Componente reutilizable `VerificadorYape`: caja (cobro), Cuentas del admin (Yape por verificar) y
  **capturas que sube el cliente** (modo CAPTURA, «🔍 Verificar con IA» en caja y en Cuentas del admin).
  La captura del cliente se abre en el recortador desde el servidor (base64, sin URL); solo el recorte
  va a Claude. El monto esperado sale de la base (`expected_amount`). Se confirma con «Llegó completo».
- `pensar: false` en la llamada a Claude (sin razonamiento interno).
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
| Acción de servidor | `tests/unit/verificar-yape-actions.test.ts` | roles (CAJA en cobro; OWNER/ADMIN en pago), restaurante de la sesión, cuenta o pago de otro restaurante, datos e imagen inválidos, salida estructurada + low + 400 tokens, los tres estados, modo simulado, IA caída → campos vacíos sin romper, **la imagen y su base64 no llegan a `console` ni a `ai_usage`** |
| Componente y recorte | `tests/unit/verificar-yape-objetivo.test.ts`, `tests/unit/verificar-yape-recorte.test.ts` | datos que manda cada modo (solo ids y la captura), tipos y tamaño, dedo → fracciones, teclado, tamaño de salida |
| Captura del cliente | `tests/unit/verificar-yape-captura-cliente.test.ts` | otro restaurante → prohibido; ya verificada, rechazada, eliminada o de 24 h o más → no disponible; base64 sin URL; monto de la base (`expected_amount`); imagen repetida u operación usada → posible duplicado; roles; sin imagen en los registros |
| E2E captura del cliente | `tests/e2e/verificar-yape-captura-cliente.spec.ts` | el cliente sube su captura, caja toca «🔍 Verificar con IA», recorta con el dedo a 360 px, ve «Coincide» y confirma «Llegó completo» |
| E2E (Supabase local, IA simulada) | `tests/e2e/verificar-yape.spec.ts` | a 360 px y con el **dedo** (pointer events `touch`): «Verificar captura» desactivado hasta recortar, «Coincide» rellena monto y n.º sin registrar nada, la caja registra, la misma captura otra vez → «Posible duplicado» |

Resultados locales: `npm test`, `npm run typecheck`, `npm run build` y `npx eslint` en los archivos
tocados, sin errores.

> **El E2E se valida en el CI del PR** (`.github/workflows/e2e.yml`), que levanta su propia
> Supabase local con migraciones y seed. No se corrió en la máquina de Verónica (no hay Docker) y
> nunca se corre contra la base compartida.

## Prueba real con Claude (29/11/2026)

Entorno: `npm run dev` local con la clave de Verónica (Claude Haiku 5.5), base compartida,
restaurante demo, sesión de **caja demo**. Autorizado por Alexander.

- **Pedido de prueba:** «para llevar» creado desde la app (pedido asistido del mesero): **N.º 7,
  1 × Chicha morada, S/ 12.00**. Se **canceló** desde la app (admin) al terminar, con el motivo
  «PRUEBA US-166…». Un primer intento (pedido N.º 6, igual) se canceló sin llamar a Claude: el
  script de prueba arrastraba fuera de la imagen; se corrigió con eventos de dedo, como el E2E.
- **Solo hasta «Verificar captura». «Registrar Yape» no se pulsó nunca**: no se registró ningún pago.
- **Capturas:** 3 constancias «¡Yapeaste!» propias de Verónica (no de clientes), recortadas desde
  el monto hasta el n.º de operación. Se borraron de la computadora al terminar y nunca estuvieron
  dentro del proyecto.

| # | Pantalla | Captura (lo que dice) | Lectura de Claude | Resultado | Entrada | Salida | Tiempo |
|---|---|---|---|---|---|---|---|
| 1 | 360 px | S/ 100 · 21/11/2026 · op. 02196377 | S/ 100.00 · 21/11/2026 · 02196377 · destinatario leído | 🔴 No coincide: monto (captura S/ 100.00, cuenta S/ 12.00); fecha no es de hoy; destinatario no coincide | 1 466 | 246 | 7.1 s |
| 2 | escritorio | S/ 250 · 08/11/2026 · op. 11886857 | S/ 250.00 · 08/11/2026 · 11886857 · destinatario leído | 🔴 No coincide: monto (captura S/ 250.00, cuenta S/ 12.00); fecha no es de hoy; destinatario no coincide | 1 466 | 291 | 6.7 s |
| 3 | 360 px | S/ 12 · 20/11/2026 · op. 17534456 | S/ 12.00 · 20/11/2026 · 17534456 · destinatario leído | 🔴 No coincide: fecha no es de hoy; destinatario no coincide (**el monto sí coincide**) | 1 466 | 276 | 4.5 s |

Total: **4 398 tokens de entrada y 813 de salida** (≈ US$ 0.0008). Los registros del servidor solo
tienen función, modelo, resultado y tokens (sin imagen ni texto).

¿Tiene sentido? Sí. Claude leyó bien los 3 montos, las 3 fechas y los 3 n.º de operación, y no
devolvió el celular (los campos propuestos fueron solo monto y n.º). El destinatario «no coincide»
porque los pagos eran a otras personas, no al Yape del restaurante demo: es lo esperado.

Casos que **no** se pudieron ver en la prueba real (sí están en las pruebas automáticas y el E2E):

- **Coincide:** las 3 capturas son de días anteriores y el verificador exige que la fecha sea de hoy.
- **Posible duplicado:** aparece cuando el n.º ya está en otro pago registrado; como nunca se pulsó
  «Registrar Yape», no había con qué repetirse.

### Capturas de pantalla

En las 3, el recorte está **borroso** y lo leído entre «» se cambió por «[nombre oculto]» antes de
la captura, para no guardar nombres ni celulares de terceros. Ese reemplazo también tapó «Registrar
Yape» en la frase «Revisa los datos y pulsa «…» solo si todo está bien».

- `us166-real-1-360.png`: captura 1 a 360 px, con el resultado «No coincide» y los campos propuestos.
- `us166-real-2-escritorio.png`: captura 2 en escritorio, recorte y botón «Verificar captura» (el
  resultado quedó debajo del borde de la ventana; su texto está en la tabla).
- `us166-real-3-360.png`: captura 3 a 360 px: el monto S/ 12.00 coincide y solo fallan fecha y destinatario.

**Observación:** la salida usó entre 246 y 291 tokens de los 300 permitidos (`MAX_TOKENS`). Si una
respuesta llegaba a 300, el JSON quedaba cortado y salía «No se pudo leer». **Se subió a 400**
(commit «US-166: maxTokens 400 para no cortar la respuesta»).
