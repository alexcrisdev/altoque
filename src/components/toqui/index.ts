// US-151: Toqui, componente común. Uso: import { Toqui } from "@/components/toqui";
export { Toqui, type ToquiProps } from "./toqui";
export { PersonajeToqui } from "./personaje";
export type { MensajeToqui, RespuestaToqui } from "./historial";
// US-154: tutoriales paso a paso (motor reutilizable). Uso: <Toqui guia={{ clave, tutoriales, … }} />
export type { Ayudas, ConfigGuia, PasoTutorial, PrimerPaso, Tutorial } from "./tutorial/tipos";
export { abrirToqui, EVENTO_ABRIR_TOQUI } from "./abrir";
