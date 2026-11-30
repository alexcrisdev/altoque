import { NextResponse, type NextRequest } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { destinoTrasGoogle, RUTA_REGISTRO_RESTAURANTE, siguienteSeguro } from "@/features/auth/google-logica";
import { membresiasDe } from "@/features/registro/registro";

// US-169 (Fase 3): Google vuelve aquí con un código de un solo uso. El servidor lo cambia por la
// sesión (exchangeCodeForSession; las cookies las deja el cliente del servidor) y decide adónde va:
// su panel si tiene roles, «Crear mi restaurante» si viene de /registro, o /sin-acceso.
// «next» se valida: solo rutas internas (nada de redirecciones abiertas).
export async function GET(request: NextRequest) {
  const parametros = request.nextUrl.searchParams;
  const siguiente = siguienteSeguro(parametros.get("next"));
  const ir = (ruta: string) => NextResponse.redirect(new URL(ruta, request.url));
  const conError = siguiente === RUTA_REGISTRO_RESTAURANTE ? "/registro?error=google" : "/login?error=google";

  const codigo = parametros.get("code");
  if (!codigo || codigo.length > 500) return ir(conError); // Google o Supabase devolvieron un error

  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.auth.exchangeCodeForSession(codigo);
  if (error || !data.user) return ir(conError);

  const { roles } = await membresiasDe(data.user.id);
  return ir(destinoTrasGoogle(roles, siguiente));
}
