# Equipo y accesos (US-169)

Cómo entran las personas a AlToque y cómo el dueño da y quita accesos sin depender de soporte.

## Roles

Cada persona tiene su propia cuenta (Supabase Auth) y uno o más roles **por restaurante**
(`staff_memberships`): Dueño, Administrador, Mesero, Cocina y Caja. Cada rol abre solo su panel
(US-106). Una membresía desactivada no cuenta: en su siguiente página la persona va a `/sin-acceso`.

## En resumen: cómo entra cada quien

| Quién | Cómo entra |
|---|---|
| Dueño nuevo | `/registro` → **«Continuar con Google»** → «Datos de tu restaurante» → su panel |
| Personal (admin, mesero, cocina, caja) | Lo **invita su restaurante** con un enlace → crea su contraseña. Después puede entrar también con Google si su correo es Gmail |
| Alguien sin invitación | Entra con Google, pero ve «Pide a tu restaurante que te invite con este correo» |

## Cómo se crea un restaurante (Fase 2)

1. En `/login`, «¿Eres nuevo? **Crea tu restaurante**» lleva a `/registro`.
2. **El registro es solo con Google** (decisión del equipo). La base compartida tiene activada la confirmación de
   correo y el correo de prueba de Supabase solo envía 2 correos por hora a miembros del proyecto: un registro con
   correo y contraseña fallaría en la demo. Además, Google comprueba que el correo es de la persona, así nadie
   puede crear una cuenta con un correo ajeno.
3. Después de Google, `/registro/restaurante` pide el nombre del restaurante, el del local principal y el de la
   persona (viene de Google).
4. La función de base **`crear_restaurante_propio`** crea en **una sola transacción**: el restaurante (con un slug
   único), su local, las **10 categorías estándar** (US-148), el perfil y la membresía **OWNER**. Solo si la cuenta
   aún no pertenece a ningún restaurante: no se pueden crear dos, ni usarla para entrar a un restaurante ajeno.
5. Entra a `/admin` y Toqui ofrece la bienvenida y «Primeros pasos» (US-154).

## «Continuar con Google» (Fase 3)

- Botón en `/login` y `/registro`. El servidor pide a Supabase la dirección de Google (`signInWithOAuth`, flujo
  PKCE) y Google vuelve a **`/auth/callback`**, donde el servidor cambia el código por la sesión
  (`exchangeCodeForSession`).
- Después: con roles → su panel; desde `/registro` y sin restaurante → «Datos de tu restaurante»; sin roles →
  `/sin-acceso` con «Pide a tu restaurante que te invite con este correo».
- El parámetro `next` solo acepta rutas internas (nada de redirecciones abiertas a otros sitios).
- **Misma cuenta:** Supabase une automáticamente las identidades con el mismo correo verificado. Si invitaste un
  Gmail y esa persona luego entra con Google, sigue siendo el mismo usuario con su rol (detalle en
  [google.md](google.md)).
- El botón solo aparece con `NEXT_PUBLIC_GOOGLE_LOGIN=1`. La configuración (Google Cloud, Supabase y Vercel) está en
  [google.md](google.md).

## Cómo se invita a una persona (Fase 1)

1. El dueño o el admin entra a **⚙ Mi restaurante → Equipo** (al pie del menú) y toca **+ Invitar persona**:
   nombre (2 a 80 caracteres), correo (se guarda en minúsculas) y rol (Administrador, Mesero, Cocina o Caja;
   **Dueño nunca se invita**).
2. Si el correo **no tiene cuenta**, el servidor la crea con `auth.admin.generateLink({ type: "invite" })`,
   crea su perfil y su membresía activa, y muestra **una sola vez** un enlace con «Copiar» y el aviso
   «Compártelo solo con esa persona. Vence en 1 hora».
3. Si el correo **ya tiene cuenta** (por ejemplo trabaja en otro restaurante), solo se agrega la membresía:
   «Listo: ya puede entrar con su cuenta».
4. La persona abre el enlace (`/auth/confirmar?token_hash=…&type=invite`), toca **Continuar** (el servidor
   verifica el token con `verifyOtp`), crea su contraseña (mínimo 8 caracteres) en `/cuenta/crear-contrasena`
   y entra a su panel.

### Por qué un enlace y no un correo

El correo integrado de Supabase es solo de prueba: envía **2 correos por hora** y **solo a miembros del
equipo del proyecto** («Email address not authorized» para el resto). En la demo fallaría. Por eso el
dueño copia el enlace y lo comparte (por ejemplo por WhatsApp).

