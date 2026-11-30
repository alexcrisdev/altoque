// US-154: tutoriales de Toqui para el panel del administrador (OWNER y ADMIN).
// Los pasos se escriben AQUÍ: Toqui nunca inventa botones y Claude solo elige el id del tutorial.
// Cada paso apunta a un data-tour="…" de la pantalla real (la prueba tutoriales-data-tour lo revisa).
// Para agregar uno: docs/ia/README.md → «Cómo agregar un tutorial».
import type { ConfigGuia, PrimerPaso, Tutorial } from "../../../components/toqui/tutorial/tipos";

// US-157: 5 pestañas. Stock del día vive en Productos y Para llevar en «Más opciones» del mostrador.
const R = {
  dashboard: "/admin",
  mesas: "/admin/mesas",
  productos: "/admin/productos",
  pedidos: "/admin/pedidos",
  cuentas: "/admin/cuentas",
  equipo: "/admin/equipo", // US-169: «⚙ Mi restaurante → Equipo», al pie del menú
} as const;

const tocar = { tipo: "tocar" } as const;
const siguiente = { tipo: "siguiente" } as const;
const completar = { tipo: "completar" } as const;
const FICHA = '[data-tour="ficha-plano"]';

export const TUTORIALES_ADMIN: Tutorial[] = [
  // ---------- Mesas y QR ----------
  {
    id: "crear-mesa", grupo: "Mesas y QR", nombre: "Crear una mesa", ruta: R.mesas,
    claves: [["creo", "mesa"], ["crear", "mesa"], ["nueva", "mesa"], ["agregar", "mesa"], ["agrego", "mesa"], ["anadir", "mesa"], ["anado", "mesa"]],
    descripcion: "Registra una mesa nueva del salón con su número, forma y sillas. Ej.: «tengo una mesa más», "
      + "«amplié el local y puse más mesas», «cómo registro la mesa 12», «falta una mesa en el plano».",
    pasos: [
      { objetivo: "agregar-mesa", texto: "Toca «Agregar mesa» para abrir el formulario.", avanza: tocar },
      { objetivo: "mesa-local-numero", texto: "Elige el local y escribe el número de la mesa.", avanza: completar },
      { objetivo: "mesa-forma-sillas", texto: "Elige la forma y cuántas sillas tiene (1 a 8). Con 5 o más se dibujan mesas juntas.", avanza: siguiente },
      { objetivo: "mesa-crear", texto: "Toca «Agregar mesa» para guardarla.", avanza: tocar },
    ],
    final: "¡Listo! Tu mesa aparece en el plano. Si ves un aviso en rojo (por ejemplo, número repetido), corrígelo y vuelve a tocar «Agregar mesa»",
  },
  {
    id: "generar-qr", grupo: "Mesas y QR", nombre: "Generar e imprimir el QR de una mesa", ruta: R.mesas,
    claves: [["qr", "mesa"], ["genero", "qr"], ["generar", "qr"], ["imprimir", "qr"], ["imprimo", "qr"], ["descargar", "qr"], ["descargo", "qr"], ["codigo", "qr"]],
    descripcion: "Genera el código QR de una mesa para imprimirlo: el cliente lo escanea y pide desde su celular. "
      + "Ej.: «que mis clientes pidan desde su celular en la mesa», «código para las mesas», «el cartelito para escanear», "
      + "«el QR impreso ya no funciona».",
    pasos: [
      {
        objetivo: "plano-mesas", texto: "Toca en el plano la mesa que necesita su QR.",
        avanza: { tipo: "aparece", selector: FICHA },
        siFalta: "Todavía no tienes mesas en el plano. Primero pídeme «Crear una mesa».",
      },
      { objetivo: "mas-opciones-mesa", texto: "Abre «Más opciones».", avanza: tocar },
      {
        objetivo: "generar-qr", texto: "Toca «Generar QR». Si dice «Regenerar QR», el QR impreso de antes dejará de funcionar.", avanza: tocar,
        siFalta: "Esta mesa está desactivada. Actívala con «Activar mesa» y vuelve a pedirme el tutorial.",
      },
      { objetivo: "ver-qr", texto: "Abre «Ver QR»: ahí queda guardado el código de la mesa.", avanza: tocar },
      { objetivo: "descargar-qr", texto: "Toca «Descargar PNG», imprímelo y ponlo en la mesa.", avanza: tocar },
    ],
    final: "¡Listo! La mesa ya tiene su QR para imprimir",
  },
  // ---------- Productos ----------
  {
    id: "crear-producto", grupo: "Productos", nombre: "Crear un producto con ✨ Autocompletar", ruta: R.productos,
    claves: [["creo", "producto"], ["crear", "producto"], ["nuevo", "producto"], ["agregar", "producto"], ["agrego", "producto"], ["autocompletar"],
      ["cargar", "producto"], ["cargo", "producto"], ["creo", "plato"], ["crear", "plato"], ["nuevo", "plato"], ["agregar", "plato"], ["agrego", "plato"]],
    descripcion: "Agrega un plato o bebida a la carta; la IA llena la descripción y los ingredientes. "
      + "Ej.: «subir mi carta», «poner un plato nuevo en el menú», «vendo una bebida que no aparece», «llenar la descripción sola».",
    pasos: [
      { objetivo: "nuevo-producto", texto: "Toca «+ Nuevo producto» para abrir el formulario.", avanza: tocar },
      { objetivo: "nombre-producto", texto: "Escribe el nombre del producto, por ejemplo «Lomo saltado».", avanza: completar },
      { objetivo: "autocompletar", texto: "Toca «✨ Autocompletar»: la IA llena la categoría, la descripción, los ingredientes y sugiere alérgenos (solo en campos vacíos).", avanza: tocar },
      { objetivo: "categoria-producto", texto: "Revisa la categoría. Si está vacía, elígela tú.", avanza: siguiente },
      {
        objetivo: "campos-sugeridos",
        texto: "Revisa lo marcado con ✨ Sugerido y cámbialo si hace falta. Confirma un alérgeno solo si estás seguro: el cliente lo verá.",
        avanza: siguiente,
      },
      { objetivo: "precio-producto", texto: "Pon el precio en soles, por ejemplo 36.00.", avanza: completar },
      { objetivo: "crear-producto", texto: "Toca «Crear producto» para guardarlo en la carta.", avanza: tocar },
    ],
    final: "¡Listo! Si ves «guardado», el plato ya está en la carta. Si sale un aviso en rojo, corrígelo y vuelve a tocar «Crear producto»",
  },
  // ---------- Stock del día ----------
  {
    id: "stock-del-dia", grupo: "Productos", nombre: "Registrar el stock del día", ruta: R.productos,
    // Con verbo: «¿cuánto stock me queda?» es una métrica, no un tutorial.
    claves: [["registrar", "stock"], ["registro", "stock"], ["poner", "stock"], ["pongo", "stock"], ["cargar", "stock"], ["cargo", "stock"],
      ["actualizar", "stock"], ["actualizo", "stock"], ["rellenar", "stock"]],
    descripcion: "Anota cuántas unidades de cada plato se pueden vender hoy; al llegar a 0 sale agotado. "
      + "Ej.: «cómo pongo cuántos platos tengo hoy», «hoy solo preparé 20 ceviches», «poner la cantidad del día», "
      + "«que no me pidan más de lo que tengo».",
    pasos: [
      {
        objetivo: "rellenar-stock", opcional: true,
        texto: "Toca «Rellenar con la predicción»: AlToque pone lo que espera vender hoy. Todavía no se guarda.", avanza: tocar,
      },
      {
        objetivo: "stock-producto",
        texto: "Ajusta las unidades si sabes algo que la predicción no (un feriado, un evento). Vacío = sin límite; 0 = agotado.",
        avanza: siguiente,
        siFalta: "No hay productos activos para registrar stock. Primero pídeme «Crear un producto».",
      },
      { objetivo: "guardar-stock", texto: "Toca «Guardar stock» para registrar el stock de hoy.", avanza: tocar },
    ],
    final: "¡Listo! Cuando un plato llegue a 0, el cliente lo verá agotado",
  },
  // ---------- Cuentas y pagos ----------
  // Caja registra el Yape (monto y n.º de operación) y queda «Por verificar»; el dueño o el admin lo
  // confirman aquí. Cuando llegue la verificación con IA (US-166), se cambian estos pasos.
  {
    id: "verificar-yape", grupo: "Cuentas y pagos", nombre: "Verificar un pago Yape", ruta: R.cuentas,
    claves: [["verificar", "yape"], ["verifico", "yape"], ["confirmar", "yape"], ["confirmo", "yape"], ["yape", "pendiente"],
      ["verifico", "pago"], ["verificar", "pago"], ["confirmar", "pago"], ["confirmo", "pago"]],
    descripcion: "Confirma o rechaza un pago Yape que caja anotó y está «por verificar». "
      + "Ej.: «cómo sé si el cliente sí me yapeó», «revisar que llegó la plata», «hay un pago pendiente de confirmar».",
    pasos: [
      {
        objetivo: "cuenta-yape", texto: "Caja registró un Yape y quedó «Por verificar». Toca la cuenta que lo tiene.", avanza: tocar,
        siFalta: "Ahora no hay ningún Yape por verificar. Cuando caja registre uno, aparecerá aquí con la etiqueta «Yape por verificar».",
      },
      {
        ruta: "/admin/cuentas/[tipo]/[id]", objetivo: "pago-yape-pendiente",
        texto: "Abre el Yape del negocio y busca un pago con este monto y n.º de operación. Una captura del cliente no basta.",
        avanza: siguiente,
        siFalta: "No veo un Yape pendiente en esta cuenta.",
      },
      {
        ruta: "/admin/cuentas/[tipo]/[id]", objetivo: "verificar-yape",
        texto: "Si el pago llegó, toca «Confirmar recepción». Si no llegó, «Rechazar».", avanza: tocar,
        siFalta: "Este Yape lo registraste tú o trae captura: debe verificarlo otra persona en caja.",
      },
    ],
    final: "¡Listo! Si lo confirmaste, el pago ya descuenta del saldo",
  },
  // ---------- Para llevar (en Mesas y QR, «Más opciones» del mostrador) ----------
  {
    id: "configurar-mostrador", grupo: "Mesas y QR", nombre: "Configurar el mostrador para llevar", ruta: R.mesas,
    claves: [["configurar", "mostrador"], ["configuro", "mostrador"], ["configurar", "para", "llevar"], ["configuro", "para", "llevar"],
      ["qr", "del", "mostrador"], ["datos", "para", "llevar"], ["telefono", "obligatorio"], ["nombre", "obligatorio"]],
    descripcion: "Prepara el QR del mostrador y elige qué datos da el cliente que pide para llevar. "
      + "Ej.: «que pidan para llevar desde la caja», «pedir el teléfono a los que llevan», «QR para la barra».",
    pasos: [
      { objetivo: "zona-mostrador", texto: "Toca «Mostrador».", avanza: tocar },
      { objetivo: "estacion-mostrador", texto: "Toca el mostrador para abrir su ficha.", avanza: { tipo: "aparece", selector: FICHA } },
      {
        // Si «Más opciones» ya está abierto (mostrador sin QR), avanza solo.
        objetivo: "mas-opciones-mostrador",
        texto: "Abre «Más opciones»: ahí generas el QR del mostrador (lo pones en la caja) y eliges qué datos se piden.",
        avanza: { tipo: "aparece", selector: '[data-tour="datos-para-llevar"]' },
      },
      { objetivo: "datos-para-llevar", texto: "Marca qué datos debe dar el cliente: nombre, teléfono o ambos.", avanza: siguiente },
      { objetivo: "guardar-para-llevar", texto: "Toca «Guardar».", avanza: tocar },
    ],
    final: "¡Listo! Tu mostrador ya pide los datos que elegiste",
  },
  // ---------- Mi restaurante (US-169) ----------
  {
    id: "invitar-personal", grupo: "Mi restaurante", nombre: "Invitar a mi personal", ruta: R.equipo,
    claves: [["invitar"], ["invito"], ["invitacion"], ["dar", "acceso"], ["agregar", "personal"], ["agrego", "personal"],
      ["cuenta", "mesero"], ["cuenta", "cajero"], ["cuenta", "cocinero"], ["cuenta", "personal"], ["nuevo", "trabajador"]],
    descripcion: "Da acceso a una persona del equipo (mesero, cocina, caja o administrador) con un enlace para que cree "
      + "su contraseña. Ej.: «quiero que mi mesero entre a la app», «crear usuario para mi cajera», «contraté a alguien nuevo».",
    pasos: [
      { objetivo: "invitar-persona", texto: "Toca «+ Invitar persona».", avanza: tocar },
      { objetivo: "nombre-invitado", texto: "Escribe su nombre.", avanza: completar },
      { objetivo: "correo-invitado", texto: "Escribe su correo. Si usa Gmail, después también podrá entrar con Google.", avanza: completar },
      { objetivo: "rol-invitado", texto: "Elige su rol: Administrador, Mesero, Cocina o Caja. Cada rol ve solo su panel.", avanza: siguiente },
      { objetivo: "enviar-invitacion", texto: "Toca «Invitar».", avanza: tocar },
    ],
    final: "¡Listo! Copia el enlace y compártelo solo con esa persona (vence en 1 hora y sirve una vez). Con él crea su contraseña y entra a su panel",
  },
  // ---------- Dashboard (US-155: personalizable) ----------
  {
    id: "personalizar-dashboard", grupo: "Dashboard", nombre: "Personalizar mi dashboard", ruta: R.dashboard,
    claves: [["personalizar", "dashboard"], ["personalizo", "dashboard"], ["personalizar", "tablero"], ["personalizo", "tablero"],
      ["elegir", "tarjetas"], ["elijo", "tarjetas"], ["ordenar", "tarjetas"], ["ordeno", "tarjetas"], ["ocultar", "tarjetas"], ["oculto", "tarjetas"]],
    descripcion: "Elige qué tarjetas ver en el Dashboard y en qué orden, o usa una vista rápida (Ventas, Cocina, Clientes). "
      + "Ej.: «quiero ver menos cosas en el dashboard», «cómo dejo solo lo de la cocina», «cómo cambio el orden del tablero».",
    pasos: [
      { objetivo: "personalizar", texto: "Toca «⚙ Personalizar», al lado del período.", avanza: tocar },
      { objetivo: "vistas-rapidas", texto: "Puedes elegir una vista rápida: Ventas, Cocina o Clientes. «Completo» muestra todo.", avanza: siguiente },
      { objetivo: "lista-tarjetas", texto: "O arma la tuya: marca las tarjetas que quieres ver y ordénalas con ↑ ↓.", avanza: siguiente },
      { objetivo: "guardar-tarjetas", texto: "Toca «Guardar». Sin guardar, nada cambia.", avanza: tocar },
    ],
    final: "¡Listo! Tu Dashboard muestra lo que elegiste. También puedes pedírmelo: «muéstrame solo la cocina»",
  },
  // ---------- Bienvenida (un paso por pantalla) ----------
  {
    id: "bienvenida", grupo: "General", nombre: "AlToque en 1 minuto", ruta: R.mesas, oculto: true,
    claves: [],
    pasos: [
      { ruta: R.mesas, objetivo: "pantalla-mesas", texto: "Mesas y QR: el plano de tu salón, las mesas en vivo, sus QR y el mostrador para llevar.", avanza: siguiente },
      { ruta: R.productos, objetivo: "pantalla-productos", texto: "Productos: tu carta, los precios y el stock de hoy en una sola tabla. Con ✨ Autocompletar cargas un plato en segundos.", avanza: siguiente },
      { ruta: R.pedidos, objetivo: "pantalla-pedidos", texto: "Pedidos: filtra por día, estado o mesa y toca uno para ver su detalle y su boleta.", avanza: siguiente },
      { ruta: R.cuentas, objetivo: "pantalla-cuentas", texto: "Cuentas y pagos: lo que falta cobrar y los Yape por verificar.", avanza: siguiente },
      { ruta: R.dashboard, objetivo: "pantalla-dashboard", texto: "Dashboard: cómo te va hoy, en 7 o 30 días o en las fechas que elijas, con un resumen de IA arriba. Los reportes también están aquí.", avanza: siguiente },
    ],
    final: "¡Eso es AlToque! Si te pierdes, tócame: tengo tutoriales paso a paso y la lupa «¿Qué es esto?»",
  },
];

// Lista «Primeros pasos»: cada ítem abre su tutorial y se marca al terminarlo.
export const PRIMEROS_PASOS_ADMIN: PrimerPaso[] = [
  { tutorial: "crear-mesa", texto: "Crear mesas" },
  { tutorial: "generar-qr", texto: "Generar QR" },
  { tutorial: "crear-producto", texto: "Cargar productos" },
  { tutorial: "stock-del-dia", texto: "Registrar stock del día" },
  { tutorial: "configurar-mostrador", texto: "Configurar el mostrador" },
];

export function configGuiaAdmin(ayudas: ConfigGuia["ayudas"]): ConfigGuia {
  return {
    clave: "altoque:guia:admin",
    tutoriales: TUTORIALES_ADMIN,
    primerosPasos: PRIMEROS_PASOS_ADMIN,
    ayudas,
    bienvenida: { tutorial: "bienvenida", pregunta: "¿Te muestro AlToque en 1 minuto?" },
  };
}
