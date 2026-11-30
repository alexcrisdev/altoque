// US-154: explicaciones de la lupa «¿Qué es esto?» del admin. Cada clave es un data-ayuda="…"
// de una pantalla real. Para agregar una: escríbela aquí y marca el elemento con data-ayuda.
import type { Ayudas } from "../../../components/toqui/tutorial/tipos";

export const AYUDAS_ADMIN: Ayudas = {
  // Dashboard (US-155)
  "personalizar": { titulo: "⚙ Personalizar", texto: "Elige qué tarjetas ver y en qué orden. Se guarda solo para ti. Toqui también te lo arma." },
  "vistas-rapidas": { titulo: "Vistas rápidas", texto: "Tableros listos: Completo, Ventas, Cocina y Clientes. Luego puedes ajustarlos y tocar «Guardar»." },
  "periodo": { titulo: "Período", texto: "Hoy se actualiza solo. 7 y 30 días son días completos (terminan ayer). Con «Elegir fechas» ves hasta 90 días." },
  "resumen-ia": { titulo: "Resumen de IA", texto: "AlToque calcula los números y la IA solo los explica en pocas frases. En Hoy se renueva cada 30 minutos." },
  "preguntar-toqui": { titulo: "Pregúntale a Toqui", texto: "Abre el chat para preguntar más sobre tus ventas, tus platos o tus clientes." },
  "ventas": { titulo: "Ventas", texto: "Lo cobrado y confirmado en el período. No cuenta pagos pendientes ni pedidos de prueba." },
  "variacion": { titulo: "▲▼ frente al período anterior", texto: "Cuánto subió o bajó frente al período anterior del mismo largo (Hoy: ayer a la misma hora). Verde es bueno." },
  "pedidos-indicador": { titulo: "Pedidos", texto: "Pedidos recibidos en el período, sin los cancelados." },
  "ticket": { titulo: "Ticket promedio", texto: "Lo que se pagó en promedio por cuenta (mesa o pedido para llevar)." },
  "satisfaccion": { titulo: "Satisfacción", texto: "Promedio de estrellas que dejaron tus clientes por el servicio." },
  "tiempo-cocina": { titulo: "Tiempo de cocina", texto: "Cuánto tarda en promedio la cocina en preparar un pedido. Aquí bajar es bueno (verde)." },
  "grafico": { titulo: "Ventas por hora o por día", texto: "En Hoy, por hora; en los demás períodos, por día. La barra oscura es el pico." },
  "top5": { titulo: "Más vendidos", texto: "Los 5 platos con más unidades vendidas en el período." },
  "menos-vendidos": { titulo: "Menos vendidos", texto: "Los 5 platos activos que menos salen (incluye los que no se vendieron). Pruébalos en combo o como plato del día." },
  "metodos-pago": { titulo: "Métodos de pago", texto: "Cuánto se cobró en efectivo, Yape y tarjeta. Solo lo ya confirmado." },
  "alertas": { titulo: "Alertas", texto: "Lo que necesita atención hoy: Yape por verificar, pedidos demorados, platos agotados o con poco stock." },
  "mapa-calor": { titulo: "Mapa de calor", texto: "Qué días y horas tienes más pedidos. Sirve para organizar turnos." },
  "descargar-csv": { titulo: "Descargar CSV", texto: "Baja los pagos confirmados del período para abrirlos en Excel. Solo el dueño." },
  // Mesas y QR
  "zonas": { titulo: "Salón y Mostrador", texto: "Salón muestra tus mesas; Mostrador, el QR para pedidos para llevar." },
  "agregar-mesa": { titulo: "Agregar mesa", texto: "Crea una mesa con su número, forma y sillas. Después le generas su QR." },
  "plano-mesas": { titulo: "Plano del salón", texto: "Tu salón visto en 3D. Toca una mesa para ver su ficha, su QR y su cuenta." },
  "leyenda-mesas": { titulo: "Estados de las mesas", texto: "Libre, ocupada, espera pago o inactiva. Cambian solos con los pedidos y los pagos." },
  "editar-plano": { titulo: "Editar plano", texto: "Mueve las mesas para que el plano se parezca a tu salón. Se guarda para todo el restaurante." },
  "mesas-en-vivo": { titulo: "Mesas en vivo", texto: "Cuántas mesas están libres, ocupadas o esperando pago. Se actualiza sola." },
  // Productos (incluye el stock del día)
  "filtros-producto": { titulo: "Categoría", texto: "Muestra solo los productos de una categoría. El stock de los demás no se pierde al guardar." },
  "autocompletar": { titulo: "✨ Autocompletar", texto: "La IA llena la descripción y los ingredientes y sugiere alérgenos. Tú revisas y pones el precio." },
  "alergenos": { titulo: "Alérgenos", texto: "Lo que el cliente verá como aviso en la carta (soya, gluten, mariscos…). Ponlos solo si estás seguro." },
  "disponibilidad-producto": { titulo: "Disponible", texto: "Apagado, el plato sale agotado: el cliente lo ve con candado y no puede pedirlo. Úsalo si se acabó antes de tiempo." },
  "rellenar-stock": { titulo: "Rellenar con la predicción", texto: "Pone lo que AlToque espera vender hoy según días parecidos. Es una guía: revisa y guarda." },
  "sugerencia-stock": { titulo: "Sugerencia", texto: "Lo que se espera vender hoy y un rango aproximado. No es una orden." },
  "unidades-hoy": { titulo: "Unidades de hoy", texto: "Cuántas puedes vender hoy. Vacío = sin límite; 0 = agotado. No puede ser menos que lo ya vendido." },
  // Para llevar (Mesas y QR → Mostrador → Más opciones)
  "datos-para-llevar": { titulo: "Datos para llevar", texto: "Lo que el cliente debe escribir al pedir en el mostrador para que lo encuentres al entregar." },
  // Pedidos
  "chips-estado": { titulo: "Estado del pedido", texto: "«En curso» son los que aún no se entregan. El número de cada botón cuenta los pedidos del período." },
  "boleta-pedido": { titulo: "Boleta", texto: "La boleta de prueba del pedido (en mesa, la de toda la cuenta). «En proceso» = aún se emite; «Con error» = avisa a caja." },
  // Cuentas y pagos
  "saldo-cuenta": { titulo: "Saldo", texto: "Lo que falta cobrar en la cuenta: consumo menos lo ya pagado y confirmado." },
  "yape-por-verificar": { titulo: "Yape por verificar", texto: "Caja anotó un Yape que aún no se confirma. No descuenta del saldo hasta verificarlo." },
};
