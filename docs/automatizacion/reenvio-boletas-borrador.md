# US-169 · Reenvío de boletas DEMO desde Gmail

Los dos borradores usan el mismo proyecto de n8n y la tabla interna `altoque_boletas_reenvio_demo`. El primero manda los enlaces PDF/XML al Gmail intermediario. El segundo consulta únicamente los IDs de mensaje que generó el primero y envía los enlaces al destinatario guardado cuando el mensaje tiene la etiqueta `INBOX`. No depende del texto del correo entrante para elegir destinatarios.

## Integración en US-088

`scripts/integrar-reenvio-boletas.mjs` combina las dos ramas con el flujo existente. La primera toma el comprobante emitido y el correo del aviso firmado después de «Guardar en AlToque». La segunda revisa los mensajes pendientes cada minuto. Las dos ramas quedan en el mismo flujo, con la credencial Gmail de US-088 y el mismo webhook `altoque-pago-confirmado`. La tabla local de control se comparte entre ellas.

Para revisar el diagrama integrado como una copia desactivada, generar e importar la plantilla sin credenciales con `node scripts/generar-reenvio-boletas-borrador.mjs --integrado ruta-de-salida.json`. Importarlo mediante `n8n import:workflow --input=<ruta del JSON en el servidor>`, que crea la copia desactivada. La plantilla conserva la ruta del webhook para mostrar la integración, por lo que debe permanecer desactivada en una instancia que ya tenga US-088 publicado. Las credenciales y los valores privados se configuran dentro de n8n.

## Preparar los borradores en n8n

1. Para exportarlos sin credenciales, ejecutar `node scripts/generar-reenvio-boletas-borrador.mjs ruta-de-salida.json` e importar el archivo con `n8n import:workflow --input=<ruta del JSON en el servidor>`. Si ya aparecen los borradores, continuar con los existentes.
2. En el borrador de reenvío, ejecutar el disparador «Inicializar solo la tabla» junto con «Crear tabla de control» si la tabla todavía no existe. Con la variante importada sin cuenta configurada, cambiar `CONFIGURAR_GMAIL` en el nodo «Enviar al Gmail de Erick».
3. Usar la misma credencial Gmail OAuth en los tres nodos de Gmail. Comprobar que pueda enviar y consultar mensajes de esa cuenta.
4. En una copia desactivada de la emisión US-088, reemplazar el nodo final «Enviar boleta de prueba» por «Execute Sub-workflow», apuntando a «BORRADOR US-088 - Recibir la boleta en el Gmail de Erick». Mantenerlo después de «Guardar en AlToque» y de la comprobación «Tiene correo y boleta». Para probar la copia, elegir un webhook distinto al publicado.

Pasar al subflujo estos datos del pago firmado y del resultado guardado.

| Entrada | Origen |
| --- | --- |
| `comprobante_id` | `$("Preparar boleta").first().json.aviso.comprobante.id` |
| `is_test` | `$("Preparar boleta").first().json.aviso.comprobante.is_test` |
| `destinatario` | `$("Preparar boleta").first().json.aviso.cliente.correo` |
| `estado`, `serie`, `numero` | Campos del mismo nombre en `$("Resultado de emisión").first().json` |
| `pdf` y `xml` | `enlace_pdf` y `enlace_xml` de `$("Resultado de emisión").first().json` |

## Prueba de entrega

Usar un correo de cliente de prueba controlado y distinto de la bandeja intermediaria. Confirmar que la primera boleta aparece en Recibidos, que el siguiente ciclo de n8n manda los enlaces al cliente y que el registro queda `ENVIADO`. Repetir con el mismo ID de comprobante para comprobar que no se vuelve a mandar. Al terminar, la tabla conserva los IDs y el estado, y limpia el destinatario y los enlaces.

Si Gmail marca el mensaje como Enviados pero no como Recibidos, queda `ESPERANDO_BUZON`. Comprobar cómo Gmail clasifica el mensaje enviado a la propia cuenta durante la prueba DEMO. Un registro `PREPARANDO` o `ENVIANDO` requiere revisar primero la bandeja y Enviados antes de decidir si se reintenta. Así se evita reenviar automáticamente cuando Gmail pudo haber aceptado el correo antes de un fallo.
