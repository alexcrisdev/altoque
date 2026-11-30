"use client";

import { useActionState, useState } from "react";
import { Boton, Insignia, MensajeEstado, PanelLateral, type TonoInsignia } from "@/components/ui";
import type { Rol } from "@/features/auth/permisos";
import {
  cambiarEstadoAction, cambiarRolAction, generarEnlaceAction, type EstadoEquipo,
} from "@/features/equipo/actions";
import {
  MOTIVO_MAX, NOMBRE_ROL, TEXTO_ESTADO,
  type EstadoMiembro, type Miembro, type Permisos, type RolInvitable,
} from "@/features/equipo/logica";
import { EnlaceGenerado } from "./enlace-generado";

export type FilaEquipo = Miembro & {
  esYo: boolean;
  ultimoAccesoTexto: string;
  permisos: Permisos;
  rolesCambiables: Rol[];
  rolesNuevos: RolInvitable[];
};

type Accion = "rol" | "desactivar" | "reactivar" | "enlace";
const inicial: EstadoEquipo = { tipo: "inicial", mensaje: "" };
const TONO: Record<EstadoMiembro, TonoInsignia> = { activo: "exito", invitado: "aviso", desactivado: "neutro" };

// US-169: lista del equipo. Cada botón abre un panel que confirma el cambio; solo aparecen los
// botones permitidos (el admin no ve botones sobre el dueño; nadie los ve sobre sí mismo).
export function ListaEquipo({ filas }: { filas: FilaEquipo[] }) {
  const [abierta, setAbierta] = useState<{ userId: string; accion: Accion } | null>(null);
  const fila = abierta ? filas.find((f) => f.userId === abierta.userId) : undefined;
  const cerrar = () => setAbierta(null);

  if (filas.length === 0) return <MensajeEstado tipo="vacio" titulo="Todavía no hay personas en tu equipo." />;

  return (
    <>
      <div className="tabla-compacta tabla-equipo">
        <table>
          <caption className="sr-only">Personas del equipo con su rol, estado y último acceso</caption>
          <thead>
            <tr><th scope="col">Persona</th><th scope="col">Rol</th><th scope="col">Estado</th><th scope="col">Último acceso</th><th scope="col"><span className="sr-only">Acciones</span></th></tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.userId} data-inactivo={f.activo ? undefined : ""}>
                <td data-area="persona">
                  <span className="block font-semibold break-words">{f.nombre}{f.esYo && <span className="font-normal text-texto-suave"> (tú)</span>}</span>
                  <span className="block text-texto-suave break-all">{f.correo}</span>
                </td>
                <td data-area="rol">{f.roles.map((r) => NOMBRE_ROL[r]).join(" · ")}</td>
                <td data-area="estado"><Insignia tono={TONO[f.estado]}>{TEXTO_ESTADO[f.estado]}</Insignia></td>
                <td data-area="acceso"><span className="etiqueta-movil">Último acceso: </span>{f.ultimoAccesoTexto}</td>
                <td data-area="acciones">
                  <div className="flex flex-wrap gap-1">
                    {f.permisos.nuevoEnlace && <BotonFila onClick={() => setAbierta({ userId: f.userId, accion: "enlace" })} nombre={f.nombre}>Generar nuevo enlace</BotonFila>}
                    {f.permisos.restablecer && <BotonFila onClick={() => setAbierta({ userId: f.userId, accion: "enlace" })} nombre={f.nombre}>Restablecer acceso</BotonFila>}
                    {f.permisos.cambiarRol && <BotonFila onClick={() => setAbierta({ userId: f.userId, accion: "rol" })} nombre={f.nombre}>Cambiar rol</BotonFila>}
                    {f.permisos.desactivar && <BotonFila onClick={() => setAbierta({ userId: f.userId, accion: "desactivar" })} nombre={f.nombre} peligro>Desactivar</BotonFila>}
                    {f.permisos.reactivar && <BotonFila onClick={() => setAbierta({ userId: f.userId, accion: "reactivar" })} nombre={f.nombre}>Reactivar</BotonFila>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <PanelLateral abierto={Boolean(fila && abierta)} cerrar={cerrar} titulo={fila && abierta ? tituloPanel(abierta.accion, fila) : ""}>
        {fila && abierta?.accion === "rol" && <PanelRol fila={fila} cerrar={cerrar} />}
        {fila && (abierta?.accion === "desactivar" || abierta?.accion === "reactivar") && <PanelEstado fila={fila} activar={abierta.accion === "reactivar"} cerrar={cerrar} />}
        {fila && abierta?.accion === "enlace" && <PanelEnlace fila={fila} cerrar={cerrar} />}
      </PanelLateral>
    </>
  );
}

function tituloPanel(accion: Accion, fila: FilaEquipo) {
  if (accion === "rol") return `Cambiar el rol de ${fila.nombre}`;
  if (accion === "desactivar") return `¿Desactivar a ${fila.nombre}?`;
  if (accion === "reactivar") return `¿Reactivar a ${fila.nombre}?`;
  return fila.pendiente ? `Nuevo enlace para ${fila.nombre}` : `Restablecer el acceso de ${fila.nombre}`;
}

