# US-088 · Reenvío de boleta DEMO desde Preview

El 30/11/2026 se creó en la Preview del PR #154 el pedido para llevar N.º 1,
marcado «Prueba US-088 cba875f1». Caja registró S/ 25.00 en efectivo de
prueba y Nubefact emitió la boleta DEMO BBB1-39.

1. Caja mostró BBB1-39 con saldo cero y enlace al PDF. [Captura de caja](us088-reenvio-preview-caja.png)
2. El flujo publicado localizó en Recibidos el mensaje del Gmail
   intermediario. Gmail aceptó el reenvío al buzón secundario autorizado.
   La tabla de n8n conservó una sola fila `ENVIADO`, sin destinatario
   ni enlaces. [Vista de verificación de la tabla](us088-reenvio-preview-cola.png)
3. Se envió otra vez el aviso firmado del mismo pago y la misma reserva.
   Después del siguiente ciclo de la cola, la fila seguía en `ENVIADO` con
   ambos identificadores de Gmail iguales y los datos de entrega vacíos.
4. Se canceló el pedido desde Admin y se conservó el registro. AlToque
   registró la devolución pendiente del pago de prueba. [Captura del pedido cancelado](us088-reenvio-preview-cancelado.png)

La vista de verificación resume una consulta de solo lectura a la tabla local.
Las capturas y el documento omiten las direcciones y los identificadores de
los mensajes de Gmail.
