# US-154: Tutoriales y modos de guía de Toqui: validación

Fecha: 28/11/2026 (hora de Lima). Todo se probó contra **Supabase local** (Docker, `supabase db reset` con
migraciones y seed): no se escribió nada en la base compartida.

## Pruebas automáticas

| Prueba | Resultado |
|---|---|
| `npx eslint src tests scripts playwright.config.ts` | sin errores |
| `npm run typecheck` | sin errores |
| `npm test` | 121 archivos, 1974 pruebas OK |
| `npm run build` | compila |
| E2E completo (`npx playwright test`, IA_SIMULADA=1, base local) | 38 OK, 1 omitida (boleta: sin Nubefact local) |

Pruebas nuevas:

- `tests/unit/tutoriales-toqui.test.ts`: motor (avanzar, saltar a otra ruta, ruta con partes variables,
  elemento que no existe, paso opcional, Escape), palabras clave, lista agrupada, id de Claude (inventado,
  oculto o roto = «ninguno»), esquema enum, Primeros pasos y `localStorage` que falla.
- `tests/unit/tutoriales-data-tour.test.ts`: cada `data-tour` de los tutoriales y cada `data-ayuda` de la
  lupa existen en el código; mínimo 10 explicaciones.
- `tests/unit/base-vectorial.test.ts`: «¿cómo hago…?» de un tutorial devuelve `tutorial` sin buscar en el
  manual; sin palabras clave, Claude elige (función `toqui-tutorial`); con «ninguno» sigue el manual.
- `tests/e2e/tutoriales-toqui.spec.ts`: el dueño ve la bienvenida, pregunta «¿Cómo creo una mesa?», usa
  «Solo explícame» y «Guíame», completa los 4 pasos y «Primeros pasos» queda en 1/5 (20 %). A 360 px:
  lista de tutoriales, el globo no tapa el elemento, sin scroll horizontal, Escape sale y la lupa explica
  «Agregar mesa» sin abrir el formulario.

Las E2E arrancan con la bienvenida ya vista (`storageState` en `playwright.config.ts`) para que su globo no
tape botones de las demás pruebas; la prueba de US-154 usa un navegador limpio.

## Prueba real con Claude

Servidor local con la clave de `.env.local` y la base local (el conteo de uso quedó en la base local).

**1.ª ronda (solo nombre y pantalla de cada tutorial en las instrucciones):**

| Pregunta | Palabras clave | Claude eligió | Tokens (entrada / salida) |
|---|---|---|---|
| ¿Cómo hago para que mis clientes pidan desde su celular en la mesa? | ninguna | `ninguno` | 667 / 16 |

Claude fue prudente y respondió «ninguno», así que Toqui siguió al manual de US-153.

**2.ª ronda (cada tutorial con una descripción y ejemplos de cómo lo pediría un dueño):**

| Pregunta | Palabras clave | Claude eligió | Tokens (entrada / salida) |
|---|---|---|---|
| ¿Cómo hago para que mis clientes pidan desde su celular en la mesa? | ninguna | `generar-qr` ✔ | 1 287 / 17 |
| ¿Cómo pongo cuántos platos tengo hoy? | ninguna | `stock-del-dia` ✔ | 1 280 / 19 |

En las dos, Toqui ofreció «Guíame / Solo explícame» sin una segunda llamada (`us154-claude-elige-escritorio.png`).
Las instrucciones solo dependen de la lista escrita en código (sin fecha ni pregunta), así que son idénticas
en cada llamada y van con `cache_control` (una prueba unitaria lo revisa). La entrada es la suma de tokens
normales y de caché. Con los precios de Haiku 5.5, cada elección cuesta ≈ US$ 0.00014.

## Capturas

- `us154-tutorial-360.png` / `us154-tutorial-escritorio.png`: tutorial «Crear un producto» en el paso 3
  (✨ Autocompletar resaltado, globo al costado o encima).
- `us154-primeros-pasos-360.png` / `us154-primeros-pasos-escritorio.png`: lista con 2 de 5 (40 %).
- `us154-que-es-esto-360.png` / `us154-que-es-esto-escritorio.png`: lupa sobre «Editar plano».
- `us154-claude-elige-escritorio.png`: Toqui ofrece «Guíame» después de que Claude eligió el tutorial.

Las mesas 9xx de las capturas las creó la E2E en la base local (se borra con `supabase db reset`).
En las capturas se salió del tutorial con Escape antes de guardar.
