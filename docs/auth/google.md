# «Continuar con Google»: configuración (la hace Alexander)

El código ya está listo, pero el botón **no aparece** hasta que termines estos pasos y pongas
`NEXT_PUBLIC_GOOGLE_LOGIN=1` en Vercel. **El Client ID y el secreto de Google se pegan SOLO en Supabase**:
nunca en el repositorio, en `.env.local`, en Vercel ni en el chat.

## 1. Google Cloud: cliente OAuth

1. Entra a <https://console.cloud.google.com/> con la cuenta del proyecto y crea (o elige) un proyecto «AlToque».
2. **APIs y servicios → Pantalla de consentimiento de OAuth** (Google Auth Platform → Branding):
   - Tipo de usuario: **Externo**.
   - Nombre de la app: «AlToque», correo de soporte y correo del desarrollador.
   - Dominios autorizados: `vercel.app` (y tu dominio propio si lo tienes) y `supabase.co`.
   - Permisos (scopes): solo `openid`, `.../auth/userinfo.email` y `.../auth/userinfo.profile` (los básicos).
3. **Público (Audience):** mientras la app esté en modo **«Testing»**, **solo entran los usuarios de prueba que
   agregues ahí** (máximo 100). Agrega los correos del equipo y del jurado. Para que entre cualquier persona hay que
   pasar a **«In production»** (con los permisos básicos no pide verificación de Google).
4. **Clientes → Crear cliente → Aplicación web**, nombre «AlToque Supabase»:
   - **Orígenes de JavaScript autorizados:** `https://altoque-app-usil.vercel.app` y `http://localhost:3000`.
   - **URI de redirección autorizados:** la **URL de callback de Supabase**. Cópiala tal cual de Supabase →
     Authentication → Sign In / Providers → Google (tiene la forma `https://<id-del-proyecto>.supabase.co/auth/v1/callback`).
     Ojo: es la de **Supabase**, no `/auth/callback` de la app.
5. Guarda: Google te muestra el **Client ID** y el **Client secret**. No los copies a ningún otro lado que no sea el paso 2.

## 2. Supabase: activar Google

1. Supabase → **Authentication → Sign In / Providers → Google** → activar.
2. Pega ahí el **Client ID** y el **Client secret** del paso 1 y guarda.
3. **Authentication → Sign In / Providers → «Allow new users to sign up»: activar.** Hoy está apagado y, sin esto,
   Supabase rechaza a cualquier dueño nuevo que entre con Google (el registro de restaurantes es solo con Google).
   Con «Confirm email» activado y el registro con correo sin pantalla en la app, nadie puede crear cuentas con un
   correo que no sea suyo.

## 3. Supabase: direcciones permitidas

**Authentication → URL Configuration:**

- **Site URL:** `https://altoque-app-usil.vercel.app` (producción).
- **Redirect URLs** (una por línea):
  - `https://altoque-app-usil.vercel.app/auth/callback`
  - `https://altoque-app-usil-*-alexandercris-projects.vercel.app/**` (vistas previas de Vercel; `*` cubre la parte
    que cambia, sin puntos ni barras)
  - `http://localhost:3000/**` (desarrollo)

Si una dirección no está aquí, Supabase devuelve a la persona al Site URL en vez de a la app.

## 4. Vercel: mostrar el botón

Vercel → proyecto `altoque-app-usil` → Settings → Environment Variables:

- `NEXT_PUBLIC_GOOGLE_LOGIN` = `1` en **Production** y **Preview** → **volver a desplegar** (las variables
  `NEXT_PUBLIC_` se escriben en el código al compilar).

Para apagarlo (por ejemplo si algo falla en la demo): borra la variable o ponla en `0` y vuelve a desplegar.

## 5. Prueba manual (la haces tú)

1. `/registro` → «Continuar con Google» → elige una cuenta (usuario de prueba si la app sigue en «Testing») →
   llegas a «Datos de tu restaurante» → «Crear mi restaurante» → `/admin` con la bienvenida de Toqui.
2. Invita desde «Equipo» a un Gmail que aún no tenga cuenta. Esa persona abre el enlace, crea su contraseña y
   después entra con «Continuar con Google» desde `/login`: llega a su panel con la **misma cuenta** (ver abajo).
3. Una cuenta de Google que nadie invitó: `/login` → «Continuar con Google» → «Pide a tu restaurante que te invite
   con este correo».
4. Toma capturas de los tres casos.

## Misma cuenta si invitaste su Gmail (vinculación de identidades)

Según la documentación de Supabase, **Auth une automáticamente las identidades con el mismo correo en un solo
usuario**: si invitaste a `ana@gmail.com` y luego Ana entra con su Google `ana@gmail.com`, Supabase agrega la
identidad de Google al **mismo usuario** (mismo id), así que conserva su rol en tu restaurante.

- Solo se une con un **correo verificado** (Google verifica los Gmail; la invitación queda verificada cuando Ana
  abre el enlace). Así se evita que alguien «reserve» un correo ajeno.
- Si Ana aún no abrió su invitación, Supabase quita las identidades **sin confirmar** de ese usuario al unir la de
  Google. Para estar seguros en la demo: que primero abra el enlace y cree su contraseña.
- El correo debe ser **exactamente el mismo** que escribiste al invitar.

## Mejora futura

- **Acceso por celular (SMS):** queda fuera; necesita un proveedor pagado (Twilio, MessageBird u otro).
