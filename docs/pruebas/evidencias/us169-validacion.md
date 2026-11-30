# US-169: Equipo y accesos: validación

Fecha: 29/11/2026 (hora de Lima). Todo se probó contra **Supabase local** (Docker). En la base compartida
no se escribió nada, no se crearon usuarios y no se cambió la configuración de Auth.

## Fase 1 · Sección «Equipo» del admin

### Migración (NO aplicada en la base compartida)

`supabase/migrations/20261129150000_us169_equipo_y_accesos.sql`, aditiva:

1. Tabla `staff_changes` (historial) con RLS: solo dueño y admin de ese restaurante leen; nadie escribe
   desde el navegador.
2. Trigger `staff_memberships_us169_siempre_un_dueno`: rechaza (`LAST_OWNER`) el cambio o borrado que deje
   al restaurante sin un dueño activo.
3. Funciones `equipo_agregar_miembro`, `equipo_cambiar_rol`, `equipo_cambiar_estado` y
   `equipo_registrar_enlace` (`security definer`, `search_path` vacío, solo `authenticated`): validan
   `auth.uid()` y su rol, aplican la regla y escriben el historial en la misma transacción.
4. Funciones `equipo_usuario_por_correo` y `equipo_datos_auth`: solo `service_role` (servidor).

Por qué se valida `auth.uid()` en vez de usar solo la clave de servicio: así la base protege aunque la
acción del servidor tuviera un error, y el historial registra a la persona real que hizo el cambio.

### Pruebas automáticas

| Prueba | Resultado |
|---|---|
| `npx eslint` (archivos cambiados) | sin errores |
| `npm run typecheck` | sin errores |
| `npm test` | 123 archivos, 2022 pruebas OK (19 nuevas en `tests/unit/us169-equipo.test.ts`) |
| `npm run build` | compila |
| `npm run test:integracion` (Supabase local) | 28 archivos, 214 pruebas OK (7 nuevas en `tests/rls/us169-equipo.test.ts`) |
| E2E local: accesos, 5 pestañas, tutoriales y equipo | 21/21 OK |

- **Unitarias**: quién puede hacer qué (dueño, admin, mesero), último dueño, nadie se cambia a sí mismo,
  validaciones (correo en minúsculas, nombre 2–80, rol invitable, motivo ≤ 200, contraseña 8–72), textos
  del historial, hora de Lima, armado del enlace, sesión abierta por enlace y revisión de la migración
  (`security definer` + `search_path` vacío, lecturas de Auth solo para `service_role`, sin aflojar
  políticas, sin enlaces en logs).
- **Integración**: el admin no puede tocar al dueño (ni por función ni directo en la tabla); nadie se
  desactiva a sí mismo; el restaurante no queda sin dueño ni con la clave de servicio (desactivar, borrar o
  cambiar el rol del único dueño → `LAST_OWNER`); otro restaurante no ve el equipo ni el historial ni puede
  modificarlo; el navegador no escribe el historial ni lee datos de Auth; cada cambio queda en el
  historial con quién lo hizo.
- **E2E** (`tests/e2e/us169-equipo.spec.ts`): el dueño invita a un mesero → el enlace se abre en otro
  navegador → «Continuar» → crea su contraseña → entra a `/mesero`; el enlace usado ya no sirve; el dueño
  lo desactiva (con motivo) → su siguiente página va a `/sin-acceso`; reactivarlo lo devuelve a `/mesero`.
  Además: el admin no ve botones sobre el dueño ni sobre sí mismo.

### Comprobado en Supabase local (con un script)

- `generateLink` tipo `invite` crea la cuenta y devuelve el hash del token.
- Un enlace nuevo **anula el anterior** (invitación y restablecer acceso) y cada enlace sirve **una vez**.
- Reinvitar funciona mientras la persona no abra el enlace; después, Supabase responde `email_exists` y la
  app usa un enlace de restablecer (también le deja crear su contraseña).
- Al abrir el enlace, Supabase deja la sesión con el método `otp` y una contraseña interna: por eso
  «Invitado sin entrar aún» = nunca entró y no tiene contraseña.

### Capturas (360 px y escritorio, sin scroll horizontal)

- Menú con «⚙ Mi restaurante → Equipo»: `us169-menu-mi-restaurante-*`.
- Lista del equipo: `us169-equipo-*`. Historial: `us169-historial-*`.
- Invitar: `us169-invitar-formulario-*` y `us169-invitar-enlace-*` (el enlace está tapado a propósito).
- Generar nuevo enlace: `us169-nuevo-enlace-escritorio`.
- Abrir el enlace y crear contraseña: `us169-confirmar-enlace-*` y `us169-crear-contrasena-*`.

Las personas «Mesero E2E …», «Rosa Quispe» y «Jorge Huamán» son de prueba (correos `@local.test`) y solo
existen en la base local.

### Otros

- `tests/e2e/admin-5-pestanas.spec.ts` (US-157): la prueba del mostrador ahora espera a que se guarde la
  restauración y lo comprueba recargando. Antes podía terminar antes de restaurar y dejaba «Teléfono
  obligatorio» activado en la base local (eso hacía fallar otras pruebas de integración).
- `docs/manual/manual-admin.md`: nueva sección «Equipo y accesos» (volver a correr `npm run ia:indexar-manual`
  después del merge; lo hace Alexander).

### Pasos para Alexander (Fase 1)

1. Revisar la migración y hacer `npx supabase db push --dry-run` y luego `npx supabase db push`.
2. Después del merge: `npm run ia:indexar-manual`.
