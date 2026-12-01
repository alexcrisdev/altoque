import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { esSupabaseLocal } from "./scripts/exigir-supabase-local.mjs";

// Node 22 carga el entorno local sin añadir dependencias ni sobrescribir CI.
// Las variables ya definidas en el proceso (Supabase local) tienen prioridad.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// US-106: el E2E solo corre contra la base local desechable, nunca contra la compartida.
if (!esSupabaseLocal(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")) {
  throw new Error(
    "El E2E solo corre contra Supabase local (127.0.0.1 o localhost). Levanta `npx supabase start` y define sus variables en el proceso.",
  );
}

// La clave privada solo va al servidor Next.js que arranca Playwright, nunca al worker de pruebas.
const claveServidor = process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

for (const nombre of ["E2E_MESA_TOKEN", "E2E_MOSTRADOR_TOKEN"]) {
  const valor = process.env[nombre]?.trim();
  if (valor && (/token_de|token_del|aqui|aquí/i.test(valor) || valor.includes("/"))) {
    throw new Error(`${nombre} contiene un ejemplo o un enlace completo. Copia solo el token real después de /m/.`);
  }
}

const baseURL = process.env.E2E_BASE_URL || "http://localhost:3000";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1, // Todos los entornos comparten las mesas demo.
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    ...devices["Desktop Chrome"],
    trace: process.env.CI ? "off" : "retain-on-failure",
    // US-154: las pruebas empiezan con la bienvenida de Toqui ya vista (su globo no tapa botones).
    // tutoriales-toqui.spec.ts la prueba con un navegador limpio.
    storageState: {
      cookies: [],
      origins: [{ origin: new URL(baseURL).origin, localStorage: [{ name: "altoque:guia:admin:bienvenida", value: "vista" }] }],
    },
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: "npm run start",
    url: baseURL,
    // US-151: la IA va en modo simulado aunque .env.local tenga ANTHROPIC_API_KEY.
    env: { IA_SIMULADA: "1", ...(claveServidor ? { SUPABASE_SERVICE_ROLE_KEY: claveServidor } : {}) },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
