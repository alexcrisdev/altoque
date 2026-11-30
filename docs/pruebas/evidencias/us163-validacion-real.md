# US-163: validación real de Toqui del mesero

- **Fecha:** 30 de noviembre de 2026 (hora de Lima).
- **Entorno:** aplicación local compilada, Supabase local y usuario demo con rol de mesero. `IA_SIMULADA=0`; se utilizó la clave de Claude configurada localmente, sin registrarla ni compartirla.
- **Modelo:** Claude Haiku 5.5, según el registro técnico de la aplicación.
- **Consultas reales:** una. Las capturas de 360 px y escritorio muestran la misma respuesta; se cambió el tamaño de la ventana sin repetir la consulta.
- **Resultado registrado:** `ok`; **156 tokens de entrada y 59 de salida** (el valor de entrada incluye los tokens de caché informados por el proveedor).

## Escenario y resultado

Se habilitó la mesa demo 3 mediante el flujo habitual del mesero y se preguntó «¿Qué mesas me esperan?». Toqui mostró la mesa 3 como habilitada en los últimos 15 minutos, sin solicitudes de pago en caja ni pedidos listos. La introducción de Claude fue coherente con esos datos y el resumen mostró las tres categorías.

- [Captura a 360 px](us163-real-360.png).
- [Captura de escritorio, 1366 × 768 px](us163-real-escritorio.png).

La prueba abrió y cerró su propia sesión de mesa en la base local; no se registraron pedidos ni pagos. La consulta de IA se anotó en el registro local de uso. Esta ejecución **no valida con Claude real casos que tengan solicitudes de pago o pedidos listos**; esos escenarios se cubren por las pruebas automatizadas de datos y por la integración local con caja.
