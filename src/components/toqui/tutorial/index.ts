// US-154: motor de tutoriales de Toqui (reutilizable por cualquier panel).
// Los datos de cada panel van aparte (admin: src/features/ia/tutoriales-admin/).
export type { Avance, Ayudas, ConfigGuia, PasoTutorial, PrimerPaso, Tutorial } from "./tipos";
export { buscarPorClaves, esquemaEleccion, leerEleccion, NINGUNO, pideListaDeTutoriales } from "./logica";
