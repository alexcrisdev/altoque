# US-167: Cuadre de caja con IA: validación

Rama `dev/veronica`. La IA siempre en modo simulado en pruebas (`IA_SIMULADA=1`): el CI nunca
llama a Claude. **Sin migración**: todo sale de consultas fijas de solo lectura.

## Qué hace (texto de Jira)

- En `/caja`, «Cuadre del día» debajo de «Cuentas por cobrar o cerrar»: efectivo esperado vs
  contado, Yape y tarjeta del día. Lo calcula la base (solo pagos confirmados, hora de Lima).
- **Esperado en el cajón** = **fondo inicial** (opcional, vacío = 0) + pagos en efectivo confirmados
  hoy. **Registrado** = efectivo que la caja cuenta y escribe. Ninguno se guarda; los dos se validan en
  el servidor. Diferencia = contado − (fondo + efectivo del día), en color: cuadra (verde), falta
  (rojo), sobra (naranja). Sin efectivo contado se ven los totales y qué revisar, sin diferencia.
- «Explicar con Toqui»: Claude explica los números y sugiere qué revisar; **no inventa cifras**
  (cada número de la respuesta debe estar en los datos enviados; si no, mensaje genérico).
- Solo CASHIER, ADMIN y OWNER (servidor). Sin datos personales de clientes.

> ADMIN y OWNER **no entran a `/caja`** (US-106: el panel de caja es solo para CASHIER). Ven el mismo
> «Cuadre del día» en **Cuentas y pagos** (`/admin/cuentas`), debajo de la lista de cuentas (aprobado
> por Alexander). E2E: `US-167: el admin ve el mismo cuadre en Cuentas y pagos`.

## Pruebas automáticas

| Qué | Archivo | Casos |
|---|---|---|
| Cálculo | `tests/unit/cuadre-caja-logica.test.ts` | día de Lima (también de noche y a medianoche), solo pagos confirmados del día, confirmado hoy aunque creado ayer, día sin pagos, qué revisar sin nombres, efectivo contado válido e inválido, cuadra / falta / sobra |
| Roles y validación | `tests/unit/cuadre-caja-actions.test.ts` | CASHIER, ADMIN y OWNER sí (restaurante de la sesión); WAITER, KITCHEN y sin sesión no; efectivo inválido rechazado sin consultar la base; error de base con mensaje claro |
| Toqui y cifras | `tests/unit/cuadre-caja-toqui.test.ts` | números aceptados en cualquier formato, cifras inventadas (sumas de la IA, mesas o conteos que no estaban), datos sin correos ni teléfonos, esfuerzo low + 400 tokens, IA caída, modo simulado |
| E2E (Supabase local, IA simulada) | `tests/e2e/cuadre-caja.spec.ts` | a 360 px: sección visible, Toqui sin efectivo contado, cuadra / sobra / falta con color y monto, monto inválido rechazado por el servidor |

> **El E2E se valida en el CI del PR** (`.github/workflows/e2e.yml`, Supabase local desechable).
> No se corrió en la máquina de Verónica (no hay Docker) y nunca contra la base compartida.

## Prueba real con Claude (29/11/2026)

Entorno: `npm run dev` local con la clave de Verónica (Claude Haiku 5.5), base compartida,
restaurante demo, sesión de **caja demo**. **Solo lectura**: no se creó ni se cambió nada en la base
(la única escritura es la consulta anotada en `ai_usage`). El efectivo contado (S/ 7.00) se escribió
en la pantalla para tener una diferencia que explicar; no se guarda en ningún lado.

| Dato (calculado por la base) | Valor |
|---|---|
| Efectivo esperado | S/ 12.00 |
| Yape confirmado hoy | S/ 71.00 |
| Tarjeta confirmada hoy | S/ 60.00 |
| Qué revisar | nada pendiente |
| Efectivo contado (escrito) | S/ 7.00 → ✕ **Falta dinero: S/ 5.00** (rojo) |

Respuesta de Toqui (**1 sola llamada**, **528 tokens de entrada y 172 de salida**, 2.9 s,
**pasó el chequeo de cifras**):

> Para el cuadre del 29/11/2026 falta dinero en efectivo: se esperaban S/ 12.00 y se contaron
> S/ 7.00, así que faltan S/ 5.00. Revisa primero el conteo del efectivo y los cobros en efectivo del
> día, por si hubo un error de cambio o un pago sin registrar. Los pagos por Yape (S/ 71.00) y
> tarjeta (S/ 60.00) están confirmados. No hay cuentas pendientes por revisar.

¿Tiene sentido? Sí. Usó solo cifras de los datos (12.00, 7.00, 5.00, 71.00, 60.00 y la fecha), no
calculó cifras nuevas y sugirió qué revisar. No había cuentas por revisar, así que no nombró ninguna;
ese caso («Revisa la cuenta de la Mesa 3») está cubierto en las pruebas unitarias y el E2E.

Capturas: `us167-real-360.png` y `us167-real-escritorio.png` (la misma pantalla, sin otra llamada a
Claude). En la de 360 px se ven dos superposiciones del modo desarrollo («Saltar al contenido» y el
botón «N» de Next), que no aparecen en producción.

## Prueba real con fondo inicial y `pensar: false` (29/11/2026)

Mismo entorno, **solo lectura** (solo `ai_usage`). Fondo inicial S/ 100.00 y efectivo contado S/ 107.00,
escritos en la pantalla (no se guardan).

| Dato | Valor |
|---|---|
| Efectivo del día (base) | S/ 12.00 |
| Fondo inicial (escrito) | S/ 100.00 |
| Esperado en el cajón | S/ 112.00 (fondo + efectivo del día) |
| Efectivo contado (escrito) | S/ 107.00 → ✕ **Falta dinero: S/ 5.00** |

Toqui, **sin razonamiento interno** (`pensar: false`): **1 llamada, 618 tokens de entrada y 209 de
salida**, 3.9 s, **pasó el chequeo de cifras**:

> El cuadre del 29/11/2026 muestra que el efectivo esperado en el cajón es S/ 112.00 (fondo inicial
> S/ 100.00 más S/ 12.00 del día), pero se contaron S/ 107.00. Falta dinero: la diferencia es de
> S/ 5.00. Yape confirmado fue S/ 71.00 y tarjeta confirmada S/ 60.00. No hay cuentas pendientes por
> revisar, así que lo primero es volver a contar el efectivo del cajón y revisar si hubo algún vuelto
> mal dado o un pago en efectivo no registrado.

Usó el fondo correctamente y no inventó cifras. Capturas: `us167-real-fondo-360.png` y
`us167-real-fondo-escritorio.png`.
