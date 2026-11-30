import { Suspense } from "react";
import { EncabezadoPantalla, MensajeEstado } from "@/components/ui";
import { requerirPanel } from "@/features/auth/sesion";
import { listarEquipo, listarHistorial } from "@/features/equipo/equipo";
import {
  describirCambio, MAX_HISTORIAL, permisosSobre, rolesCambiables, rolesNuevos, textoFecha,
} from "@/features/equipo/logica";
import { InvitarPersona } from "./invitar-persona";
import { ListaEquipo, type FilaEquipo } from "./lista-equipo";

// US-169: «Mi restaurante → Equipo». El dueño y el admin dan y quitan acceso a su personal.
// Siempre el restaurante de la sesión; la base vuelve a validar cada cambio.
async function Equipo() {
  const { restauranteId, usuario, roles } = await requerirPanel("admin");
  const [equipo, historial] = await Promise.all([listarEquipo(restauranteId), listarHistorial(restauranteId)]);
  const actor = { userId: usuario.id, roles };
  const filas: FilaEquipo[] = equipo.map((m) => ({
    ...m,
    esYo: m.userId === usuario.id,
    ultimoAccesoTexto: textoFecha(m.ultimoAcceso),
    permisos: permisosSobre(actor, m, equipo),
    rolesCambiables: rolesCambiables(m, equipo),
    rolesNuevos: rolesNuevos(m),
  }));
  const nombres = new Map(equipo.map((m) => [m.userId, m.nombre]));

  return (
    <>
      <EncabezadoPantalla
        titulo="Equipo"
        subtitulo="Da y quita acceso a tu personal. Cada persona entra con su propia cuenta y solo ve su panel."
        acciones={<InvitarPersona />}
      />
      <ListaEquipo filas={filas} />

      <section aria-labelledby="historial-equipo" className="mt-8">
        <h2 id="historial-equipo" className="text-lg font-bold">Historial de cambios</h2>
        <p className="text-sm text-texto-suave">Quién invitó, cambió el rol, desactivó, reactivó o restableció a quién (últimos {MAX_HISTORIAL}).</p>
        {historial.length === 0 ? (
          <div className="mt-3"><MensajeEstado tipo="vacio" titulo="Todavía no hay cambios." /></div>
        ) : (
          <ol className="historial-equipo mt-3">
            {historial.map((c) => (
              <li key={c.id}>
                <span className="min-w-0 break-words">{describirCambio(c, nombres)}</span>
                <time dateTime={c.fecha} className="shrink-0 text-sm text-texto-suave">{textoFecha(c.fecha)}</time>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

export default function EquipoPage() {
  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <Suspense fallback={<p role="status" aria-busy="true">Cargando equipo…</p>}>
        <Equipo />
      </Suspense>
    </main>
  );
}
