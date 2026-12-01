# US-155: Dashboard único con resumen de IA: validación

Fecha: 29/11/2026 (hora de Lima). Todo se probó contra **Supabase local** (Docker). En la base compartida no
se escribió nada. **Sin migraciones.**

## Qué cambió

| Antes | Ahora |
|---|---|
| «Panel administrador» (solo hoy) + «Ver reportes» (pantalla aparte con 4 pestañas) | Una sola pantalla **Dashboard** sin pestañas internas |
| Hoy vs. ayer; Reportes con «Desde/Hasta» | Período en la URL: **Hoy** (en vivo, se refresca cada 20 s) · **7 días** · **30 días** · **Elegir fechas** (máx. 90 días), hora de Lima |
| — | **5 indicadores con ▲▼** frente al período anterior del mismo largo (tiempo de cocina: bajar es verde; sin datos: «Sin comparación») |
| Ventas por hora (solo hoy) | Ventas por hora (Hoy) o por día, con el **pico resaltado y etiquetado** y resumen en texto para lectores de pantalla |
| Top 5 | Top 5 **y los 5 menos vendidos** (solo productos activos, incluye 0 u.) |
| — | **Resumen de IA** arriba, con «Pregúntale a Toqui» y «Actualizar resumen» |
| «Platos para preparar mañana» en el panel | Quitado del Dashboard (la sugerencia está en Productos) |

7 y 30 días son **días completos que terminan ayer**: así sus números (y su resumen) no cambian durante el día.

## Qué pasó con cada sección de Reportes y del Resumen (aprobado por Alexander)

| Sección | Dónde quedó |
|---|---|
| Ventas, ticket, métodos de pago | Indicadores y tarjeta «Métodos de pago» |
| Productos más vendidos | «Top 5 más vendidos» |
| Mapa de calor | Plegado «Mapa de calor» (se carga al abrirlo) |
| Cocina: tiempos por etapa, por plato, por día y por franja | Plegado «Tiempos de cocina por etapa» (con el período elegido) |
| Actividad y tiempos (Resumen) | Plegado «Actividad y tiempos de hoy» (solo en Hoy) |
| «Cómo se calculan…» | Plegado «¿Cómo se calculan?» |
| Pedidos por estado | **Quitado** (Pedidos ya cuenta por estado con sus chips) |
| Indicador «Cuentas pagadas» | **Quitado** (se usa para el ticket y sigue en el CSV) |
| «Platos para preparar mañana» | **Quitado** del Dashboard (queda en Productos) |
| Descargar CSV | Se mantiene (solo el dueño), con el período elegido |

## Resumen de IA y cómo se guarda

- La base calcula los números (`obtenerDashboard`, mismas consultas del panel en vivo y de Reportes: solo pagos
  confirmados, sin pedidos de prueba ni importes de cancelados). Claude solo los explica en 3 o 4 frases con una
  sugerencia. Instrucciones fijas en `src/features/ia/resumen-dashboard/instrucciones.ts` (caché de Anthropic);
  los números van en el mensaje. Sin datos personales.
- **Caché:** `unstable_cache` con clave **restaurante + período** y etiqueta
  `resumen-dashboard:<restaurante>:<período>`. Los números van en el cierre de la función (no en la clave): en Hoy
  Claude se llama como mucho una vez cada 30 minutos aunque la pantalla se refresque cada 20 s; los períodos
  cerrados se guardan una vez. Sin migración. «Actualizar resumen» borra solo esa entrada (`updateTag`).
- Comprobado con el registro del servidor: 2 recargas → 0 llamadas nuevas; «Actualizar resumen» → 1 llamada;
  recarga siguiente → 0.
- Sin ventas confirmadas no se llama a Claude. Si Claude falla o está en su límite: «Resumen no disponible por
  ahora» y el resto del Dashboard igual (se espera 1 minuto antes de reintentar).

### Pruebas reales con Claude (servidor y Supabase locales con ventas demo; cada fila = 1 llamada)

