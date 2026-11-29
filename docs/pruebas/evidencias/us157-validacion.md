# US-157: Panel admin simplificado a 5 pestañas: validación

Fecha: 29/11/2026 (hora de Lima). Todo se probó contra **Supabase local** (Docker): no se escribió nada en la
base compartida. Sin migraciones (la RLS de `receipts` ya deja leer al dueño y al admin de su restaurante).

## Qué cambió

| Antes | Ahora |
|---|---|
| Menú de 8: Resumen, Mesas y QR, Productos, Stock del día, Para llevar, Pedidos, Cuentas y pagos, Reportes | Menú de 5: **Dashboard · Mesas y QR · Productos · Pedidos · Cuentas y pagos** |
| Reportes en el menú | Botón «Ver reportes» en el Dashboard (hasta US-155) |
| `/admin/stock` (pantalla aparte) | Columna «Stock hoy», «Rellenar stock con predicción» y «Guardar stock» en la tabla de Productos |
| `/admin/para-llevar` (pantalla aparte) | Mesas y QR → Mostrador → ficha → «Más opciones» (QR del mostrador + datos obligatorios) |
| Productos por tarjetas de categoría | Tabla compacta con filtro de categoría y búsqueda; «+ Nuevo producto» y «Editar» en panel lateral |
| Pedidos: últimos 30 en tarjetas | Lista compacta: período (Hoy por defecto), chips de estado, buscar por mesa, pago y **Boleta**; detalle en panel lateral |
| — | «Mesas en vivo» (Libre · Ocupada · Espera pago) junto al plano, se actualiza cada 30 s |

## Rutas que redirigen (servidor, 307)

- `/admin/stock` → `/admin/productos`
- `/admin/para-llevar` → `/admin/mesas?vista=mostrador&abrir=opciones` (abre la ficha del mostrador en «Más opciones»)
- `/admin/pedidos/[id]` sigue funcionando como página completa; desde la lista se abre como panel (ruta interceptada).
- `/admin/reportes` se queda hasta US-155.

## Pruebas automáticas

| Prueba | Resultado |
|---|---|
| `npx eslint src tests scripts next.config.ts playwright.config.ts` | sin errores |
| `npm run typecheck` | sin errores |
| `npm test` | 122 archivos, 2003 pruebas OK |
| `npm run build` | compila |
| E2E completo (IA_SIMULADA=1, base local) | 44 OK, 1 omitida (boleta: sin Nubefact local) |
| E2E de US-157, US-156 y US-154 después de los últimos arreglos | 9/9 OK |

Pruebas nuevas:

- `tests/unit/admin-5-pestanas.test.ts`: menú de 5 pestañas, enlace a Reportes, redirecciones, período en hora de
  Lima (Hoy/Ayer/7/30 días), chips de estado, búsqueda por mesa, método de pago, boleta según su estado (solo
  https; sin manejadores de eventos en el componente), boleta por pedido o por cuenta de mesa, filtros de
  productos y resumen de Mesas en vivo.
- `tests/e2e/admin-5-pestanas.spec.ts`: el menú muestra solo las 5 pestañas; las rutas viejas redirigen; desde
  Productos se guarda el stock (y se restaura, comprobado recargando); desde Mesas y QR se guarda la
  configuración del mostrador (y se restaura); en Pedidos se filtra por estado y mesa, se abre el detalle en el
  panel, Escape lo cierra y `/admin/pedidos/[id]` sigue funcionando.
- `tests/e2e/tutoriales-toqui.spec.ts`: los tutoriales «Registrar el stock del día» y «Configurar el mostrador»
  funcionan en las pantallas nuevas (guardan los mismos valores).

## Pruebas que cambiaron y por qué

| Prueba | Cambio | Por qué |
|---|---|---|
| `tests/e2e/autocompletar-producto.spec.ts` | Entra por «+ Nuevo producto» (panel) en vez de la tarjeta «Platos de fondo» | Ya no hay tarjetas de categoría; Autocompletar sugiere la categoría |
| `tests/unit/tutoriales-toqui.test.ts` | Grupos de la lista: Mesas y QR · Productos · Cuentas y pagos | Los tutoriales se agrupan por las pestañas nuevas |
| `tests/unit/tutoriales-data-tour.test.ts` | Sin cambios de código: sigue pasando con las marcas nuevas | Las rutas y `data-tour` se actualizaron en `tutoriales.ts` |

## Tutoriales (US-154) actualizados

- «Crear un producto»: empieza en «+ Nuevo producto» y agrega el paso de revisar la categoría.
- «Registrar el stock del día»: ahora en Productos («Guardar stock»).
- «Configurar el mostrador»: todo dentro de la ficha del mostrador («Más opciones»).
- Bienvenida: Mesas y QR → Productos → Pedidos → Cuentas y pagos.
- Lupa: nuevas explicaciones «Mesas en vivo», «Estado del pedido» y «Boleta»; «Categoría» reemplaza a las tarjetas.

## Capturas (360 px y escritorio)

- Las 5 pestañas: `us157-dashboard-*`, `us157-mesas-*`, `us157-productos-*`, `us157-pedidos-*`, `us157-cuentas-*`.
- Columna Boleta (últimos 7 días): `us157-boleta-*` (en celular la boleta va dentro del detalle).
- Detalle en panel con «Ver boleta PDF (B001-…)» y etiqueta «Prueba»: `us157-detalle-pedido-*`.
- Mostrador → Más opciones (datos para llevar): `us157-mostrador-opciones-*`.

En todas, `scrollWidth` = ancho de la pantalla (sin scroll horizontal). Las boletas de las capturas (EMITIDO,
PENDIENTE y ERROR) se crearon **solo en la base local** con un script de prueba; los pedidos «PRUEBA E2E» son de
las E2E locales.

## Pendiente para Alexander

- El manual (`docs/manual/manual-admin.md`) describe las pantallas nuevas. Para que Toqui lo use, volver a
  correr `npm run ia:indexar-manual` (escribe en la base compartida: lo hace Alexander).
