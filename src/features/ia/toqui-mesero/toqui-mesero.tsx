import { Toqui } from "@/components/toqui";
import { preguntarAToquiMesero } from "./actions";

export function ToquiMesero() {
  return <Toqui responder={preguntarAToquiMesero} saludo="¡Hola! Soy Toqui. Puedo ayudarte a revisar tus mesas."
    sugerencias={["¿Qué mesas me esperan?"]} descripcion="Estado de tus mesas"
    clavePosicion="altoque:toqui-posicion:mesero" />;
}
