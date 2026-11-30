"use client";

import { useActionState } from "react";
import { Boton } from "@/components/ui";
import { crearRestauranteAction, type EstadoRegistro } from "@/features/registro/actions";
import { LIMITES } from "@/features/registro/logica";

const inicial: EstadoRegistro = { error: null };
const CAMPO = "min-h-11 w-full rounded-xl border border-borde bg-superficie px-3 py-2 text-base font-normal text-texto";

export function FormularioRestaurante({ nombrePersona }: { nombrePersona: string }) {
  const [estado, accion, pendiente] = useActionState(crearRestauranteAction, inicial);
  const errores = estado.errores ?? {};
  const v = estado.valores;
  return (
    <form action={accion} className="mt-2 grid gap-4" noValidate key={JSON.stringify(v ?? {})}>
      <label className="grid gap-1 text-sm font-semibold">Nombre del restaurante
        <input name="nombre" required minLength={LIMITES.nombre[0]} maxLength={LIMITES.nombre[1]} defaultValue={v?.nombre}
          autoComplete="organization" aria-invalid={errores.nombre ? true : undefined} aria-describedby={errores.nombre ? "e-nombre" : undefined} className={CAMPO} />
        {errores.nombre && <span id="e-nombre" className="font-normal text-peligro-texto">{errores.nombre}</span>}
      </label>
      <label className="grid gap-1 text-sm font-semibold">Nombre del local principal
        <input name="local" required minLength={LIMITES.local[0]} maxLength={LIMITES.local[1]} defaultValue={v?.local ?? "Local principal"}
          aria-invalid={errores.local ? true : undefined} aria-describedby={errores.local ? "e-local" : undefined} className={CAMPO} />
        {errores.local && <span id="e-local" className="font-normal text-peligro-texto">{errores.local}</span>}
        <span className="font-normal text-texto-suave">Por ejemplo «La Molina» o «Local principal». Puedes tener más locales después.</span>
      </label>
      <label className="grid gap-1 text-sm font-semibold">Tu nombre
        <input name="persona" required minLength={LIMITES.persona[0]} maxLength={LIMITES.persona[1]} defaultValue={v?.persona ?? nombrePersona}
          autoComplete="name" aria-invalid={errores.persona ? true : undefined} aria-describedby={errores.persona ? "e-persona" : undefined} className={CAMPO} />
        {errores.persona && <span id="e-persona" className="font-normal text-peligro-texto">{errores.persona}</span>}
      </label>
      <Boton type="submit" variante="primario" tamano="lg" cargando={pendiente} className="w-full">
        {pendiente ? "Creando…" : "Crear mi restaurante"}
      </Boton>
      {estado.error && <p role="alert" className="text-peligro-texto">{estado.error}</p>}
    </form>
  );
}
