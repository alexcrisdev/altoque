# US-167: Cuadre de caja con IA: validación

Rama `dev/veronica`. La IA siempre en modo simulado en pruebas (`IA_SIMULADA=1`): el CI nunca
llama a Claude. **Sin migración**: todo sale de consultas fijas de solo lectura.

## Qué hace (texto de Jira)

- En `/caja`, «Cuadre del día» debajo de «Cuentas por cobrar o cerrar»: efectivo esperado vs
  contado, Yape y tarjeta del día. Lo calcula la base (solo pagos confirmados, hora de Lima).
- **Efectivo esperado** = pagos en efectivo confirmados hoy. **Registrado** = efectivo que la caja
  cuenta y escribe (no se guarda; se valida en el servidor). Diferencia en color: cuadra (verde),
  falta (rojo), sobra (naranja). Sin efectivo contado se ven los totales y qué revisar, sin diferencia.
- «Explicar con Toqui»: Claude explica los números y sugiere qué revisar; **no inventa cifras**
  (cada número de la respuesta debe estar en los datos enviados; si no, mensaje genérico).
- Solo CASHIER, ADMIN y OWNER (servidor). Sin datos personales de clientes.

> ADMIN y OWNER **no entran a `/caja`** (US-106: el panel de caja es solo para CASHIER). La acción
> ya los acepta y el componente es reutilizable; falta decidir en qué pantalla del admin lo ven.

## Pruebas automáticas

| Qué | Archivo | Casos |
|---|---|---|
| Cálculo | `tests/unit/cuadre-caja-logica.test.ts` | día de Lima (también de noche y a medianoche), solo pagos confirmados del día, confirmado hoy aunque creado ayer, día sin pagos, qué revisar sin nombres, efectivo contado válido e inválido, cuadra / falta / sobra |
| Roles y validación | `tests/unit/cuadre-caja-actions.test.ts` | CASHIER, ADMIN y OWNER sí (restaurante de la sesión); WAITER, KITCHEN y sin sesión no; efectivo inválido rechazado sin consultar la base; error de base con mensaje claro |
| Toqui y cifras | `tests/unit/cuadre-caja-toqui.test.ts` | números aceptados en cualquier formato, cifras inventadas (sumas de la IA, mesas o conteos que no estaban), datos sin correos ni teléfonos, esfuerzo low + 400 tokens, IA caída, modo simulado |
| E2E (Supabase local, IA simulada) | `tests/e2e/cuadre-caja.spec.ts` | a 360 px: sección visible, Toqui sin efectivo contado, cuadra / sobra / falta con color y monto, monto inválido rechazado por el servidor |

> **El E2E se valida en el CI del PR** (`.github/workflows/e2e.yml`, Supabase local desechable).
> No se corrió en la máquina de Verónica (no hay Docker) y nunca contra la base compartida.

## Prueba real con Claude

Pendiente: una sola vez al final con la clave local de Verónica, solo lectura (más `ai_usage`).
