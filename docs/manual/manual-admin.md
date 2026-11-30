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

- «Dashboard» junta resumen y reportes en una pantalla. Arriba eliges el período: «Hoy» (en vivo, se actualiza solo), «7 días», «30 días» o «Elegir fechas» (hasta 90 días).
- «Resumen de IA»: AlToque calcula los números y la IA los explica en 3 o 4 frases con una sugerencia. «Pregúntale a Toqui» abre el chat y «Actualizar resumen» lo vuelve a pedir.
- 5 indicadores (ventas, pedidos, ticket promedio, satisfacción y tiempo de cocina) con ▲▼ frente al período anterior igual de largo (en tiempo de cocina, bajar es bueno).
- También: ventas por hora (Hoy) o por día con el pico resaltado, los 5 más y 5 menos vendidos, pagos por método y, en Hoy, alertas y mesas en vivo.
- Plegados: «Mapa de calor», «Tiempos de cocina por etapa», «Actividad y tiempos de hoy» y «¿Cómo se calculan?». «Descargar CSV» baja los pagos (solo el dueño).
- 7 y 30 días terminan ayer. Hora de Lima; solo pagos confirmados, sin pedidos de prueba. La sugerencia de cuánto preparar está en Productos.

## Personalizar el dashboard

- Toca «⚙ Personalizar» (junto al período) para elegir qué tarjetas ves en el Dashboard y en qué orden. Se guarda solo para ti, en este restaurante.
- Vistas rápidas: «Completo» (todo), «Ventas», «Cocina» y «Clientes». Elige una y, si quieres, ajústala.
- Marca o desmarca cada tarjeta y muévela con ↑ ↓. Nada cambia hasta que tocas «Guardar»; «Restablecer» vuelve a «Completo».
- Las cifras (ventas, pedidos, ticket, satisfacción y tiempo de cocina) siguen juntas en una fila. Alertas, mesas en vivo y actividad solo se ven en «Hoy».
- Si ocultas el «Resumen de IA», no se le pide nada a la IA. Si un tutorial busca una tarjeta oculta, Toqui te avisa que la actives en ⚙ Personalizar.
- También puedes pedírselo a Toqui: «muéstrame solo la cocina» o «quita el mapa de calor». Te propone las tarjetas y tú tocas «Aplicar» o «Cancelar».

## Roles del personal

- Cada persona entra con su propia cuenta y solo ve su panel.
- Dueño y Administrador: panel de administración con 5 pestañas: Dashboard, Mesas y QR, Productos (con el stock), Pedidos y Cuentas y pagos.
- Mesero: habilita y libera mesas con «Abrir sesión» y «Cerrar sesión», registra pedidos asistidos y entrega lo que cocina marca listo.
- Cocina: ve los pedidos que entran y toca «Marcar listo» cuando un plato está preparado.
- Caja: cobra en efectivo, verifica las capturas de Yape o Plin, registra pagos con tarjeta y cierra las cuentas.
- Quien cubre dos puestos recibe los dos roles.

## Equipo

- Al pie del menú toca «⚙ Mi restaurante → Equipo». Ves a cada persona con su rol, su estado (Activo, Invitado sin entrar aún o Desactivado) y su último acceso.
- Para dar acceso toca «+ Invitar persona», escribe nombre, correo y rol (Administrador, Mesero, Cocina o Caja) y toca «Invitar». El rol Dueño no se invita.
- Si el correo no tiene cuenta, te damos un enlace: toca «Copiar» y compártelo solo con esa persona (vence en 1 hora y sirve una vez). Con él crea su contraseña y entra.
- Si ya tiene cuenta, se agrega a tu equipo y entra con su cuenta de siempre. Con un Gmail también puede usar «Continuar con Google»: es la misma cuenta.
- «Cambiar rol», «Desactivar» (pierde el acceso en su siguiente página), «Reactivar», «Restablecer acceso» (enlace para una contraseña nueva) y «Generar nuevo enlace» piden confirmación.
- Nadie se cambia a sí mismo, el administrador no toca al dueño y siempre queda un dueño activo. «Historial de cambios» muestra quién hizo qué y cuándo.

## Crear mi restaurante

- Si eres dueño y aún no usas AlToque, en el inicio de sesión toca «Crea tu restaurante» y entra con tu cuenta de Google.
- Escribe el nombre del restaurante, el del local principal (por ejemplo «Local principal») y tu nombre, y toca «Crear mi restaurante». Entras directo a tu panel como Dueño.
- Tu restaurante nace con las 10 categorías de la carta listas; luego agregas tus productos, mesas y QR.
- Una cuenta pertenece a un solo restaurante: si la tuya ya tiene uno, te lleva a tu panel.
- Tu personal no se registra aquí: lo invitas tú desde «⚙ Mi restaurante → Equipo».

## Toqui, el asistente

- Toqui es el personaje que flota abajo a la derecha. Tócalo para abrir el chat; también puedes arrastrarlo.
- Pregúntale cómo va tu restaurante (ventas, hora pico, platos más y menos vendidos, agotados, qué preparar mañana).
- También responde qué opinan tus clientes, a partir de sus comentarios, y cómo se usa AlToque, a partir de este manual.
- Toqui solo consulta: nunca cambia datos. Si no tiene el dato, te lo dice.
