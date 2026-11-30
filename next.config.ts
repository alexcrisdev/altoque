import type { NextConfig } from "next";
import { REDIRECCIONES_ADMIN } from "./src/lib/redirecciones-admin";

// US-029: cabeceras de seguridad en todas las respuestas.
// HTTPS (Strict-Transport-Security) ya lo agrega Vercel.
const cabecerasSeguridad = [
  { key: "X-Frame-Options", value: "DENY" }, // nadie puede meter la app en un iframe
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, // el token del QR no viaja a otros sitios
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const RUTAS_CON_MICROFONO = ["/cocina", "/mesero/pedido"];

const nextConfig: NextConfig = {
  cacheComponents: true,
  async headers() {
    return [
      { source: "/:path*", headers: cabecerasSeguridad },
      ...RUTAS_CON_MICROFONO.map((source) => ({
        source,
        headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" }],
      })),
    ];
  },
  // US-157: rutas viejas del admin → su pestaña nueva.
  async redirects() {
    return REDIRECCIONES_ADMIN;
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