| # | Período | Configuración | Resultado | Tokens (entrada / salida) |
|---|---|---|---|---|
| 1 | 7 días | con razonamiento, tope 300 | OK | 1177 / 165 |
| 2 | Hoy | con razonamiento, tope 300 | Sin texto: el razonamiento interno agotó el tope; la pantalla mostró «Resumen no disponible por ahora» | 1104 / 300 |
| 3 | Hoy | con razonamiento, tope 600 | Texto cortado a media frase (el razonamiento usó ~450 tokens) | 1102 / 600 |
| 4 | Hoy | **sin razonamiento (`pensar: false`), tope 400** | **OK, texto completo** | **1098 / 184** |

Texto real de 7 días (#1): «Este período tus ventas subieron 25% frente a los 7 días previos, con S/ 6160.00 vendidos
en 59 pedidos. El día pico fue el mar 24 nov, con S/ 1251.00. Lo que más se vendió fue el Pollo a la brasa, con 39
unidades, y lo que menos, las Papas fritas familiares, con 10. Te sugiero ofrecer las Papas fritas familiares como
combo con el pollo para impulsar su venta.»

Texto real de Hoy (#4): «Hoy llevas S/ 1032.00 en ventas con 9 pedidos y un ticket promedio de S/ 114.67, aunque ayer
no tuviste ventas registradas para comparar. Tu hora pico fue de 1:00 a 2:00 con S/ 667.00. Lo que más se vende es el
Cuarto de pollo, y lo que menos, la Ensalada fresca. Sugerencia: refuerza la cocina entre 1:00 y 2:00 y ofrece la
ensalada como plato del día para moverla.»

Arreglos (pedidos por Alexander):
- `preguntarAClaude` tiene la opción `pensar?: boolean`; con `false` manda `thinking: { type: "disabled" }`. Solo la
  usa el resumen del Dashboard (con `maxTokens` 400). Toqui y las demás HU no cambian.
- Si Claude llega al tope (`stop_reason: "max_tokens"`), `preguntarAClaude` registra `"cortado"` con los tokens y
  devuelve «no disponible»: el texto a medias no se muestra ni se guarda. Pruebas en `tests/unit/ia-base.test.ts`
  (respuesta simulada con `end_turn` y con `max_tokens`).

## Rendimiento al cambiar de período (arreglo posterior)

Medido con `next build` + `next start` y Supabase local con **2394 pedidos demo** de la Pollería (61 días,
~39 por día; 4788 líneas, 7182 cambios de estado). Tiempo de navegación en el navegador, desde el toque
hasta ver los datos (3 rondas).

| Período | Antes | Después (1.ª vez) | Después (siguientes) |
|---|---|---|---|
| Hoy | 0,7–1,0 s | 0,8 s | 0,7–0,8 s (sigue en vivo, sin guardar) |
| 7 días | 1,1–1,7 s | 0,5 s | **0,2–0,26 s** |
| 30 días | 2,1–3,0 s | 0,9 s | **0,15–0,25 s** |

Tiempo de cada consulta de `obtenerDashboard` antes del arreglo (servidor, con la sesión, ronda 2):

| Consulta | Hoy | 7 días | 30 días |
|---|---|---|---|
| Pedidos de prueba (antes de todo, en serie) | 440–680 ms | 530–780 ms | 480–730 ms |
| **Tiempo de cocina** (actual y anterior) | 90–125 ms | 280–500 ms | **1440–1900 ms** |
| Platos (más y menos vendidos) | 55–80 ms | 70–76 ms | 460–550 ms |
| Ventas (actual y anterior) | 60–90 ms | 75–105 ms | 295–410 ms |
| Pedidos, satisfacción, productos, mesas, alertas | < 150 ms | < 40 ms | < 165 ms |
| **Total en el servidor** | 550–780 ms | 840–1280 ms | 1960–2630 ms |

**Lo que más pesa:** en 30 días, el **tiempo de cocina** (lee miles de cambios de estado y pedidos en lotes
de 100, uno tras otro); en todos los períodos, la **búsqueda de pedidos de prueba** (corre antes que todo lo
demás y recorre todo el historial). Gran parte es la RLS fila por fila: las mismas consultas con el cliente del
servidor tardan mucho menos (pedidos de prueba 25–60 ms en vez de 450–700 ms; cocina 30 días ~600 ms en vez de
~1400 ms).

Qué se hizo (sin migración):

1. **Respuesta inmediata:** al tocar, el botón se marca al instante, el texto bajo el selector dice «Cargando…»
   (`role="status"`) y el contenido se atenúa con `aria-busy` sin cambiar de tamaño (transición con
   `useTransition` + `router.push`, `src/features/dashboard/vista/zona-periodo.tsx`).
2. **Datos guardados de períodos cerrados:** `obtenerDashboardGuardado` con `"use cache: remote"`,
   `cacheLife("hours")` y `cacheTag("dashboard:<restaurante>")`; clave restaurante + tipo + rango
   (`claveDashboard`). Hoy y las fechas que incluyen hoy siguen en vivo. Cancelar un pedido o marcar una
   devolución borra la etiqueta (`estado-actions.ts`, `devoluciones-actions.ts`).
   - **`remote` y no `use cache`:** en Vercel cada instancia tiene su propia memoria (casi nunca acertaría) y
     borrar la etiqueta solo afectaría a la instancia que atendió la cancelación. El almacenamiento remoto se
     comparte entre instancias. Según la guía de Next, el proveedor lo da solo (no hay que configurar nada en
     `next.config.ts`); en local o en servidor propio, sin `cacheHandlers`, queda en memoria. Las mediciones
     de arriba son con `next start` (una sola instancia).
   - La caché no puede leer cookies: usa el cliente del servidor con el restaurante que valida `requerirPanel`.
   - La **satisfacción no entra en la caché**: `order_ratings` solo la leen usuarios con sesión (US-093). Se
     calcula en vivo (consulta chica), con la lista de pedidos de prueba guardada aparte.
   - Si una sección falla, no se guarda (el Dashboard se calcula en vivo).

## Rutas que redirigen (servidor, 307)

- `/admin/reportes` → `/admin` (los parámetros pasan solos: `/admin/reportes?desde=…&hasta=…` → `/admin?desde=…&hasta=…`).
- Siguen las de US-157: `/admin/stock` → `/admin/productos`, `/admin/para-llevar` → Mesas y QR (mostrador).

## Pruebas automáticas

| Prueba | Resultado |
|---|---|
| `npx eslint` (archivos cambiados) | sin errores |
| `npm run typecheck` | sin errores |
| `npm test` | 123 archivos, todas OK (incluye 23 en `tests/unit/us155-dashboard.test.ts` y 3 en `ia-base.test.ts`) |
| `npm run build` | compila |
| `npm run test:integracion` (Supabase local) | 27 archivos, 207 pruebas OK |
| E2E completo (IA_SIMULADA=1, Supabase local) | 46 OK, 1 omitida (boleta: sin Nubefact local) |

Pruebas nuevas:

- `tests/unit/us155-dashboard.test.ts`: ▲▼ y %, «sin comparación», tiempo de cocina al revés; período en hora de
  Lima (Hoy con corte, 7/30 días cerrados, fechas con máximo 90 días, sin pasar de hoy, de noche en Lima); pico
  del gráfico por hora y por día; top 5 y menos vendidos solo activos; alertas y mesas; mensaje para Claude (solo
  números, sin datos personales, lo que falta no va); clave de caché por restaurante y período (Hoy 30 min,
  cerrado sin vencimiento, los números no son parte de la clave); redirección de Reportes.
- `tests/e2e/us155-dashboard.spec.ts`: el dueño cambia Hoy → 7 días → fechas y ve indicadores y gráfico; el
  resumen aparece (simulado si hay ventas; si no, el aviso «sin ventas»); «Pregúntale a Toqui» abre el chat; el
  CSV del período se descarga (o avisa que no hubo ventas); más de 90 días avisa; `/admin/reportes` redirige y el
  admin no ve «Descargar CSV».
- `tests/unit/actividad.test.ts`: la consulta de pagos de «Actividad del día» nombra la relación con orders.

## Pruebas que cambiaron y por qué

| Prueba | Cambio | Por qué |
|---|---|---|
| `tests/e2e/accesos.spec.ts` | Admin y dueño ven el título «Dashboard» | El panel se llama «Dashboard» (antes «Panel administrador») |
| `tests/e2e/admin-5-pestanas.spec.ts` | Ya no toca «Ver reportes»; comprueba que no existe y que `/admin/reportes?desde&hasta` redirige con las fechas | Reportes se unió al Dashboard |
| `tests/unit/admin-5-pestanas.test.ts` | Sin enlace a Reportes; la lista de redirecciones incluye `/admin/reportes` y su página ya no existe | Ídem |
| `tests/unit/tarjeta-prediccion.test.ts` | Borrada con su componente | «Platos para preparar mañana» salió del Dashboard (aprobado) |
| `scripts/abrir-demo.mjs` | Título esperado «Dashboard» | Ídem que accesos |

## Arreglo aparte (commit `US-099: …`)

«Actividad del día» no mostraba los pagos: PostgREST respondía **PGRST201** porque `payments` tiene **dos
relaciones con `orders`** (`order_id` y `pedido_efectivo_id`, de US-150). La relación con `users` ya era explícita.
Ahora la consulta usa `orders!payments_order_id_fkey(order_number)`.

## Tutoriales, lupa y manual

- Lupa (`ayudas.ts`): período, resumen de IA, «Pregúntale a Toqui», los 5 indicadores, ▲▼, gráfico, más y menos
  vendidos, métodos de pago, alertas, mapa de calor y CSV. La prueba de data-tour/data-ayuda sigue pasando.
- Bienvenida: último paso en el Dashboard (`data-tour="pantalla-dashboard"`).
- `docs/manual/manual-admin.md`: sección «Dashboard y reportes» reescrita. **Después del merge, Alexander corre
  `npm run ia:indexar-manual`.**
- `docs/ia/README.md`: sección «8b. Resumen de IA del Dashboard».

## Capturas (360 px y escritorio, sin scroll horizontal)

`us155-hoy-*`, `us155-7-dias-*` y `us155-resumen-ia-*` (modo prueba). Las ventas de las capturas son **datos demo
solo en la base local** (pedidos «Demo US-155», Pollería), creados con un script y borrados después.

## Dashboard personalizable (mejora posterior)

Cada dueño o admin elige qué tarjetas ve y en qué orden; Toqui puede armarle el tablero.

- **«⚙ Personalizar»** junto al período: panel lateral en escritorio y hoja inferior a 360 px. Vistas rápidas
  (Completo, Ventas, Cocina, Clientes), casillas con etiqueta y botones ↑ ↓ con `aria-label` («Subir Ventas»).
  «Guardar» aplica y guarda (aviso «Guardado.» con `role="status"`); «Restablecer» vuelve a «Completo». Sin guardar,
  nada cambia.
- **Catálogo fijo** (`src/features/dashboard/tarjetas.ts`): 16 tarjetas con id estable. Las «solo Hoy» (alertas,
  mesas en vivo, actividad) no se ven en 7/30 días aunque estén marcadas (el panel lo dice). Las 5 cifras siguen en
  una fila compacta y las que quedan ocupan el espacio.
- **Más rápido:** `obtenerDashboard` solo hace las consultas de las tarjetas visibles (ventas, pedidos, cocina,
  satisfacción, platos, en vivo). Si «Resumen de IA» está oculto, no se llama a Claude. Con solo el mapa de calor no
  se hace ninguna consulta del Dashboard (ni la de pedidos de prueba).
- **Caché de períodos cerrados por grupo:** clave restaurante + rango + grupo de consultas (no depende de las tarjetas
  elegidas); todos los grupos con la misma etiqueta `etiquetaDashboard(restauranteId)`, así cancelar o devolver
  sigue limpiando todo.
- **Toqui arma el tablero:** palabras clave primero («muéstrame solo ventas y cocina», «quita el mapa de calor»,
  «arma mi dashboard para la cocina»); si no alcanzan, Claude con salida estructurada (solo ids del catálogo como
  `enum` y una frase), `pensar: false`, esfuerzo low, 200 tokens, solo ids y nombres de tarjetas. Toqui propone con
  «Aplicar» y «Cancelar»: nada cambia hasta «Aplicar» (que guarda igual que el panel y, si no está en el Dashboard,
  lleva allá). Si falla: «Puedes elegir tus tarjetas en ⚙ Personalizar».
- **Tutorial** «Personalizar mi dashboard» y lupa para «⚙ Personalizar» y las vistas rápidas. Si un tutorial busca
  una tarjeta oculta, Toqui avisa «Esta tarjeta está oculta: actívala en ⚙ Personalizar» en vez de trabarse.

**Migración** `20261130160000_us155_dashboard_preferencias.sql` (aditiva, NO aplicada en la base compartida): tabla
`dashboard_preferences` (user_id, restaurant_id, cards text[] en orden, updated_at), clave (user_id, restaurant_id),
check de forma (1 a 32 ids, sin repetidos, minúsculas) con `private.us155_tarjetas_validas` (ejecutable también por
`service_role`: el check corre con los permisos de quien guarda), `updated_at` lo pone la base, y RLS: cada usuario
solo lee y escribe SUS filas en un restaurante donde es OWNER o ADMIN activo. Sin fila = «Completo».

**Prueba real con Claude (una vez):** «arma mi dashboard para revisar rápido si la atención está fallando» → «Te
propongo: Alertas, Mesas en vivo, Tiempo de cocina, Tiempos de cocina por etapa, Satisfacción, Pedidos, Ventas,
Actividad y tiempos de hoy, Gráfico de ventas, Top 5 más vendidos. Prioriza alertas, mesas y tiempos de cocina para
detectar fallas de atención rápido.» → **1455 tokens de entrada, 109 de salida** (`toqui-tablero`).

| Prueba | Resultado |
|---|---|
| `tests/unit/dashboard-personalizable.test.ts` (catálogo, validación de ids, vistas, «solo Hoy», consultas por tarjeta, combinar grupos, palabras clave de Toqui, lectura de Claude, aviso de tarjeta oculta, tutorial) | 13 OK |
| `tests/unit/dashboard-consultas-visibles.test.ts` (qué consultas hace `obtenerDashboard` según las tarjetas) | 4 OK |
| `tests/rls/us155-preferencias.test.ts` (servicio inserta sin error; nadie lee ni cambia filas ajenas; mesero y otro restaurante no pueden guardar; listas mal formadas rechazadas) | 4 OK |
| `tests/e2e/us155-personalizable.spec.ts` (ocultar y ordenar → recargar; vista Cocina y «solo Hoy» en 7 días; Toqui «Aplicar» y «Cancelar»; «Aplicar» desde otra pantalla lleva al Dashboard) | 4 OK |
| `npm test` · integración local · E2E completo | 2269 · 230 · 61 OK (1 omitida: boleta) |

Pruebas que cambiaron: `tests/unit/us155-dashboard.test.ts` (la `key` del resumen ahora está en
`vista/tarjetas-dashboard.tsx`), `tests/unit/tutoriales-data-tour.test.ts` (el Dashboard `/admin` también cuenta como
pantalla del admin para el tutorial nuevo), `tests/unit/tutoriales-toqui.test.ts` y `tests/unit/admin-5-pestanas.test.ts`
(grupo de tutoriales «Dashboard»).

Capturas: `us155-personalizar-panel-*`, `us155-vista-cocina-*` y `us155-toqui-propuesta-*` (360 px y escritorio).
