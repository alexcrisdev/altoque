"use client";

import { useActionState, useState } from "react";
import { Boton, PanelLateral } from "@/components/ui";
import { invitarAction, type EstadoEquipo } from "@/features/equipo/actions";
import { NOMBRE_MAX, NOMBRE_MIN, NOMBRE_ROL, ROLES_INVITABLES } from "@/features/equipo/logica";
import { EnlaceGenerado } from "./enlace-generado";

const inicial: EstadoEquipo = { tipo: "inicial", mensaje: "" };

// US-169: «+ Invitar persona». El panel solo monta el formulario mientras está abierto:
// al cerrarlo, el enlace generado se descarta.
export function InvitarPersona() {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Boton type="button" onClick={() => setAbierto(true)} data-tour="invitar-persona" data-ayuda="invitar-persona">+ Invitar persona</Boton>
      <PanelLateral abierto={abierto} cerrar={() => setAbierto(false)} titulo="Invitar a una persona">
        <FormularioInvitar cerrar={() => setAbierto(false)} />
      </PanelLateral>
    </>
  );
}

function FormularioInvitar({ cerrar }: { cerrar: () => void }) {
  const [estado, accion, pendiente] = useActionState(invitarAction, inicial);
  const [vuelta, setVuelta] = useState(0); // «Invitar a otra persona» limpia el formulario

  if (estado.tipo === "ok" && estado.marca !== undefined && vuelta !== estado.marca) {
    return (
      <div className="grid gap-4 p-4">
        <p role="status" className="font-semibold text-exito-texto">{estado.mensaje}</p>
        {estado.enlace && estado.vigencia && <EnlaceGenerado enlace={estado.enlace} vigencia={estado.vigencia} />}
        <div className="flex flex-wrap gap-2">
          <Boton type="button" variante="secundario" onClick={() => setVuelta(estado.marca!)}>Invitar a otra persona</Boton>
          <Boton type="button" variante="transparente" onClick={cerrar}>Listo</Boton>
        </div>
      </div>
    );
  }

  const errores = estado.tipo === "error" ? estado.errores ?? {} : {};
  const valores = estado.tipo === "error" ? estado.valores : undefined;
  return (
    <form action={accion} className="grid gap-4 p-4" noValidate key={`${vuelta}-${estado.marca ?? 0}`}>
      <p className="text-sm text-texto-suave">
        Si el correo aún no tiene cuenta, te damos un enlace para compartirle (por WhatsApp, por ejemplo). Si ya tiene
        cuenta en AlToque, solo se agrega a tu equipo.
      </p>
      <label className="grid gap-1 text-sm font-semibold" data-tour="nombre-invitado">Nombre
        <input name="nombre" defaultValue={valores?.nombre} required minLength={NOMBRE_MIN} maxLength={NOMBRE_MAX} autoComplete="off"
          aria-invalid={errores.nombre ? true : undefined} aria-describedby={errores.nombre ? "error-nombre" : undefined}
          className="min-h-11 rounded-xl border border-borde bg-superficie px-3 text-base font-normal" />
        {errores.nombre && <span id="error-nombre" className="font-normal text-peligro-texto">{errores.nombre}</span>}
      </label>
      <label className="grid gap-1 text-sm font-semibold" data-tour="correo-invitado">Correo
        <input name="correo" type="email" defaultValue={valores?.correo} required maxLength={254} autoComplete="off" spellCheck={false}
          aria-invalid={errores.correo ? true : undefined} aria-describedby={errores.correo ? "error-correo" : undefined}
          className="min-h-11 rounded-xl border border-borde bg-superficie px-3 text-base font-normal" />
        {errores.correo && <span id="error-correo" className="font-normal text-peligro-texto">{errores.correo}</span>}
      </label>
      <label className="grid gap-1 text-sm font-semibold" data-tour="rol-invitado">Rol
        <select name="rol" required defaultValue={valores?.rol || "WAITER"}
          aria-invalid={errores.rol ? true : undefined} aria-describedby={errores.rol ? "error-rol" : undefined}
          className="min-h-11 rounded-xl border border-borde bg-superficie px-3 text-base font-normal">
          {ROLES_INVITABLES.map((rol) => <option key={rol} value={rol}>{NOMBRE_ROL[rol]}</option>)}
        </select>
        {errores.rol && <span id="error-rol" className="font-normal text-peligro-texto">{errores.rol}</span>}
      </label>
      <p className="text-sm text-texto-suave">El rol Dueño no se invita.</p>
      <Boton type="submit" cargando={pendiente} className="justify-self-start" data-tour="enviar-invitacion">{pendiente ? "Invitando…" : "Invitar"}</Boton>
      {estado.tipo === "error" && <p role="alert" className="text-peligro-texto">{estado.mensaje}</p>}
    </form>
  );
}
