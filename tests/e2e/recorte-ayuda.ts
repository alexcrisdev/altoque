import { expect, type Page } from "@playwright/test";

// US-166: arrastra con el DEDO (pointer events de tipo touch) de una fracción a otra de la zona de
// recorte. Funciona aunque la imagen sea más alta que la ventana.
export async function recortarConDedo(page: Page, desde: [number, number], hasta: [number, number]) {
  const zona = page.getByTestId("zona-recorte");
  await expect(zona.getByRole("img")).toBeVisible();
  await zona.scrollIntoViewIfNeeded();
  const caja = (await zona.boundingBox())!;
  const en = ([fx, fy]: [number, number]) => ({ clientX: caja.x + caja.width * fx, clientY: caja.y + caja.height * fy });
  const base = { pointerId: 7, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true };
  await zona.dispatchEvent("pointerdown", { ...base, ...en(desde), buttons: 1 });
  await zona.dispatchEvent("pointermove", { ...base, ...en([(desde[0] + hasta[0]) / 2, (desde[1] + hasta[1]) / 2]), buttons: 1 });
  await zona.dispatchEvent("pointermove", { ...base, ...en(hasta), buttons: 1 });
  await zona.dispatchEvent("pointerup", { ...base, ...en(hasta), buttons: 0 });
}
