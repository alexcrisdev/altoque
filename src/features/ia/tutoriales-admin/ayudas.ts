// US-154: explicaciones de la lupa «¿Qué es esto?» del admin. Cada clave es un data-ayuda="…"
// de una pantalla real. Para agregar una: escríbela aquí y marca el elemento con data-ayuda.
import type { Ayudas } from "../../../components/toqui/tutorial/tipos";

export const AYUDAS_ADMIN: Ayudas = {
  // Mesas y QR
  "zonas": { titulo: "Salón y Mostrador", texto: "Salón muestra tus mesas; Mostrador, el QR para pedidos para llevar." },
  "agregar-mesa": { titulo: "Agregar mesa", texto: "Crea una mesa con su número, forma y sillas. Después le generas su QR." },
  "plano-mesas": { titulo: "Plano del salón", texto: "Tu salón visto en 3D. Toca una mesa para ver su ficha, su QR y su cuenta." },
  "leyenda-mesas": { titulo: "Estados de las mesas", texto: "Libre, ocupada, espera pago o inactiva. Cambian solos con los pedidos y los pagos." },
  "editar-plano": { titulo: "Editar plano", texto: "Mueve las mesas para que el plano se parezca a tu salón. Se guarda para todo el restaurante." },
  // Productos
  "categorias-producto": { titulo: "Categorías", texto: "Tu carta ordenada por categorías. Entra a una para ver sus platos o crear uno nuevo." },
  "autocompletar": { titulo: "✨ Autocompletar", texto: "La IA llena la descripción y los ingredientes y sugiere alérgenos. Tú revisas y pones el precio." },
  "alergenos": { titulo: "Alérgenos", texto: "Lo que el cliente verá como aviso en la carta (soya, gluten, mariscos…). Ponlos solo si estás seguro." },
  "disponibilidad-producto": { titulo: "Marcar agotado", texto: "Si se acabó antes de tiempo, márcalo agotado: el cliente lo ve con candado y no puede pedirlo." },
  // Stock del día
  "rellenar-stock": { titulo: "Rellenar con la predicción", texto: "Pone lo que AlToque espera vender hoy según días parecidos. Es una guía: revisa y guarda." },
  "sugerencia-stock": { titulo: "Sugerencia", texto: "Lo que se espera vender hoy y un rango aproximado. No es una orden." },
  "unidades-hoy": { titulo: "Unidades de hoy", texto: "Cuántas puedes vender hoy. Vacío = sin límite; 0 = agotado. No puede ser menos que lo ya vendido." },
  // Para llevar
  "datos-para-llevar": { titulo: "Datos para llevar", texto: "Lo que el cliente debe escribir al pedir en el mostrador para que lo encuentres al entregar." },
  // Cuentas y pagos
  "saldo-cuenta": { titulo: "Saldo", texto: "Lo que falta cobrar en la cuenta: consumo menos lo ya pagado y confirmado." },
  "yape-por-verificar": { titulo: "Yape por verificar", texto: "Caja anotó un Yape que aún no se confirma. No descuenta del saldo hasta verificarlo." },
};
