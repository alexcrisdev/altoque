import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";
import { esSupabaseLocal } from "./exigir-supabase-local.mjs";
import { iniciarSesion } from "../tests/e2e/sesion-demo.mjs";

if (!esSupabaseLocal(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "") || process.env.IA_SIMULADA !== "1") {
  throw new Error("La revisión exige Supabase local e IA simulada.");
}
const puerto = 3344;
const origen = `http://127.0.0.1:${puerto}`;
const servidor = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(puerto)], {
  env: process.env, stdio: "ignore", windowsHide: true,
});
let navegador;
try {
  const limite = Date.now() + 90_000;
  while (true) {
    try { if ((await fetch(`${origen}/login`)).ok) break; } catch { /* espera el servidor */ }
    if (Date.now() > limite || servidor.exitCode !== null) throw new Error("No se pudo iniciar el servidor local.");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  navegador = await chromium.launch({ headless: false, ...(process.env.E2E_CHROME_LOCAL ? { executablePath: process.env.E2E_CHROME_LOCAL } : {}) });
  const contexto = await navegador.newContext({ baseURL: origen, permissions: ["microphone"] });
  const pagina = await contexto.newPage();
  await pagina.addInitScript(() => {
    const original = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!original) return;
    const Observador = new Proxy(original, {
      construct(objetivo, argumentos) {
        const reconocimiento = Reflect.construct(objetivo, argumentos);
        reconocimiento.addEventListener("error", (evento) => { window.errorVozUs162 = evento.error; });
        return reconocimiento;
      },
    });
    window.SpeechRecognition = Observador;
  });
  await pagina.goto(`${origen}/login`);
  await iniciarSesion(pagina, "mesero");
  await pagina.goto(`${origen}/mesero/pedido`);
  const accesoAudio = await pagina.evaluate(async () => {
    try {
      const audio = await navigator.mediaDevices.getUserMedia({ audio: true });
      audio.getTracks().forEach((pista) => pista.stop());
      return "disponible";
    } catch (error) {
      return error instanceof Error ? error.name : "error";
    }
  });
  console.log(`Acceso al dispositivo de audio: ${accesoAudio}.`);
  if (accesoAudio !== "disponible") throw new Error("El navegador no pudo acceder al micrófono físico.");
  for (const ancho of [360, 1280]) {
    await pagina.setViewportSize({ width: ancho, height: 900 });
    const texto = pagina.getByLabel("Texto del pedido");
    await texto.fill("");
    await pagina.getByRole("button", { name: "🎤 Dictar" }).click();
    console.log(`MICRÓFONO ${ancho} PX: di ahora «una chicha morada».`);
    const resultado = await pagina.waitForFunction(() => {
      const campo = document.querySelector("textarea");
      if (window.errorVozUs162) return `error:${window.errorVozUs162}`;
      return campo && campo.value.trim().length > 0 ? "ok" : false;
    }, null, { timeout: 60_000 });
    const estado = await resultado.jsonValue();
    if (estado !== "ok") throw new Error(`El navegador informó un error de voz: ${estado.slice(6)}.`);
    await pagina.getByRole("button", { name: "Interpretar pedido" }).click();
    await pagina.getByRole("status").filter({ hasText: /Revisa los productos|Hay partes sin reconocer/ }).waitFor({ timeout: 30_000 });
    await pagina.screenshot({ path: `docs/pruebas/evidencias/us162-microfono-simulado-${ancho}.png`, fullPage: true });
    console.log(`MICRÓFONO ${ancho} PX: texto reconocido y revisión mostrada.`);
  }
  console.log("Revisión del micrófono terminada con IA simulada.");
} finally {
  await navegador?.close();
  servidor.kill();
}
