import { expect, it } from "vitest";
import { filtrarLineasDeCocina } from "../../src/features/cocina/kds-logica";
import { validarSugerencia } from "../../src/features/ia/autocompletar-producto/reglas";

it("solo quita de cocina las líneas marcadas explícitamente como envasadas", () => {
  const plato = { nombre: "Chicha morada", requires_preparation: true };
  const anterior = { nombre: "Ceviche", requires_preparation: undefined };
  expect(filtrarLineasDeCocina([{ nombre: "Inca Kola", requires_preparation: false }, plato, anterior]))
    .toEqual([plato, anterior]);
});

it("la IA puede sugerir apagar la preparación para bebidas envasadas", () => {
  expect(validarSugerencia({ categoria: "Bebidas sin alcohol", esBebidaEnvasada: true }))
    .toMatchObject({ requierePreparacion: false });
  expect(validarSugerencia({ categoria: "Bebidas sin alcohol", esBebidaEnvasada: false }))
    .not.toHaveProperty("requierePreparacion");
  expect(validarSugerencia({ categoria: "Platos de fondo", esBebidaEnvasada: true }))
    .not.toHaveProperty("requierePreparacion");
});
