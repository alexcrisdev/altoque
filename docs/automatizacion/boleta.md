# US-088: boleta de prueba y correo

**Comprobante de prueba, sin valor tributario.** Esta integración se prepara
exclusivamente para una empresa Nubefact en modo DEMO. No activar producción.

## Qué hace

1. AlToque registra el pago con sus reglas habituales. Un pago parcial o un Yape
   pendiente no generan una boleta.
2. Cuando un pago confirmado deja el saldo en cero, un trigger reserva en
   `receipts` una fila `PENDIENTE` **solo si la cuenta tiene correo para la boleta**:
   al menos un pago `CONFIRMED` del mismo restaurante y de la misma sesión o
   pedido tiene `receipt_email` no vacío. Puede ser un pago parcial anterior.
   Sin correo, el cobro sigue normal y no se lee ni bloquea la serie, no se crea
   reserva y no cambia `next_number`. Con correo, se bloquea `receipt_series`
   para obtener e incrementar el número. Hay una única reserva por cuenta.
3. El aviso firmado v2 lleva esa reserva, el saldo y, únicamente si se escribió
   voluntariamente al pagar, `cliente.correo`. En Stripe se usa
   `metadata.receipt_email` de Checkout; no `customer_details.email` ni el correo
   que Stripe pudiera pedir. No se añade al PaymentIntent.
4. n8n consulta primero la misma serie y número en Nubefact. Solo emite si
   Nubefact devuelve código **24** (documento inexistente) con HTTP 400. Un error
   de autenticación, transporte o respuesta desconocida no autoriza emitir.
5. La solicitud usa tipo **2**, cliente `VARIOS` sin documento (`-`), un ítem por
   plato e importes menores de S/ 700. Los precios de AlToque incluyen IGV:
   se separan base e IGV al 18 % del ejemplo de integración y se conservan los
   importes brutos de cada línea. No se activa el envío automático a SUNAT ni
   el correo de Nubefact. No usar para casos tributarios reales.
   La fecha de emisión es la fecha actual de Lima, incluso al reintentar un
   aviso de un pago anterior; la serie y el número reservado se mantienen.
6. El resultado firmado vuelve a AlToque. La ruta actualiza exclusivamente la
   reserva existente a `EMITIDO` o `ERROR`. Repetirlo conserva su ID y número;
   un número distinto o cambiar enlaces ya emitidos se rechaza.
7. Si existe correo y se guardó un resultado emitido, n8n envía los enlaces
   PDF/XML al Gmail intermediario. La cola consulta ese mensaje por su ID.
   Cuando aparece en Recibidos, n8n envía los enlaces al correo que el cliente
   dejó al pagar. El contenido de otros mensajes del buzón no se usa.
8. Caja muestra «Boleta BBB1-N (prueba) · Ver PDF» y el aviso sin valor tributario.
   Una reserva pendiente o con error conserva el pago y explica su estado.

## Aplicación de la migración (Alexander)

Corrección del 16/11/2026:
`supabase/migrations/20261116220801_us088_boleta_solo_con_correo.sql`.
Reemplaza solo `private.reservar_boleta_prueba()`, conserva seguridad y permisos,
y añade la condición de correo confirmado antes de leer `receipt_series`.
No cambia el trigger, otras funciones, reservas anteriores ni correlativos.
Se valida únicamente en Supabase local. Alexander revisa y aplica la migración
en la base compartida; después configura la serie con `next_number=33` según
su revisión del correlativo. No se ejecuta esa configuración desde esta guía.

La condición es de **cuenta**, no únicamente del pago final. Este cambio no
modifica el aviso n8n: actualmente `cliente.correo` procede del pago que dispara
el aviso. Si el correo estuvo solo en un pago parcial y el último no lo tiene,
la reserva sí se crea, pero el aviso final no recupera el correo anterior.
La prueba compartida acordada debe introducir el correo en el pago final.

Migración base ya integrada:
Archivo nuevo: `supabase/migrations/20261115221935_us088_boletas_prueba.sql`.
Se probó primero en Supabase local. No ejecutar `supabase db push` desde esta guía.
Alexander revisa y aplica la migración en la base compartida antes de publicar
la app modificada.

