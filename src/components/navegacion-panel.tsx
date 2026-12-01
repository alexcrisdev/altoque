"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cerrarSesion } from "@/features/auth/actions";
import { NOMBRE_PANEL, type Panel } from "@/features/auth/permisos";
import { Marca } from "./marca";
import { Boton } from "./ui/boton";

// US-106: cada panel muestra solo sus propios destinos.
const destinos: Record<Panel, readonly (readonly [string, string])[]> = {
  // US-157: 5 pestañas. Stock del día vive en Productos y Para llevar en Mesas y QR (las rutas viejas
  // redirigen en next.config.ts). Reportes se abre desde el Dashboard hasta US-155.
  admin: [["/admin", "Dashboard"], ["/admin/mesas", "Mesas y QR"], ["/admin/productos", "Productos"], ["/admin/pedidos", "Pedidos"], ["/admin/cuentas", "Cuentas y pagos"]],
  mesero: [["/mesero", "Mesas y pedidos"], ["/mesero/pedido", "Pedido asistido"]],
  caja: [["/caja", "Cuentas y mesas"]],
  cocina: [["/cocina", "Tablero de pedidos"]],
};

// `paneles`: los paneles a los que entra esta cuenta. Si cubre dos puestos, ve un
// selector solo con esos paneles; nunca enlaces a paneles ajenos.
// `conSesion`: muestra «Cerrar sesión» en todas las pantallas del panel (no hay otro botón igual).
export function NavegacionPanel({ area, paneles = [], conSesion = false }: {
  area: Panel; paneles?: readonly Panel[]; conSesion?: boolean;
}) {
  const pathname = usePathname();
  const parametros = useSearchParams();
  // El modo TV conserva toda la pantalla para los pedidos.
  if (area === "cocina" && parametros.get("modo") === "tv") return null;
  const otrosPaneles = paneles.filter((panel) => panel !== area);
  return <div className={`navegacion-panel navegacion-${area} ${area === "cocina" ? "navegacion-oscura" : ""}`}>
    <div className="navegacion-interior mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-8 gap-y-3 px-4 py-4 sm:px-6 lg:px-8">
      <Link href={`/${area}`} aria-label={`AlToque · ${area}`} className="shrink-0 rounded-lg"><Marca inversa={area === "cocina"} /></Link>
      <nav aria-label={`Navegación de ${area}`} className="min-w-0 flex-1 overflow-x-auto p-1">
        <ul className="flex w-max min-w-full gap-1">
          {destinos[area].map(([href, texto]) => {
            const activo = href === `/${area}`
              ? pathname === href || (area === "caja" && pathname.startsWith("/caja/")) || (area === "mesero" && pathname.startsWith("/mesero/pedidos/"))
              : pathname === href || pathname.startsWith(`${href}/`);
            return <li key={href}><Link href={href} aria-current={activo ? "page" : undefined}
              className="enlace-panel">{texto}</Link></li>;
          })}
        </ul>
      </nav>
      {/* US-169: «Equipo» no es una 6.ª pestaña: va al pie del menú, en «Mi restaurante». */}
      {area === "admin" && <nav aria-label="Mi restaurante" className="mi-restaurante p-1">
        <Link href="/admin/equipo" aria-current={pathname.startsWith("/admin/equipo") ? "page" : undefined} className="enlace-panel">
          <span aria-hidden="true">⚙ </span>Mi restaurante <span aria-hidden="true">→</span> Equipo
        </Link>
      </nav>}
      {otrosPaneles.length > 0 &&<nav aria-label="Cambiar de panel" className="selector-paneles p-1">
        <ul className="flex flex-wrap gap-1">
          {otrosPaneles.map((panel) => <li key={panel}>
            <Link href={`/${panel}`} className="enlace-panel">Ir a {NOMBRE_PANEL[panel]}</Link>
          </li>)}
        </ul>
      </nav>}
      <span className="hidden text-xs font-medium text-texto-suave xl:block">{area === "admin" ? "Gestión del restaurante" : area === "cocina" ? "Estación de cocina" : area === "mesero" ? "Atención en sala" : "Cobros y cierre"}</span>
      {/* Cierra la sesión de la CUENTA (no la de una mesa: esa está en la tarjeta de cada mesa del mesero). */}
      {conSesion && <form action={cerrarSesion} aria-label="Tu cuenta" className="cerrar-sesion-panel ml-auto">
        <Boton type="submit" variante="secundario" className="boton-cerrar-sesion">Cerrar sesión</Boton>
      </form>}
    </div>
  </div>;
}
