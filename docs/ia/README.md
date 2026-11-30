# IA en AlToque (US-151): base común

Todas las HU que usan IA pasan por **una sola puerta**: `preguntarAClaude` (servidor) y,
si hay chat, el componente **Toqui**. No llames a Claude por tu cuenta.

| Qué | Dónde |
|---|---|
| Función común (solo servidor) | `src/features/ia/claude.ts` → `preguntarAClaude` |
| Modelo, límites, mensajes, quitar datos personales | `src/features/ia/reglas.ts` |
| Conteo de uso (tabla `ai_usage`) | `src/features/ia/uso.ts` + `supabase/migrations/20261127120000_us151_uso_ia.sql` |
| Componente Toqui | `src/components/toqui/` → `import { Toqui } from "@/components/toqui"` |
| Prueba real de tu clave | `npm run ia:probar` |

Modelo: **Claude Haiku 5.5** (`claude-haiku-5-5`), en la constante `MODELO_IA`.

## 1. Crea tu clave local

1. Entra a **Claude Console** (platform.claude.com) con la invitación a la organización
   **AlToque USIL** (pídesela a Alexander).
2. Ve a **API keys → Create key**. Ponle de nombre `tunombre-local` (ej. `maria-local`).
3. Copia la clave (empieza con `sk-ant-`). Solo se muestra una vez.
4. Pégala en tu `.env.local` (nunca en otro archivo):

   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```

5. Reinicia `npm run dev`. Prueba **una sola vez** que funciona:

   ```
   npm run ia:probar
   ```

   Debe mostrar `Respuesta: Hola` y los tokens.

Reglas de la clave:

- **Nunca** con `NEXT_PUBLIC_`, nunca en el código, en un commit, en Slack ni en capturas.
- Si se filtra, bórrala en Console (API keys) y crea otra.
- **Sin clave no pasa nada malo:** la app usa el **modo simulado** y Toqui responde un
  texto fijo. Puedes trabajar tu HU así y probar con clave solo al final.

## 2. Usa `preguntarAClaude` en tu HU

Siempre desde una **acción de servidor** (`actions.ts`) que primero valida el rol, como
cualquier otra acción del proyecto:

```ts
// src/features/dashboard/actions.ts
"use server";
import { requerirPanel } from "@/features/auth/sesion";
import { preguntarAClaude } from "@/features/ia/claude";
import type { MensajeIA, RespuestaIA } from "@/features/ia/reglas";
import { obtenerResumenDelDia } from "./resumen"; // consulta FIJA a la base (tu capa de datos)

// Instrucciones fijas: no metas aquí la fecha ni datos que cambian (así quedan en caché).
const INSTRUCCIONES = `Eres Toqui, asistente del panel de administración de AlToque.
Responde en español simple, en 3 frases como máximo.
Usa SOLO los datos que te doy; si no están, di que no lo sabes. No inventes cifras.`;

