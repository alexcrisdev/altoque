import { describe, expect, it } from "vitest";
import {
  LADO_MAXIMO, MAX_BYTES_ARCHIVO, aFraccion, archivoValido, medidasRecorte, moverConTeclado, zonaEntre, zonaValida,
} from "../../src/features/ia/verificar-yape/recorte-logica";

// US-166: cálculos del recorte (sin navegador).
const CAJA = { left: 10, top: 20, width: 340, height: 680 }; // imagen a 360 px de ancho

describe("recorte de la captura", () => {
  it("solo acepta png, jpg y webp de hasta 4 MB", () => {
    expect(archivoValido("image/png", 1000)).toBe(true);
    expect(archivoValido("image/webp", MAX_BYTES_ARCHIVO)).toBe(true);
    expect(archivoValido("image/gif", 1000)).toBe(false);
    expect(archivoValido("image/jpeg", MAX_BYTES_ARCHIVO + 1)).toBe(false);
    expect(archivoValido("image/jpeg", 0)).toBe(false);
  });

  it("convierte el dedo a fracciones de la imagen y no se sale de ella", () => {
    expect(aFraccion(180, 360, CAJA)).toEqual({ x: 0.5, y: 0.5 });
    expect(aFraccion(-50, 9999, CAJA)).toEqual({ x: 0, y: 1 });
  });

  it("la zona sale bien arrastrando en cualquier dirección y las muy chicas no valen", () => {
    expect(zonaEntre({ x: 0.8, y: 0.6 }, { x: 0.2, y: 0.1 })).toEqual({ x: 0.2, y: 0.1, ancho: 0.6000000000000001, alto: 0.5 });
    expect(zonaValida(zonaEntre({ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.9 }))).toBe(false); // un toque, no un arrastre
    expect(zonaValida(null)).toBe(false);
  });

  it("teclado: crea una zona al centro, la mueve sin salirse y Shift cambia el tamaño", () => {
    const zona = moverConTeclado(null, "ArrowRight", false)!;
    expect(zona).toEqual({ x: 0.2, y: 0.2, ancho: 0.6, alto: 0.6 });
    let movida = zona;
    for (let i = 0; i < 50; i++) movida = moverConTeclado(movida, "ArrowRight", false)!;
    expect(movida.x + movida.ancho).toBeCloseTo(1);
    expect(moverConTeclado(zona, "ArrowDown", true)!.alto).toBeCloseTo(0.62);
    expect(moverConTeclado(zona, "Enter", false)).toBeNull();
  });

  it("el recorte enviado no pasa de LADO_MAXIMO px y respeta la proporción", () => {
    const { origen, salida } = medidasRecorte({ x: 0, y: 0.25, ancho: 1, alto: 0.5 }, 3000, 6000);
    expect(origen).toEqual({ x: 0, y: 1500, ancho: 3000, alto: 3000 });
    expect(salida).toEqual({ ancho: LADO_MAXIMO, alto: LADO_MAXIMO });
    expect(medidasRecorte({ x: 0.1, y: 0.1, ancho: 0.5, alto: 0.2 }, 720, 1600).salida).toEqual({ ancho: 360, alto: 320 });
  });
});

describe("seguridad del recorte (CodeQL: DOM text reinterpreted as HTML)", () => {
  it("el archivo elegido nunca se vuelve texto en la página: sin <img src>, URLs de objeto, data URL ni innerHTML", async () => {
    const { readFileSync } = await import("node:fs");
    const codigo = readFileSync("src/features/ia/verificar-yape/recortar-captura.tsx", "utf8")
      .replace(/^\s*\/\/.*$/gm, ""); // sin comentarios
    for (const prohibido of ["<img", "createObjectURL", "readAsDataURL", "innerHTML", "dangerouslySetInnerHTML", "src="]) {
      expect(codigo, prohibido).not.toContain(prohibido);
    }
    expect(codigo).toContain("createImageBitmap");
    expect(codigo).toContain("archivoValido(archivo.type, archivo.size)");
  });
});
