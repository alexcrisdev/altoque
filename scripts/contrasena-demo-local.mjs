import { esSupabaseLocal } from "./exigir-supabase-local.mjs";

const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: clave, DEMO_PASSWORD: password } = process.env;
if (!esSupabaseLocal(url ?? "") || !clave || !anon || !password) throw new Error("Se requiere Supabase local y credenciales temporales.");
const correos = new Set(process.argv.includes("--solo-mesero")
  ? ["mesero@demo.altoque.pe"]
  : ["admin@demo.altoque.pe", "mesero@demo.altoque.pe"]);
const headers = { apikey: clave, Authorization: `Bearer ${clave}`, "Content-Type": "application/json" };
const listado = await fetch(`${url}/auth/v1/admin/users?per_page=1000`, { headers });
if (!listado.ok) throw new Error("No se pudieron consultar los usuarios demo locales.");
const { users } = await listado.json();
const usuarios = users.filter((usuario) => correos.has(usuario.email));
if (usuarios.length !== correos.size) throw new Error("Faltan cuentas demo locales.");
for (const usuario of usuarios) {
  const respuesta = await fetch(`${url}/auth/v1/admin/users/${usuario.id}`, {
    method: "PUT", headers, body: JSON.stringify({ password }),
  });
  if (!respuesta.ok) throw new Error("No se pudo preparar una cuenta demo local.");
}
const verificacion = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: "POST", headers: { apikey: anon, "Content-Type": "application/json" },
  body: JSON.stringify({ email: "mesero@demo.altoque.pe", password }),
});
if (!verificacion.ok) throw new Error("No se pudo verificar el inicio de sesión del mesero demo local. No se iniciará la aplicación.");
console.log("Cuenta del mesero demo local verificada.");