export async function preguntarToquiAdmin(mensajes: MensajeIA[]): Promise<RespuestaIA> {
  const sesion = await requerirPanel("admin");
  const resumen = await obtenerResumenDelDia(sesion.restauranteId); // la base calcula los números
  const ultimo = mensajes.at(-1);
  if (!ultimo) return { ok: false, motivo: "Escribe una pregunta." };

  return preguntarAClaude({
    instrucciones: INSTRUCCIONES,
    // Los datos van junto a la última pregunta (no en las instrucciones).
    mensajes: [
      ...mensajes.slice(0, -1),
      { rol: "usuario", texto: `Datos de hoy (calculados por la base): ${JSON.stringify(resumen)}\n\nPregunta: ${ultimo.texto}` },
    ],
    maxTokens: 300,
    uso: { restauranteId: sesion.restauranteId, usuarioId: sesion.usuario.id, funcion: "toqui-admin" },
  });
}
```

Qué devuelve (nunca lanza errores):

- `{ ok: true, texto, tokens, simulada }`: muestra `texto`.
- `{ ok: false, motivo }`: muestra `motivo` tal cual. Es un mensaje listo para la pantalla:
  - «IA no disponible por ahora»: error de la API, timeout, sin internet, clave mala.
  - «Toqui descansa un rato, intenta más tarde»: se pasó el límite de uso.
  - «El texto es muy largo, resúmelo un poco.»: más de 12000 caracteres (instrucciones + mensajes).

Parámetros:

| Parámetro | Para qué |
|---|---|
| `instrucciones` | Rol y reglas fijas de tu HU. Van en caché (`cache_control`). |
| `mensajes` | `{ rol: "usuario" \| "asistente", texto }[]`. El **último siempre es del usuario**. |
| `maxTokens` | Tope de la respuesta (por defecto 1024, máximo 4096). Ponlo bajo: menos gasto. |
| `uso` | `restauranteId`, `usuarioId` (null para el cliente sin cuenta) y `funcion` (código corto de tu HU, ej. `resumen-resenas`). |
| `esfuerzo` | `"low"` por defecto. Sube a `"medium"` solo si la respuesta sale floja. |
| `formato` | Opcional (US-156). `{ esquema }`: Claude responde **siempre** un JSON con ese esquema (salida estructurada). `texto` trae el JSON: haz `JSON.parse` y valida cada campo en el servidor. |
| `respuestaSimulada` | Opcional (US-156). Lo que devuelve el modo simulado para tu HU (por ejemplo, un JSON de prueba), para que tu E2E tenga datos. |

Ya lo hace la función por ti:

- Quita **correos y teléfonos** de lo que escribe el usuario (`quitarDatosPersonales`).
  Si mandas otro texto (reseña, texto leído de una captura), pásalo tú también por
  `quitarDatosPersonales` antes de ponerlo en `mensajes` o `instrucciones`.
- Revisa el **límite de uso** antes de llamar.
- Registra en el log del servidor solo el tipo de resultado, el modelo y los tokens.

Reglas del esquema de `formato`: todo objeto con `additionalProperties: false` y todos sus campos en `required`;
sin `minimum`, `maximum`, `minLength` ni `maxLength` (la API no los acepta: esos rangos se validan en tu código).
Para "puede faltar" usa `anyOf: [{ type: "string" }, { type: "null" }]`. Ejemplo real: `src/features/ia/autocompletar-producto/reglas.ts`.

No hagas (Haiku 5.5 responde error 400): `temperature`, `top_p`, `top_k`, "prefill" (que
el último mensaje sea del asistente) ni `thinking` con `budget_tokens`.

## 3. Usa el componente Toqui

Toqui no llama a Claude solo: le pasas tu acción de servidor en `responder`.

```tsx
// En una pantalla de tu HU (componente de servidor o cliente)
import { Toqui } from "@/components/toqui";
import { preguntarToquiAdmin } from "@/features/dashboard/actions";

<Toqui
  responder={preguntarToquiAdmin}
  saludo="¡Hola! Soy Toqui. Pregúntame por tus ventas."
  sugerencias={["¿Qué vendí más hoy?", "¿Cómo voy contra ayer?"]}
  descripcion="Asistente del panel de administración"
  clavePosicion="altoque:toqui-posicion:admin"
