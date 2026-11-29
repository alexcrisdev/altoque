// US-157: el admin pasó a 5 pestañas. Las rutas viejas redirigen (en el servidor, desde
// next.config.ts) a la pestaña donde ahora vive cada cosa, con la sección correcta abierta.
// permanent: false (307) porque el menú puede seguir cambiando (US-155 junta Dashboard y Reportes).

export type Redireccion = { source: string; destination: string; permanent: false };

export const REDIRECCIONES_ADMIN: Redireccion[] = [
  // Stock del día está en la tabla de Productos.
  { source: "/admin/stock", destination: "/admin/productos", permanent: false },
  // Los datos para llevar están en «Más opciones» del mostrador (abre su ficha).
  { source: "/admin/para-llevar", destination: "/admin/mesas?vista=mostrador&abrir=opciones", permanent: false },
];
