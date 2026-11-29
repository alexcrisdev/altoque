# Manual de uso de AlToque (panel de administración)

Manual corto para el dueño y el administrador. Cada sección `##` es un fragmento que Toqui
busca por significado (US-153). Describe la app tal como está hoy: si cambia una pantalla,
actualiza su sección y vuelve a correr `npm run ia:indexar-manual`.

## Mesas y códigos QR

- Entra a «Mesas y QR». Arriba eliges la zona: «Salón» (mesas) o «Mostrador» (pedidos para llevar).
- Junto al plano, «Mesas en vivo» muestra cuántas mesas están libres, ocupadas o esperando pago (se actualiza cada 30 segundos).
- Para crear una mesa toca «Agregar mesa», elige el local y el número, la forma (redonda o cuadrada) y las sillas (1 a 8), y guarda.
- Para el QR de una mesa: toca la mesa en el plano y entra a su ficha. En «Más opciones» toca «Generar QR» y luego «Descargar para imprimir».
- Si la mesa ya tiene QR, «Ver QR» lo muestra y lo bajas con «Descargar PNG». No hace falta volver a imprimirlo.
- «Desactivar QR» anula el código impreso y «Desactivar mesa» la saca del servicio.
- Para acomodar las mesas en el plano 3D toca «Editar plano», arrástralas y toca «Guardar plano» (o «Cancelar»).
- Para llevar: en «Mostrador» toca el mostrador y abre «Más opciones». Ahí generas su QR y marcas qué datos se le piden al cliente (nombre, teléfono); toca «Guardar».

## Productos y Autocompletar

- Entra a «Productos». Ves todos tus productos en una tabla con precio, vendidos hoy, sugerencia, stock de hoy y el interruptor «Disponible».
- Arriba filtras por categoría o buscas por nombre. Toca el nombre de un producto para editarlo («Guardar cambios») o desactivarlo.
- Toca «+ Nuevo producto», escribe el nombre y toca «✨ Autocompletar»: sugiere categoría, descripción, ingredientes y alérgenos, marcados con ✨. Solo llena los campos vacíos.
- Revisa lo sugerido. Los alérgenos aparecen como «¿Contiene…?»: tócalos para confirmarlos. El precio y la foto siempre los pones tú.
- En «Bebidas con alcohol» se piden el % de alcohol y los ml, y se calculan los tragos estándar.
- Toca «Crear producto» para guardarlo.
- El interruptor «Disponible» apagado bloquea el plato en la carta (sale agotado); encendido lo libera.

## Stock del día

- El stock de hoy está en la misma tabla de «Productos», en la columna «Stock hoy».
- Si dejas el campo vacío, el plato se vende sin límite. Un 0 significa que hoy no hay unidades.
- «Rellenar stock con predicción» llena los campos con la cantidad sugerida para hoy; puedes cambiarla antes de guardar.
- Toca «Guardar stock». Cuando se venden todas las unidades, el plato aparece con candado en la carta del cliente.

## Pedidos

- Entra a «Pedidos». Por defecto ves los de hoy; en «Período» eliges Ayer, Últimos 7 días o Últimos 30 días.
- Filtra con los botones Todos, En curso, Entregados y Cancelados, o busca por mesa (por ejemplo «4» o «para llevar»).
- Cada fila muestra el número, la hora, la mesa u origen, cuántos productos, el total, cómo se pagó, el estado y la boleta.
- Toca un pedido para ver su detalle al costado: productos, notas, historial, incidencias y la boleta («Ver boleta PDF»).
- Los clientes piden desde el QR de su mesa; la mesa debe estar habilitada por el mesero («Abrir sesión»).
- Mientras la mesa no esté habilitada, el cliente puede ir eligiendo sus platos y confirma apenas el mesero la habilita.
- Los pedidos para llevar entran por el QR del mostrador.
- El mesero también puede registrar un pedido desde su panel con «Registrar pedido asistido».

## Cuentas y pagos (Yape, efectivo y tarjeta)

- En «Cuentas y pagos» consultas las cuentas abiertas y sus pagos. Caja cobra y cierra; el administrador solo autoriza un «Cerrar con excepción», con motivo obligatorio.
- Efectivo: caja registra el pago y confirma el monto recibido.
- Yape o Plin: el cliente sube la captura y caja la revisa con «Llegó completo», «Llegó otro monto» o «No llegó».
- Tarjeta: el cliente puede pagar en línea desde su cuenta, o caja registra el pago con tarjeta del POS.
- Cuando la cuenta queda en cero, caja toca «Cerrar cuenta» y la mesa queda libre.

## Dashboard y reportes

- «Dashboard» muestra «Hoy en tu restaurante» en vivo: ventas, pedidos, ticket promedio, tiempo de cocina y satisfacción, comparados con ayer a la misma hora.
- También ves ventas por hora, alertas, los 5 platos más vendidos, el estado de las mesas, los pagos por método y «Platos para preparar mañana».
- En el Dashboard toca «Ver reportes». Ahí eliges las fechas «Desde» y «Hasta», tocas «Consultar» y ves Ventas, Tendencias, Mapa de calor y Cocina. Puedes bajar los datos con «Descargar CSV».
- Las fechas siempre están en hora de Lima. Los pedidos de prueba no cuentan en las cifras.

## Roles del personal

- Cada persona entra con su propia cuenta y solo ve su panel.
- Dueño y Administrador: panel de administración con 5 pestañas: Dashboard, Mesas y QR, Productos (con el stock), Pedidos y Cuentas y pagos.
- Mesero: habilita y libera mesas con «Abrir sesión» y «Cerrar sesión», registra pedidos asistidos y entrega lo que cocina marca listo.
- Cocina: ve los pedidos que entran y toca «Marcar listo» cuando un plato está preparado.
- Caja: cobra en efectivo, verifica las capturas de Yape o Plin, registra pagos con tarjeta y cierra las cuentas.
- Quien cubre dos puestos recibe los dos roles.

## Equipo y accesos

- Al pie del menú toca «⚙ Mi restaurante → Equipo». Ves a cada persona con su rol, su estado (Activo, Invitado sin entrar aún o Desactivado) y su último acceso.
- Para dar acceso toca «+ Invitar persona», escribe nombre, correo y rol (Administrador, Mesero, Cocina o Caja) y toca «Invitar». El rol Dueño no se invita.
- Si el correo no tiene cuenta, te damos un enlace: tócalo «Copiar» y compártelo solo con esa persona (vence en 1 hora y sirve una vez). Con él crea su contraseña y entra a su panel.
- Si el correo ya tiene cuenta, solo se agrega a tu equipo y entra con su cuenta de siempre.
- «Cambiar rol», «Desactivar» (pierde el acceso en su siguiente página), «Reactivar», «Restablecer acceso» (enlace para crear una contraseña nueva) y «Generar nuevo enlace» piden confirmación.
- Nadie se cambia a sí mismo, el administrador no toca al dueño y el restaurante siempre conserva un dueño activo. Abajo, «Historial de cambios» muestra quién hizo qué y cuándo.

## Toqui, el asistente

- Toqui es el personaje que flota abajo a la derecha. Tócalo para abrir el chat; también puedes arrastrarlo.
- Pregúntale cómo va tu restaurante (ventas, hora pico, platos más y menos vendidos, agotados, qué preparar mañana).
- También responde qué opinan tus clientes, a partir de sus comentarios, y cómo se usa AlToque, a partir de este manual.
- Toqui solo consulta: nunca cambia datos. Si no tiene el dato, te lo dice.
