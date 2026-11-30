"use client";

import { useActionState } from "react";
import { Boton } from "@/components/ui";
import { CampoContrasena } from "@/features/auth/campo-contrasena";
import { crearContrasenaAction, type EstadoContrasena } from "@/features/auth/cuenta-actions";
import { CONTRASENA_MAX, CONTRASENA_MIN } from "@/features/auth/enlaces-logica";

const inicial: EstadoContrasena = { error: null };

export function FormularioContrasena() {
  const [estado, accion, pendiente] = useActionState(crearContrasenaAction, inicial);
  return (
    <form action={accion} className="mt-2 grid gap-4">
      <div className="grid gap-2 text-sm font-medium">
        <label htmlFor="clave-nueva">Contraseña nueva</label>
        <CampoContrasena id="clave-nueva" name="password" autoComplete="new-password" minLength={CONTRASENA_MIN} maxLength={CONTRASENA_MAX} describedBy="regla-clave" />
        <p id="regla-clave" className="font-normal text-texto-suave">Mínimo {CONTRASENA_MIN} caracteres.</p>
      </div>
      <div className="grid gap-2 text-sm font-medium">
        <label htmlFor="clave-repetida">Repite la contraseña</label>
        <CampoContrasena id="clave-repetida" name="password2" autoComplete="new-password" minLength={CONTRASENA_MIN} maxLength={CONTRASENA_MAX} />
      </div>
      <Boton type="submit" variante="primario" tamano="lg" cargando={pendiente} className="w-full">
        {pendiente ? "Guardando…" : "Guardar y entrar"}
      </Boton>
      {estado.error && <p role="alert" className="text-peligro-texto">{estado.error}</p>}
    </form>
  );
}
