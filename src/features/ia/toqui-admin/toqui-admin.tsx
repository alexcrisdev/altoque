import { Toqui } from "@/components/toqui";
import { obtenerSesion } from "../../auth/sesion";
import { preguntarAToquiAdmin } from "./actions";
import { AYUDAS_ADMIN } from "../tutoriales-admin/ayudas";
import { configGuiaAdmin } from "../tutoriales-admin/tutoriales";
import { guardarTarjetasAction } from "../../dashboard/preferencias-actions";

// US-152: Toqui en todas las pantallas del admin, solo para OWNER y ADMIN.
export const SALUDO_TOQUI_ADMIN = "¡Hola! Soy Toqui. Pregúntame cómo va tu restaurante.";
export const SUGERENCIAS_TOQUI_ADMIN = [
  "¿Cómo me fue hoy?",
  "¿Qué vendí menos esta semana?",
  "¿Cuál es mi hora pico?",
  "¿Qué se agotó?",
  "¿Cuánto debo preparar mañana?",
  "¿De qué se quejan mis clientes?", // US-153: base vectorial de opiniones
  "¿Qué productos tengo en la carta?", // US-170: foto del panel (solo lectura)
  "¿Qué mesas están abiertas ahora?",
];

export async function ToquiAdmin() {
  const sesion = await obtenerSesion();
  const puede = sesion?.membresias.some((m) => m.rol === "OWNER" || m.rol === "ADMIN");
  if (!puede) return null;
  return (
    <Toqui
      responder={preguntarAToquiAdmin}
      saludo={SALUDO_TOQUI_ADMIN}
      sugerencias={SUGERENCIAS_TOQUI_ADMIN}
      descripcion="Te explico cómo va tu restaurante"
      clavePosicion="altoque:toqui-posicion:admin"
      guia={configGuiaAdmin(AYUDAS_ADMIN)} // US-154: tutoriales, bienvenida, primeros pasos y lupa
      plegable={{ clave: "altoque:toqui-plegado:admin" }} // US-152: guías y sugerencias plegables
      // US-155: «Aplicar» guarda las tarjetas que propuso Toqui y lleva al Dashboard ya armado.
      alAplicarPropuesta={guardarTarjetasAction}
      rutaPropuesta="/admin"
    />
  );
}