/>
```

Ya incluye: personaje animado, arrastrar (más de 5 px es arrastre; menos es toque), recuerda
la posición en el navegador, globo de saludo, chat con preguntas sugeridas, `aria-label`,
Escape para cerrar, «reducir movimiento» y celular de 360 px (se asoma desde el borde).
Usa una `clavePosicion` distinta por rol. Solo manda a la IA los últimos 10 mensajes.

Opcional (US-152): `plegable={{ clave: "altoque:toqui-plegado:<rol>" }}` pliega las guías de arriba
(«📋 Guías») y las preguntas sugeridas («💡 Preguntas sugeridas»). Están desplegadas hasta la primera
pregunta y luego plegadas; tocar una pregunta sugerida la envía y pliega su fila; la elección de la
persona se recuerda en el navegador. Hoy solo lo usa el admin; sin la opción, Toqui se ve como siempre.

## 4. Reglas de la IA en AlToque

1. **La IA propone y la persona confirma.** Nada se guarda ni se cobra solo porque lo dijo
   la IA (ej. alérgenos sugeridos, Yape verificado: siempre un botón de confirmar).
2. **Sin datos personales.** Nada de nombres, correos, teléfonos ni DNI del cliente. Usa
   `quitarDatosPersonales` en todo texto libre.
3. **Consultas fijas a la base.** Tu capa de datos hace consultas escritas por ti. **Nunca**
   SQL generado por la IA.
4. **La base calcula los números; Claude solo los explica.** Sumas, promedios y totales
   salen de la base. A Claude le pides explicarlos en palabras simples.
5. **Modo simulado en pruebas.** CI, `npm test` y E2E nunca llaman a Claude (`IA_SIMULADA=1`
   o sin clave). Para probar tu HU en pruebas, revisa que se maneje el `RESPUESTA_SIMULADA`.

## 5. Límite de uso (protege el saldo de US$ 10)

En `src/features/ia/reglas.ts` (fáciles de cambiar):

- `LIMITE_POR_USUARIO_HORA = 30` consultas por usuario por hora.
- `LIMITE_POR_RESTAURANTE_DIA = 300` consultas por restaurante por día (hora de Lima).

Se cuentan en la tabla `ai_usage` (restaurante, usuario, fecha, HU y tokens; **nunca** el
texto). Dueño y admin pueden ver el consumo de su restaurante. La función
`reservar_consulta_ia` revisa y anota en un solo paso. Si la base no responde, no se llama
a Claude (mejor sin IA que sin control del saldo). El cliente sin cuenta (`usuarioId: null`)
solo cuenta para el límite del restaurante.

> La migración `20261127120000_us151_uso_ia.sql` la aplica Alexander (dry-run y db push).
> Mientras no esté aplicada, con clave real la función responde «IA no disponible por ahora».

## 6. Costos aproximados (Claude Haiku 5.5)

| | Precio por millón de tokens |
|---|---|
| Entrada | US$ 0.10 |
| Salida | US$ 0.50 |
| Entrada leída de caché | ~US$ 0.01 |

(Precios para preguntas de hasta 100 mil tokens; confirma en la página de precios de Anthropic.)

- 1 token ≈ 3/4 de palabra en inglés; en español, algo menos.
- Una consulta típica (1 500 tokens de entrada + 300 de salida) cuesta ≈ **US$ 0.0003**.
  Con US$ 10 alcanzan unas **30 000 consultas**.
- El tope de 300 consultas por restaurante al día cuesta como máximo ≈ US$ 0.10 diarios.
- El caché solo funciona si las instrucciones tienen al menos ~512 tokens y no cambian
  (dura 5 minutos). Si son cortas no da error: simplemente no se cachean.
- El "pensamiento" interno del modelo también cuenta como salida; con `esfuerzo: "low"`
  casi no piensa.

**Dónde ver el consumo:** Claude Console → **Gastos y uso → Uso de la API** (por clave y por
día). Por restaurante: tabla `ai_usage`.

## 7. Base vectorial (US-153): opiniones y manual

Toqui del admin también responde **qué opinan los clientes** y **cómo se usa AlToque**, buscando por
significado («demora» encuentra «esperé 40 minutos»). Es un chatbot con base vectorial (RAG):

1. **Indexar:** cada comentario de `order_ratings` (sin correos, teléfonos ni nombres) y cada sección
   de `docs/manual/*.md` se convierte en un vector de 384 números con el modelo **gte-small** de
   Supabase (Edge Function `supabase/functions/embeber`) y se guarda en `ai_fragments` (pgvector).
2. **Preguntar:** la pregunta del dueño también se convierte en vector.
3. **Buscar:** `buscar_fragmentos_ia` devuelve los fragmentos más parecidos (coseno, índice HNSW),
   **solo del restaurante** del dueño (el manual es común).
4. **Responder:** Claude agrupa las opiniones por tema (o da los pasos del manual) usando SOLO esos
   fragmentos. Si no hay parecidos: «Aún no tengo comentarios sobre eso» / «No encuentro eso en el manual».

| Qué | Dónde |
|---|---|
| ¿Opiniones, manual o métricas? (sin IA) | `src/features/ia/vectorial/reglas.ts` → `elegirFuente` |
| Vectores (Edge Function, timeout 10 s, simulada en pruebas) | `src/features/ia/vectorial/embeber.ts` |
| Guardar y buscar fragmentos (funciones fijas) | `src/features/ia/vectorial/fragmentos.ts` |
| Tabla, RLS y funciones | `supabase/migrations/20261128120000_us153_base_vectorial.sql` |
| Cargar el manual | `npm run ia:indexar-manual -- --dry-run` (cuenta) / `npm run ia:indexar-manual` |

- Los comentarios nuevos se indexan solos antes de cada pregunta de opiniones (máximo 50 por vez).
- Si cambias el manual, vuelve a correr `npm run ia:indexar-manual` (borra las secciones que ya no existen).
- gte-small está entrenado sobre todo en inglés: con textos en español funciona, pero con menos
  precisión (todo sale «parecido», entre 0.79 y 0.85). Por eso el manual usa un mínimo de 0.84, solo las
  secciones cercanas a la mejor y máximo 3 (`filtrarFragmentos` en `vectorial/reglas.ts`, calibrado con
  la prueba real); las opiniones, mínimo 0.70 y hasta 12.

**Despliegue (lo hace Alexander):** `npx supabase functions deploy embeber --no-verify-jwt --project-ref <ref>`
y `npx supabase secrets set EMBEBER_SECRETO=<32+ caracteres> --project-ref <ref>`. El mismo
`EMBEBER_SECRETO` va en `.env.local` y en Vercel (solo servidor, nunca `NEXT_PUBLIC_`).

## 8. Tutoriales de Toqui (US-154)

Toqui guía paso a paso **en la pantalla real**: oscurece todo, resalta un elemento y avanza cuando la
persona lo toca o lo completa. Los pasos están **escritos en código**: Toqui nunca inventa botones y
Claude solo elige **qué tutorial** se pide (un id de una lista fija o «ninguno»).

| Qué | Dónde |
|---|---|
| Motor (sirve para cualquier panel, no sabe del admin) | `src/components/toqui/tutorial/` (`tour.tsx`, `guia.tsx`, `logica.ts`, `tipos.ts`) |
| Tutoriales, «Primeros pasos» y lupa del admin | `src/features/ia/tutoriales-admin/` (`tutoriales.ts`, `ayudas.ts`) |
| Claude elige el tutorial (salida estructurada, enum) | `src/features/ia/elegir-tutorial.ts` → `elegirTutorialConClaude` |
| Pruebas | `tests/unit/tutoriales-toqui.test.ts`, `tests/unit/tutoriales-data-tour.test.ts`, `tests/e2e/tutoriales-toqui.spec.ts` |

Cómo elige: 1) palabras clave (gratis, en el navegador); 2) si la pregunta es «¿cómo hago…?» y no hubo
coincidencia, Claude devuelve un id de la lista o «ninguno» (un id inventado cuenta como «ninguno»);
3) con «ninguno» sigue el flujo normal (métricas, opiniones o manual).

### Cómo agregar un tutorial

1. **Marca los elementos** de la pantalla con `data-tour` (nunca uses clases ni textos: cambian con el diseño):

   ```tsx
   <Boton data-tour="nuevo-combo">Nuevo combo</Boton>
   <input name="precio" data-tour="precio-combo" />
   ```

2. **Escribe los pasos** en la lista de tu panel (admin: `src/features/ia/tutoriales-admin/tutoriales.ts`):

   ```ts
   {
     id: "crear-combo", grupo: "Productos", nombre: "Crear un combo", ruta: "/admin/productos",
     claves: [["crear", "combo"], ["nuevo", "combo"]], // palabras sin tildes; gana el grupo más largo
     // Para Claude: qué logra y cómo lo pediría alguien con sus palabras (va en las instrucciones fijas).
     descripcion: "Arma un combo de varios platos a un precio. Ej.: «menú del día», «plato + bebida a precio especial».",
     pasos: [
       { objetivo: "nuevo-combo", texto: "Toca «Nuevo combo».", avanza: { tipo: "tocar" } },
       { objetivo: "precio-combo", texto: "Pon el precio del combo.", avanza: { tipo: "completar" } },
     ],
     final: "¡Listo! Tu combo ya está en la carta",
   },
   ```

3. Corre `npm test`: `tutoriales-data-tour.test.ts` falla si un `objetivo` no existe en el código.

Cómo avanza un paso (`avanza.tipo`): `tocar` (si es el botón que envía un formulario, solo cuando está
completo), `completar` (todos sus campos con un valor válido), `cambiar`, `aparece` (se ve otro elemento,
por ejemplo una ficha que se abre) o `siguiente` (botón «Siguiente»). Opciones del paso:

- `ruta`: si el paso vive en otra pantalla, Toqui lleva ahí primero. Acepta partes variables
  (`"/admin/cuentas/[tipo]/[id]"`); a esas no se puede llevar, así que el paso anterior debe abrirla.
- `siFalta`: qué decir si el elemento no aparece en 6 s (Toqui avisa y cierra el tutorial sin romper nada).
- `opcional: true`: si el elemento no está y el del paso siguiente sí, se salta solo.

Para usar el motor en **otro panel** (por ejemplo, el cliente en US-161), arma tu propia lista y pásala a Toqui:

```tsx
<Toqui responder={miAccion} guia={{
  clave: "altoque:guia:cliente",          // dónde se guarda lo visto y el avance (uno por panel)
  tutoriales: TUTORIALES_CLIENTE,
  primerosPasos: [],                       // opcional
  ayudas: AYUDAS_CLIENTE,                  // opcional: lupa «¿Qué es esto?» (data-ayuda="…")
  bienvenida: { tutorial: "bienvenida-cliente", pregunta: "¿Te muestro cómo pedir?" }, // opcional
}} />
```

En tu acción de servidor, si quieres que Claude elija el tutorial: `elegirTutorialConClaude(pregunta,
TUTORIALES_CLIENTE, uso)` y devuelve `{ ok: true, texto, tutorial: id }`; Toqui muestra «Guíame / Solo explícame».

Accesibilidad incluida: Escape sale, el foco va al globo en cada paso, el texto del paso se anuncia
(`aria-live`), sin animaciones ni confeti con «reducir movimiento» y, a 360 px, el globo no tapa el
elemento resaltado. Lo visto se guarda en `localStorage` con try/catch: si falla, todo sigue funcionando.

## 8b. Resumen de IA del Dashboard (US-155)

- **La base calcula, Claude explica.** `obtenerDashboard` (`src/features/dashboard/dashboard.ts`) saca todos
  los números del período con las mismas consultas del panel en vivo y de Reportes. `datosParaResumen`
  (`src/features/ia/resumen-dashboard/logica.ts`) los deja en un JSON chico: montos, conteos y nombres de
  platos, sin clientes ni personal. Lo que falta no se manda, así Claude no lo menciona.
- **Instrucciones fijas** en `instrucciones.ts` (en caché de Anthropic); los números van en el mensaje.
  Esfuerzo `low`, **sin razonamiento interno** (`pensar: false` → `thinking: { type: "disabled" }`) y
  `maxTokens` 400 (el texto pide máx. 80 palabras), función `resumen-dashboard` (cuenta para el límite de uso).
- **Respuesta cortada:** si Claude llega al tope (`stop_reason: "max_tokens"`), `preguntarAClaude` registra
  `"cortado"` con los tokens y devuelve «no disponible»: nunca se muestra ni se guarda media frase (vale para
  todas las HU).
- **Se guarda en el servidor** con `unstable_cache` (sin migración). La clave es solo restaurante + período
  (los números van en el cierre de la función): en «Hoy» Claude se llama como mucho una vez cada 30 minutos
  aunque la pantalla se refresque cada 20 s; un período cerrado (7 días, 30 días, fechas pasadas) se guarda
  una vez. En Vercel esa caché se comparte entre instancias y sobrevive a los deploys.
- **«Actualizar resumen»** borra solo esa entrada (`updateTag` con la etiqueta
  `resumen-dashboard:<restaurante>:<período>`).
- **Sin ventas no se llama a Claude.** Si Claude falla o está en su límite, el Dashboard se ve igual
  («Resumen no disponible por ahora») y se espera un minuto antes de reintentar.
- Con `IA_SIMULADA=1` devuelve un texto fijo («Resumen simulado…»).

## 9. Pruebas

- `tests/unit/ia-base.test.ts`: respuesta correcta, errores de la API, timeout, límite,
  modo simulado, que CI no tenga la clave y `quitarDatosPersonales`.
- `tests/unit/toqui-componente.test.ts`: conversación que se manda a la IA y que el
  componente no llame a Claude.
- En tus pruebas, simula el SDK como en `ia-base.test.ts` o usa el modo simulado. Nunca
  pongas una clave real en una prueba.

## 10. Verificador de captura de Yape (US-166)

Al cobrar con Yape en caja, la persona sube la captura del cliente (JPG, PNG o WebP de hasta 4 MB),
la **recorta** (solo monto, destinatario, fecha y n.º de operación; sin nombre ni celular del
cliente) y Claude **lee** esos datos. La comparación es **sin IA** y la persona siempre confirma con
su botón de siempre («Registrar Yape»: el pago queda «Por verificar»). La imagen no se guarda en la
base ni en storage y no aparece en ningún log (`console`, errores ni `ai_usage`).

| Qué | Dónde |
|---|---|
| Imagen opcional en la puerta común | `preguntarAClaude({ ..., imagen: { tipo, base64 } })`: png, jpg o webp de hasta 4 MB (`TIPOS_IMAGEN`, `MAX_BYTES_IMAGEN` e `imagenValida` en `reglas.ts`). Bloque `image` con `source: { type: "base64", media_type, data }` antes del texto del último mensaje, como indica la guía oficial de visión (la API acepta hasta 10 MB en base64 y 8000×8000 px). No cuenta en `MAX_CARACTERES`; el servidor revisa tipo, tamaño y que el contenido sea de ese tipo. Sin `imagen`, nada cambia. |
| Componente reutilizable | `import { VerificadorYape } from "@/features/ia/verificar-yape"` con `objetivo={{ modo: "COBRO", cuenta }}` (caja), `{{ modo: "PAGO", pagoId }}` (Yape «Por verificar», OWNER o ADMIN) o `{{ modo: "CAPTURA", capturaId }}` (captura que subió el cliente, CASHIER, OWNER o ADMIN) y `botonConfirmar` |
| Captura del cliente (US-102) | «🔍 Verificar con IA» en cada captura pendiente de caja y en Cuentas del admin. `cargarCapturaClienteAction` valida rol, restaurante de la sesión, PENDING, sin eliminar y menos de 24 h (`estadoCapturaCliente`), la descarga del bucket privado en el servidor y la manda en base64 al recortador (una URL firmada de otro dominio bloquearía el canvas). El recorte sigue siendo obligatorio: **la imagen completa nunca va a la IA**. El monto esperado es `expected_amount` de la base; «Posible duplicado» también si US-102 marcó la imagen como repetida. Se confirma con «Llegó completo» / «No llegó», como siempre (en caja). |
| Esquema, instrucciones y comparación (sin IA) | `src/features/ia/verificar-yape/reglas.ts` → `leerRespuesta`, `coincideDestinatario`, `compararCaptura` |
| Acción de servidor (rol y restaurante de la sesión; cuenta o pago de ese restaurante) | `src/features/ia/verificar-yape/actions.ts` → `verificarCapturaYapeAction` |
| Saldo, Yape pendiente, n.º repetido (`payments.reference`) y titular (`restaurants.wallet_holder_name`) | `src/features/ia/verificar-yape/datos.ts` (consultas fijas) |
| Recorte con canvas y pointer events (dedo, mouse y flechas) | `recortar-captura.tsx` + `recorte-logica.ts` |
| Pruebas | `tests/unit/verificar-yape-*.test.ts`, `tests/e2e/verificar-yape.spec.ts` |

Salida estructurada: `{ monto, numeroOperacion, destinatario, fecha, legible }`. Resultado en pantalla:

- 🟢 **Coincide**: monto igual al esperado (saldo de la cuenta o monto del Yape registrado), fecha
  de hoy (hora de Lima), destinatario igual al titular guardado y n.º de operación nuevo.
- 🔴 **No coincide: <motivo>**: «el monto no coincide (captura S/ 25.00, cuenta S/ 30.00)», «la fecha
  no es de hoy (captura 28/11/2026)», «el destinatario no coincide (…)» o «no se ve el monto».
- 🟠 **Posible duplicado**: el n.º de operación ya está en otro pago Yape del restaurante (los
  rechazados no cuentan). Gana sobre «No coincide» y suma los demás motivos.
- **No se pudo leer** (aviso aparte, no es un estado): captura ilegible o IA caída (sin clave real,
  límite o error). Los campos quedan vacíos para escribirlos a mano, como antes.

El destinatario se compara sin tildes ni mayúsculas y acepta nombres cortados («Juan P.» = «Juan
Pérez López»). Si el restaurante no tiene titular guardado, se muestra «Destinatario en la captura:
…, verifica que sea el Yape del negocio» y no cambia el estado.

Reglas: esfuerzo `"low"`, `pensar: false` (sin razonamiento interno: todo el tope queda para el JSON), `maxTokens: 400`, código de uso `verificar-yape`. Lo que dice Claude se
valida campo por campo; un n.º de operación que parece celular o correo se descarta y al destinatario
se le quitan números. En modo simulado la «lectura» es perfecta (monto esperado, hoy, el titular y un
n.º de 8 dígitos que sale de la imagen): así el E2E prueba «Coincide» y, verificando otra vez la misma
captura ya registrada, «Posible duplicado».

**N.º de operación único por restaurante (migración `20261129120000_us166_numero_operacion_yape.sql`).**
En la captura del cliente, el campo «N.º de operación» viene prellenado con lo que leyó la IA y la caja
lo puede corregir; se manda al confirmar («Llegó completo» o monto parcial), no con «No llegó».
`verificar_pago_captura` recibe `p_numero_operacion` (solo dígitos, 6 a 12) y lo guarda en
`payments.reference`. Un trigger en `payments` rechaza con `OPERACION_DUPLICADA` un Yape cuyo n.º
(sin espacios ni guiones) ya está en otro Yape del restaurante que no esté rechazado; vale para el Yape
a mano y para la captura. Mensaje: «Ese n.º de operación ya se usó en otro pago de este restaurante.
Revisa la captura». **La aplica Alexander (dry-run y db push) antes del merge.**

El recorte se envía como webp (o jpeg) de hasta 900 KB y 1600 px por lado, por debajo del límite
de 1 MB de las acciones de servidor: no hizo falta cambiar `next.config.ts`.

## 11. Cuadre de caja con Toqui (US-167)

En `/caja`, debajo de «Cuentas por cobrar o cerrar», la sección **«Cuadre del día»** muestra lo que
calcula la **base** (nunca la IA), en hora de Lima y solo con pagos confirmados:

- **Efectivo del día**: pagos en efectivo confirmados hoy (lo cobrado: recibido − vuelto).
- **Fondo inicial (sencillo)**: opcional; con lo que abrió la caja. Vacío = 0. No se guarda.
- **Esperado en el cajón** = fondo inicial + efectivo del día.
- **Efectivo contado**: lo que la caja cuenta y escribe (no se guarda). Contado y fondo se validan en
  el servidor (número ≥ 0, máx. 2 decimales) y dan la **diferencia** = contado − (fondo + efectivo del
  día): ✓ cuadra (verde), ✕ falta dinero (rojo) o ! sobra dinero (naranja), con el monto. Sin
  efectivo contado no hay diferencia.
- **Yape y tarjeta** confirmados hoy, y **qué revisar**: cuentas con saldo, Yapes por verificar,
  cerradas hoy con excepción, pagos rechazados hoy y devoluciones hechas hoy (no se sabe si fueron
  en efectivo: por eso no se restan del esperado).

**«Explicar con Toqui»**: Claude explica esos números y sugiere qué revisar («Revisa la cuenta de la
Mesa 3»). Solo recibe totales y referencias de cuentas («Mesa 3», «Para llevar N.º 5 · 29/11»), sin
nombres, correos ni teléfonos. Después de la respuesta, `cifrasInventadas` revisa que **cada número**
del texto esté en los datos enviados; si no, se muestra un mensaje genérico. Si la IA falla, el
cuadre se ve igual y solo no aparece la explicación.

| Qué | Dónde |
|---|---|
| Cálculo (función pura) | `src/features/cuadre-caja/cuadre-logica.ts` → `armarCuadre`, `leerEfectivoContado`, `calcularDiferencia` |
| Consultas fijas (solo lectura) | `src/features/cuadre-caja/cuadre.ts` → `obtenerCuadreDia` |
| Datos para Toqui y chequeo de cifras | `src/features/cuadre-caja/toqui-logica.ts` → `datosParaToqui`, `cifrasInventadas` |
| Acciones (CASHIER, ADMIN y OWNER; restaurante de la sesión) | `src/features/cuadre-caja/actions.ts` |
| Componente reutilizable | `src/features/cuadre-caja/cuadre-dia.tsx` → `CuadreDelDia` |
| Pruebas | `tests/unit/cuadre-caja-*.test.ts`, `tests/e2e/cuadre-caja.spec.ts` |

Reglas: esfuerzo `"low"`, `pensar: false` (sin razonamiento interno), `maxTokens: 400`, código de uso
`cuadre-caja`. A Toqui también van `fondoInicial`, `efectivoDelDia` y `efectivoEsperadoEnCajon`, así el
chequeo de cifras los acepta. Sin migración.