Para usar correo después: configurar un SMTP propio (Supabase → Auth → SMTP) y enviar el mismo enlace
por correo desde el servidor. El resto del flujo no cambia.

### Reglas del enlace

- Es una credencial: viaja una sola vez en la respuesta de la acción para copiarlo. **No se guarda** en
  la base, ni en logs, ni en la URL del admin (Supabase guarda solo un hash para verificarlo).
- Sirve **una sola vez** y **vence en 1 hora** (Supabase → Auth → Providers → Email → «Email OTP
  Expiration», 3600 s por defecto; si se cambia, cambiar también `VIGENCIA_ENLACE_HORAS`).
- **Generar un enlace nuevo anula el anterior** (probado en Supabase local con invitación y con
  restablecer acceso).
- Pide tocar **Continuar** antes de usar el token: los antivirus de correo y las vistas previas de chats
  que abren enlaces no lo gastan. La página no envía referrer.
- Crear la contraseña sin escribir la anterior solo se permite con una sesión abierta por un enlace en la
  última hora (método `otp` en el token).

## Cómo se quita o se cambia un acceso

En la lista del equipo (nombre, correo, roles, estado y último acceso) cada acción pide confirmación:

| Acción | Qué hace |
|---|---|
| Cambiar rol | Reemplaza un rol por otro (Admin, Mesero, Cocina o Caja). |
| Desactivar (motivo opcional) | Apaga sus membresías en este restaurante: pierde el acceso en su siguiente página. Su cuenta y su historial se conservan. |
| Reactivar | Vuelve a encender sus membresías. |
| Generar nuevo enlace | Para quien aún no abrió su invitación (estado «Invitado sin entrar aún»). |
| Restablecer acceso | Enlace de un solo uso para crear una contraseña nueva (`generateLink` tipo `recovery`). Su contraseña actual sigue sirviendo hasta que la cambie. |

Abajo, **Historial de cambios** muestra quién invitó, cambió el rol, desactivó, reactivó o restableció a
quién y cuándo (últimos 50), para dueño y admin.

## Qué protege la base de datos (no solo la pantalla)

Dos migraciones aditivas (se aplican en este orden):

1. `20261129150000_us169_equipo_y_accesos.sql` (equipo):

- **`staff_changes`** (historial): RLS, solo dueño y admin de ese restaurante lo leen; nadie lo escribe
  desde el navegador.
- **Funciones `equipo_*`** (`security definer`, `search_path` vacío): se llaman con la sesión del usuario
  (no con la clave de servicio) y validan `auth.uid()` y su rol en el restaurante, aplican la regla y
  escriben el historial **en la misma transacción**. Reglas: nadie se cambia a sí mismo; el admin no toca a
  quien sea dueño; una persona de otro restaurante «no existe»; Dueño no se invita ni se asigna.
- **Trigger «nunca sin dueño»**: rechaza cualquier cambio o borrado que deje al restaurante sin un dueño
  activo, también con la clave de servicio. Bloquea la fila del restaurante para que dos cambios a la vez
  se hagan en fila.
- **Lecturas de Auth** (`equipo_usuario_por_correo`, `equipo_datos_auth`): solo `service_role`; el último
  acceso se lee solo de personas de ese restaurante.
- Las políticas existentes de `staff_memberships` (US-028) no cambian: el admin ya no podía crear dueños
  ni tocar las filas de dueño.

2. `20261130120000_us169_crear_restaurante_propio.sql` (registro): la función `crear_restaurante_propio`
   (`security definer`, `search_path` vacío, solo `authenticated`), que exige sesión, valida los textos, crea todo
   en una transacción y rechaza si la cuenta ya tiene un restaurante.

La clave de servicio solo se usa en el servidor (`crearClienteAdmin`, `server-only`).

## Mejoras futuras

- Correo propio (SMTP) para enviar el enlace automáticamente (y, con él, permitir también el registro con correo).
- Acceso por celular (SMS): necesita un proveedor pagado (Twilio u otro).
- Verificación en dos pasos (2FA, TOTP) para dueños y admins.
- Transferir la propiedad (asignar el rol Dueño a otra persona) con confirmación.
- Agregar a alguien que ya tiene cuenta debería pedirle que acepte la invitación (hoy se agrega directamente al
  equipo, sin enlace).