La migración agrega el correo opcional y sustituye las firmas antiguas de
`registrar_pago` y `registrar_pago_stripe` por las nuevas con el último parámetro
`p_receipt_email text default null`; conserva las reglas anteriores y vuelve a
declarar permisos. Las llamadas que omiten el correo siguen funcionando.

La revisión del 15/11/2026 parte del `registrar_pago_stripe` de
`20261115190000_us097_stripe_checkout_snapshot_refunds.sql`: conserva validación
OPEN, vencimiento, monto, snapshot, CHECKOUT_STALE, bloqueos e idempotencia.
Solo añade firma y guardado del correo. No redefine `iniciar_checkout_stripe`
de `20261115210000` ni los triggers de preparación de US-094/US-097.
El archivo anterior `20261114223625_us088_boletas_prueba.sql`, que no se aplicó
a la base compartida, se retiró para que no haya dos definiciones incompatibles.

Alexander carga **una configuración por restaurante** en `receipt_series`:
`restaurant_id`, `series`, `next_number`, `is_test=true`. Debe comprobar el próximo
número libre en Nubefact para la serie **BBB1**. No asumir que es 1 por no haber
emitido desde AlToque, ni copiar el correlativo de las pruebas locales.
Configurar la serie antes del primer pago que vaya a emitir boleta.

### Compartir BBB1 entre restaurantes DEMO

Si los restaurantes emiten desde la misma cuenta DEMO de Nubefact y solo tienen
habilitada BBB1, aplicar `20261201190000_us088_correlativo_compartido.sql`. La
migración agrega la opción de compartir el contador. La activación se hace
aparte en el Supabase que usa el desplegado.

1. Coordinar una pausa en la emisión de esa serie. Confirmar el próximo número
   libre en Nubefact y verificar que quede por encima de los números ya
   reservados en AlToque para esa cuenta y serie, incluso los pendientes.
2. En una sola transacción, crear en `receipt_shared_counters` una fila con
   `account_key = 'nubefact-demo'` (una etiqueta, no un secreto), `series = 'BBB1'`
   y el `next_number` verificado. Vincular en `receipt_series` los IDs de los dos
   restaurantes a esa etiqueta mediante `shared_account_key`. La fila nueva del
   segundo restaurante debe tener `series = 'BBB1'`, `is_test = true` y un
   `next_number` válido. Con el vínculo activo, solo se usa el contador
   de `receipt_shared_counters`. El próximo número se consulta en esa tabla.
3. Reanudar la emisión y comprobar que ambos restaurantes usan esa misma fila.
   Para pagos confirmados sin reserva, recuperarla sobre el pago existente con
   el contador compartido y reenviar el aviso firmado. Activar la serie no
   reprocesa los pagos anteriores.

No se reservan boletas sin correo confirmado de la cuenta, sin configuración,
con serie agotada, con importe cero o desde S/ 700.
El cobro sigue funcionando. No se incluye emisión con DNI/RUC, factura,
percepciones, retenciones ni comprobantes reales en esta historia.

`receipts` solo permite lectura a CASHIER/OWNER/ADMIN del restaurante.
El visitante, cocina, mesero y miembros de otro restaurante no pueden leerla.
El navegador no puede escribir resultados ni modificar correlativos.

## Docker y credenciales

1. Confirmar en el panel de Nubefact **DEMO**, rotar cualquier token expuesto y
   guardar el nuevo únicamente en una credencial **Header Auth** de n8n:
   nombre `Authorization`, valor según la autenticación del manual de Nubefact.
   No escribir el token en archivos, chats, capturas ni exportaciones.
2. En `infra/n8n/.env` privado configurar `NUBEFACT_EMPRESA_ID`: únicamente el
   UUID final de la ruta API de esa empresa DEMO. La URL privada completa no va
   en el JSON. El proxy interno, acordado para esta instalación, construye la
   ruta usando esa variable y fija el destino `api.nubefact.com` con TLS verificado.
3. Desde `infra/n8n`, iniciar `docker compose --profile tunel --profile boletas up -d`.
   `nubefact-demo` no publica puertos ni se añade al túnel. El editor permanece
   en `http://localhost:5678`. No se habilita el acceso de Code a las variables
   del servidor; solo está permitido el módulo `crypto`.