function BotonFila({ children, nombre, onClick, peligro }: { children: string; nombre: string; onClick: () => void; peligro?: boolean }) {
  return (
    <Boton type="button" variante={peligro ? "peligro" : "secundario"} tamano="propio" esquina="sm" onClick={onClick}
      aria-label={`${children}: ${nombre}`} className="min-h-11 px-3 text-sm font-semibold">
      {children}
    </Boton>
  );
}

function Resultado({ estado, cerrar }: { estado: EstadoEquipo; cerrar: () => void }) {
  return (
    <div className="grid gap-4">
      <p role="status" className="font-semibold text-exito-texto">{estado.mensaje}</p>
      {estado.enlace && estado.vigencia && <EnlaceGenerado enlace={estado.enlace} vigencia={estado.vigencia} />}
      <Boton type="button" variante="secundario" onClick={cerrar} className="justify-self-start">Listo</Boton>
    </div>
  );
}

function MensajeError({ estado }: { estado: EstadoEquipo }) {
  return estado.tipo === "error" ? <p role="alert" className="text-peligro-texto">{estado.mensaje}</p> : null;
}

function PanelRol({ fila, cerrar }: { fila: FilaEquipo; cerrar: () => void }) {
  const [estado, accion, pendiente] = useActionState(cambiarRolAction, inicial);
  if (estado.tipo === "ok") return <div className="p-4"><Resultado estado={estado} cerrar={cerrar} /></div>;
  const [primero] = fila.rolesCambiables;
  return (
    <form action={accion} className="grid gap-4 p-4">
      <input type="hidden" name="userId" value={fila.userId} />
      {fila.rolesCambiables.length > 1 ? (
        <label className="grid gap-1 text-sm font-semibold">Rol que cambia
          <select name="rolActual" defaultValue={primero} className="min-h-11 rounded-xl border border-borde bg-superficie px-3 text-base font-normal">
            {fila.rolesCambiables.map((r) => <option key={r} value={r}>{NOMBRE_ROL[r]}</option>)}
          </select>
        </label>
      ) : (
        <>
          <input type="hidden" name="rolActual" value={primero} />
          <p>Rol actual: <strong>{NOMBRE_ROL[primero]}</strong></p>
        </>
      )}
      <label className="grid gap-1 text-sm font-semibold">Nuevo rol
        <select name="rolNuevo" required className="min-h-11 rounded-xl border border-borde bg-superficie px-3 text-base font-normal">
          {fila.rolesNuevos.map((r) => <option key={r} value={r}>{NOMBRE_ROL[r]}</option>)}
        </select>
      </label>
      <p className="text-sm text-texto-suave">Desde su siguiente página verá el panel de su nuevo rol.</p>
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" cargando={pendiente}>{pendiente ? "Guardando…" : "Cambiar rol"}</Boton>
        <Boton type="button" variante="transparente" onClick={cerrar}>Cancelar</Boton>
      </div>
      <MensajeError estado={estado} />
    </form>
  );
}

function PanelEstado({ fila, activar, cerrar }: { fila: FilaEquipo; activar: boolean; cerrar: () => void }) {
  const [estado, accion, pendiente] = useActionState(cambiarEstadoAction, inicial);
  if (estado.tipo === "ok") return <div className="p-4"><Resultado estado={estado} cerrar={cerrar} /></div>;
  return (
    <form action={accion} className="grid gap-4 p-4">
      <input type="hidden" name="userId" value={fila.userId} />
      <input type="hidden" name="activo" value={String(activar)} />
      <p>
        {activar
          ? "Podrá volver a entrar a su panel con su cuenta."
          : "Pierde el acceso a este restaurante en su siguiente página. Su cuenta y su historial se conservan; puedes reactivarla cuando quieras."}
      </p>
      <label className="grid gap-1 text-sm font-semibold">Motivo (opcional)
        <textarea name="motivo" maxLength={MOTIVO_MAX} rows={3} className="rounded-xl border border-borde bg-superficie px-3 py-2 text-base font-normal" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" variante={activar ? "primario" : "peligro"} cargando={pendiente}>
          {pendiente ? "Guardando…" : activar ? "Reactivar" : "Desactivar"}
        </Boton>
        <Boton type="button" variante="transparente" onClick={cerrar}>Cancelar</Boton>
      </div>
      <MensajeError estado={estado} />
    </form>
  );
}

function PanelEnlace({ fila, cerrar }: { fila: FilaEquipo; cerrar: () => void }) {
  const [estado, accion, pendiente] = useActionState(generarEnlaceAction, inicial);
  if (estado.tipo === "ok") return <div className="p-4"><Resultado estado={estado} cerrar={cerrar} /></div>;
  return (
    <form action={accion} className="grid gap-4 p-4">
      <input type="hidden" name="userId" value={fila.userId} />
      <p>
        {fila.pendiente
          ? "Genera un enlace nuevo para que cree su contraseña. El enlace anterior deja de servir."
          : "Genera un enlace de un solo uso para que cree una contraseña nueva (por ejemplo, si olvidó la suya)."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" cargando={pendiente}>{pendiente ? "Generando…" : "Generar enlace"}</Boton>
        <Boton type="button" variante="transparente" onClick={cerrar}>Cancelar</Boton>
      </div>
      <MensajeError estado={estado} />
    </form>
  );
}