4. En la credencial Header Auth permitir el destino interno `nubefact-demo`
   si se restringen dominios. Seleccionarla en **Consultar boleta** y
   **Emitir boleta DEMO**. El proxy reenvía Authorization al destino fijo;
   no guarda el token y no registra el cuerpo ni la cabecera.
5. Seleccionar la credencial Gmail OAuth ya usada en US-071 en
   **Enviar boleta de prueba**. No se crea otra cuenta ni otro envío de prueba.

La variable privada cambia únicamente la ruta de la empresa; no detecta su modo
DEMO. Esa comprobación humana es obligatoria antes de habilitar el flujo.

## Importar y conectar

- Importar `infra/n8n/flujos/boleta-nubefact.json` como flujo desactivado.
  Sustituye al flujo publicado de US-086: ambos usan el mismo path, por lo que
  no deben publicarse simultáneamente. El punto para US-089 se conserva.
- En **Secreto compartido**, configurar un secreto nuevo de 32+ caracteres,
  igual a `N8N_WEBHOOK_SECRET` del servidor AlToque. La plantilla está vacía.
  Cambiar `demo_confirmado` a `true` solo después de verificar el modo DEMO y
  la configuración de serie/correlativo. Su valor inicial es `false`.
- En **Enviar al Gmail intermediario**, sustituir `CONFIGURAR_GMAIL` por el
  buzón DEMO y asignar su credencial OAuth. Usar la misma credencial en
  **Consultar el mensaje en Gmail**, **Enviar boleta al cliente** y
  **Enviar boleta de prueba**. Si Google mantiene la app en Testing, volver a
  autorizar la credencial tras vencer el acceso de siete días. [Google OAuth](https://support.google.com/cloud/answer/15549945?hl=en)
- Ejecutar manualmente **Inicializar solo la tabla** para crear
  `altoque_boletas_reenvio_demo` en el mismo proyecto de n8n. Si ya existe,
  conservar sus filas para que los comprobantes procesados no se reenvíen.
- Mantener `modo_entrega` en `reenvio` en **Secreto compartido** para usar el
  Gmail intermediario. Verificar que los nodos de tabla reconocen el nombre
  `altoque_boletas_reenvio_demo` en ese mismo proyecto.
- En **Guardar en AlToque**, el destino local es
  `http://host.docker.internal:3000/api/n8n/comprobantes`. Para un servidor
  desplegado usar su URL HTTPS. No utilizar una dirección enviada en el evento.
- En AlToque, `N8N_WEBHOOK_URL` es la ruta completa
  `https://<tunel-vigente>/webhook/altoque-pago-confirmado`.
  El túnel cambia al recrearse; actualizar la variable y reiniciar/republicar
  AlToque cuando cambie. El callback apunta a AlToque, no al túnel de n8n.
- Guardar y publicar solo tras configurar las credenciales. Se desactiva el
  guardado de ejecuciones en la plantilla porque contienen el correo opcional.
  No exportar una instancia configurada sin retirar secretos y credenciales.

El archivo que se importa y revisa es `infra/n8n/flujos/boleta-nubefact.json`.
Para regenerarlo después de un cambio en la plantilla, ejecutar `node scripts/generar-boleta.mjs`.
La lógica de importes vive en `infra/n8n/flujos/boleta-logica.mjs` y está cubierta
por Vitest; no hay que instalar librerías adicionales.

## Contrato del resultado

`POST /api/n8n/comprobantes`, JSON con `pago_id`, `serie`, `numero`,
`estado` (`EMITIDO` o `ERROR`), `enlace_pdf` y `enlace_xml` (HTTPS para emitidos;
`null` en error). Cabeceras `X-AlToque-Timestamp` y `X-AlToque-Firma`:
`sha256=` + HMAC-SHA256 del texto exacto `<timestamp>.<cuerpo>`.

Ventana de cinco minutos, comparación constante y límite de 16 KiB. La firma
se comprueba antes de interpretar el JSON y acceder a Supabase. Respuestas:
200 guardado/repetido, 400 formato, 401 firma, 409 reserva incompatible o
inexistente, 413 tamaño, 503 fallo temporal. No devuelve correos ni errores internos.

## Cómo probar

1. Ejecutar `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
2. En Supabase **local**, ejecutar el SQL de
   `supabase/tests/us088_boletas.sql` con `psql -v ON_ERROR_STOP=1`. Todo ocurre
   en una transacción que termina con rollback; no conectarlo a la base compartida.
3. La E2E `tests/e2e/boleta.spec.ts` solo se habilita con Supabase local, usuarios
   demo locales, serie configurada y secreto HMAC efímero. Comprueba el correo,
   pago, reserva, rechazo sin firma, callback repetido y caja a 390 px usando
   enlaces simulados. No llama a Nubefact ni envía correo.
4. Desde una Preview conectada al webhook DEMO, crear un pedido menor de S/ 700
   marcado «Prueba US-088». Pagar con un buzón de prueba distinto del Gmail
   intermediario. Verificar primero la entrega al intermediario y después la del
   cliente de prueba. La fila termina `ENVIADO` y deja vacíos el correo y los enlaces.
5. En caja verificar serie, número, «Ver PDF» y el aviso sin valor tributario.
   Repetir el mismo aviso firmado con fecha nueva. Debe mantenerse una única
   boleta y un solo correo para el cliente. Guardar evidencias con ambas
   direcciones ocultas y cancelar el pedido de prueba conservando el registro.
6. Repetir sin correo para verificar que el cobro funciona y no se reserva una
   boleta. Simular fallos del proveedor o callback únicamente en local.

La entrega del aviso sigue siendo el mecanismo de US-086: no hay cola ni reintento
automático. Si falla, revisar la reserva y reenviar el aviso desde el servidor
con HMAC y fecha nuevos, conservando pago/serie/número. Nunca incrementar el
número manualmente para reintentar. La fila de n8n registra el ID del comprobante
para omitir reenvíos de reservas ya procesadas.

## Revisar un envío trabado

| Estado | Qué significa |
| --- | --- |
| `PREPARANDO` | La fila se reservó y sigue pendiente la confirmación de Gmail del envío al intermediario. |
| `ESPERANDO_BUZON` | Gmail confirmó el envío al intermediario. La cola espera ver ese ID en Recibidos. |
| `ENVIANDO` | La cola tomó la fila para enviarla al cliente. Si Gmail devuelve un error o se interrumpe la ejecución, revisar Enviados antes de intentar otro correo. |
| `ENVIADO` | Gmail confirmó el envío al cliente. El correo y los enlaces se vacían. |
| `REVISAR` | La fila quedó pendiente durante más de 24 h desde su creación. n8n borra el correo y los enlaces. El estado y el ID sirven para revisar la boleta sin reenviarla automáticamente. |

Las reejecuciones deben comenzar en el webhook con la misma reserva. Evitar
reejecutar manualmente un nodo Gmail que pudo haber enviado el mensaje.

## Volver al envío directo en la demo

1. Despublicar el flujo y esperar a que terminen sus ejecuciones en curso.
2. En **Secreto compartido**, poner `modo_entrega` en `directo`. Desconectar
   únicamente la salida de **Cada minuto** hacia **Buscar pendientes** para
   detener los reenvíos en cola. Conservar las conexiones hacia **Vencer…**.
3. Confirmar la credencial en **Enviar boleta de prueba** y publicar el mismo
   flujo con la misma ruta. Revisar los envíos anteriores en Gmail antes de
   volver a disparar sus avisos para evitar copias repetidas.

Los resultados y pendientes reales se registran en
[la evidencia de US-088](../pruebas/evidencias/us088-validacion.md).

El 14/11/2026 se completó una emisión DEMO real **BBB1-1**, con PDF/XML,
callback guardado en Supabase local, visualización en caja y correo recibido
con etiqueta INBOX. Se probó una copia inactiva del flujo mediante CLI, sin
modificar los flujos publicados del equipo; el informe distingue ese recorrido
de la comprobación posterior del webhook compartido. BBB1-1 ya no está libre:
verificar el siguiente correlativo antes de configurar el entorno compartido.

El 15/11/2026 se repitió el recorrido sobre US-097 con la migración nueva:
**BBB1-2** emitida, PDF/XML, callback EMITIDO, caja y recepción Gmail INBOX
confirmados. El último documento emitido es BBB1-2; BBB1-3 se consultó y estaba
libre. Alexander debe reconfirmar ese valor antes de configurar la base compartida.
