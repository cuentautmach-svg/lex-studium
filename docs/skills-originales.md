# Skills originales: procedencia, instalación y límites

Revisión realizada el 9 de noviembre de 2026. Las guías locales anteriores de Impeccable y Emil Design Engineering eran adaptaciones resumidas; no se contaron como las skills originales solicitadas. Se reemplazaron sus `SKILL.md` por texto original sin cambios.

## Fuentes verificadas

| Proyecto | Propietario y licencia | Versión fijada |
| --- | --- | --- |
| [Impeccable](https://github.com/pbakaus/impeccable) | Paul Bakaus, Apache-2.0; el repositorio y su documentación enlazan al mismo proyecto oficial | Commit `613fbf88e0ef08709eaf238653285f430250c0ea`, skill v4.8.1 |
| [Skills for Designers and Engineers](https://github.com/emilkowalski/skills) | Emil Kowalski, MIT; README identifica `emil-design-eng` como skill principal | Commit `5206a950b715e0cabe7043ea0b2304332b91494e` |

Se revisaron el README oficial de cada repositorio, el `SKILL.md` original de cada skill, [la documentación de Impeccable](https://impeccable.style/docs/), el `package.json`, el launcher y la configuración de hooks de Impeccable. El directorio original de `emil-design-eng` contiene un único archivo de instrucciones: no tiene scripts, dependencias ni hooks propios.

## Instalación realizada

**Emil Design Engineering:** copia manual completa del `skills/emil-design-eng/SKILL.md` original en `.agents/skills/emil-design-eng/SKILL.md`, con su licencia MIT adjunta. Se comprobó el frontmatter `name`/`description` y que el archivo puede abrirse y utilizarse como instrucciones. No se ejecutó el instalador `npx skills`.

**Impeccable:** copia documental parcial del build oficial para Codex: el `SKILL.md`, doce referencias pertinentes de diseño y la licencia Apache-2.0 están en `.agents/skills/impeccable/`. Se aplica como referencia original en el modo manual previsto por su fallback. **No se instaló ni ejecutó el CLI/engine, y no se activaron hooks.** Esta copia de documentos no debe describirse como una instalación completa del runtime de Impeccable.

El [README fijado de Impeccable](https://github.com/pbakaus/impeccable/blob/613fbf88e0ef08709eaf238653285f430250c0ea/README.md) documenta `.agents/skills` como ubicación de proyecto para Codex y permite la copia manual. Para su integración completa recomienda recargar la herramienta y habilitar su hook; esos pasos no se realizaron. No se verificó que el catálogo dinámico de skills de esta sesión se recargara automáticamente, por lo que no se afirma que aparezcan como comandos registrados. Las instrucciones sí se leen directamente desde sus rutas locales.

El launcher original intenta encontrar un engine y, si no existe, puede descargar un binario de una release y ejecutarlo. Los checksums están fijados en su manifest, pero se evitó incorporar ese mecanismo porque el trabajo solo necesita criterios de diseño y el usuario pide evitar ejecución automática no imprescindible. La configuración de hooks revisada ejecuta el launcher tras ediciones y al finalizar. El README también describe un fallback del modo live que puede invocar un agente con comprobaciones de aprobación desactivadas. No se copiaron ni activaron esas integraciones, y no se ejecutaron instaladores remotos.

## Verificación de integridad

`.agents/skills/original-sources.json` registra para cada archivo su repositorio, commit, ruta remota y SHA del Git blob. Se verificaron **16 archivos**: todos coinciden byte por byte con el blob original. Se preservaron también los archivos originales que terminan sin salto de línea. Las licencias completas acompañan a las instrucciones.

Se comprobó que no existe un directorio nuevo `scripts/` en la copia Impeccable. No se escribieron configuraciones `.codex/hooks.json`, `.claude`, `.cursor`, plugins, permisos elevados ni archivos de activación automática. Las skills adicionales que ya existían en el repositorio no forman parte de esta instalación ni se presentan como nuevas.

## Criterios que deben guiar el trabajo

| Fuente original | Decisión de diseño que exige o fundamenta |
| --- | --- |
| Impeccable `distill` y `quieter` | Mostrar una tarea principal; retirar información redundante, contenedores anidados y decoración que compite; mantener personalidad mediante jerarquía, espacio y un acento deliberado. |
| Impeccable modos `Operate` y `Read` | La consulta y la evaluación deben priorizar la tarea y la lectura, aunque la identidad visual siga siendo reconocible. |
| Impeccable `craft-floor` | Evitar kickers sobre los títulos; no usar métricas y anillos como sustituto del contenido; no añadir numeración sin una secuencia útil; emplear SVG coherente para iconos y verificar contraste, tipografía real y estados. |
| Impeccable `adapt`, `audit`, `typeset`, `layout` | Comprobar en navegador tamaño de texto, foco, teclado, errores, modo oscuro y puntos de ruptura. Texto normal y placeholders requieren contraste de al menos 4,5:1; el texto grande, 3:1. |
| Emil `emil-design-eng` | Decidir primero si una acción merece movimiento: nada decorativo para interacciones frecuentes ni animaciones al navegar con teclado. Feedback al pulsar entre 100 y 160 ms, transiciones de UI por debajo de 300 ms y curvas de salida con respuesta rápida. |
| Emil `emil-design-eng` | Priorizar `transform` y `opacity`, delimitar hover con `@media (hover:hover) and (pointer:fine)`, respetar movimiento reducido y usar transiciones interrumpibles. |

Las indicaciones del usuario prevalecen sobre ejemplos estéticos o procedimientos generales de las skills. Su solicitud ya identifica audiencia, función y límites, por lo que no se requieren preguntas adicionales sobre paletas o estilos. Los resultados de la implementación y sus pruebas se documentan por separado; este archivo acredita únicamente procedencia, revisión y modo de uso de las instrucciones.

## Revisión del 16 de diciembre de 2026: instaladas, usadas y pendientes

Se distinguió entre tener una skill en el proyecto y haberla aplicado. «Aplicada» significa que su `SKILL.md` (y sus referencias) se leyó en la sesión y que sus reglas guiaron un cambio o una prueba concreta; lo que solo se puede inferir de commits antiguos se indica como tal.

### Procedencia comprobada

| Proyecto | Propietario y licencia | Versión fijada |
| --- | --- | --- |
| [emilkowalski/skills](https://github.com/emilkowalski/skills) | Emil Kowalski, MIT | Commit `26190d575e94a9d5842012a141438fa64ae6ae7b` (16-12-2026) |
| [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | Leonxlnx, MIT | Commit `952435f` (revisado, **no instalado**) |
| [anthropics/skills](https://github.com/anthropics/skills) (`frontend-design`, `webapp-testing`) | Anthropic, Apache-2.0 | Commit `c82f95b` (revisado; `frontend-design` ya está disponible en el entorno de Claude, no se copia al proyecto) |
| [obra/superpowers](https://github.com/obra/superpowers) | Jesse Vincent, MIT | Commit `522986d` (revisado; método de trabajo, no se copia al proyecto) |

Las copias se hicieron con `git show <commit>:<ruta>` desde clones de solo lectura y se comprobó que el SHA del blob de cada archivo instalado coincide con el del repositorio original. `original-sources.json` registra ahora 34 archivos (14 de Impeccable sin cambios y 20 de Emil Kowalski, incluidas dos copias de su licencia MIT); los 34 coinciden con su blob original. Se corrigió una omisión anterior: `animation-performance` y `mobile-native` se habían añadido en el commit `d6d4771` (12-12-2026) sin entrada en el manifiesto; ahora la tienen, ya en la versión fijada. `emil-design-eng` pasa del commit `5206a95` (blob `dc063c2`) al `26190d5` (blob `72bc823`). Ninguna de estas skills ejecuta código ni instala hooks: son instrucciones en Markdown, y no se publican en GitHub Pages (Jekyll excluye las carpetas que empiezan por punto).

### Estado por skill

| Skill | En el proyecto | Aplicada en esta revisión | Dónde |
| --- | --- | --- | --- |
| Impeccable | Sí (copia parcial, `613fbf8`) | Sí: `reference/audit.md` (auditoría por dimensiones) | Orden de la auditoría: rendimiento, estabilidad, accesibilidad, temas, responsive |
| `emil-design-eng` | Sí | Sí | Criterio de qué merece movimiento; hover limitado a puntero fino (se encontraron 21 reglas sin limitar) |
| `fix-layout-shift` (+ `CATALOG.md`) | Sí (nueva) | Sí, completa | Arnés CLS (Slow 4G, caché desactivada, 390 px táctil con CPU ×4 y 1440 px); causas y correcciones en `docs/rendimiento/estabilidad-visual.md` |
| `animation-performance` | Sí (actualizada) | Sí | Medición de CPU en reposo, capas y fotogramas por vista; el globo ya se detiene fuera de vista: no se tocó |
| `mobile-native` | Sí (actualizada) | Sí | Color de la barra del navegador según el tema elegido, sin inflado de letra al girar, sin zoom por doble toque en controles, hover pegado tras tocar |
| `gestures` | Sí (nueva) | Sí (lista táctil) | Objetivos táctiles ≥ 44 px, `touch-action`, hover limitado; el proyecto no tiene arrastres propios que ajustar |
| `interrupt-ui` | Sí (nueva) | Sí | Pruebas de interrupción. Encontró que un toque durante una transición de vista o del círculo del tema se perdía (el navegador lo dirige a `<html>`): ahora termina la transición y llega al control tocado, y gana siempre la última elección |
| `break-ui` (+ `CATALOG.md`) | Sí (nueva) | Sí | Estados vacíos (sin favoritos, búsqueda sin resultados), catálogo que no carga, nombre e institución largos reales a 360 px, norma inexistente en el lector. Encontró botones ocultos que se seguían mostrando en el lector («Quitar» en el menú de subrayado, «Guardar en favoritos» durante la carga) |
| `review-animations` (+ `STANDARDS.md`) | Sí (nueva) | Sí | Revisión de duraciones, curvas, interrupción y movimiento reducido del cambio de tema y de las vistas |
| `improve-animations` | Sí (nueva) | Parcial: reglas y `AUDIT.md` | Se usó su criterio de no añadir movimiento sin motivo; no se reescribió ninguna animación |
| `choreograph` | Sí (nueva) | Parcial | Secuencia de la entrada de vistas y del cambio de tema (una sola transición por acción) |
| `animate` | Sí (nueva) | Consultada | No se añadió ninguna animación nueva: no hacía falta |
| Taste Skill (`design-taste-frontend`) | **No** | Revisada, no aplicada | Es un kit para webs de marketing (héroes animados, elevaciones al pasar el ratón, scripts Node de comprobación). Choca con el modo de lectura de Lex Studium y con la instrucción de conservar el diseño; instalarla no aportaría nada verificable |
| `frontend-design` (Anthropic) | No (disponible en el entorno) | Sí, para las propuestas del Catálogo | Dirección visual coherente con la identidad existente, sin plantillas genéricas |
| Superpowers (`systematic-debugging`, `verification-before-completion`) | No | Sí, como método | Ninguna corrección sin causa medida; ninguna afirmación sin una medición nueva |
| `animate-expo`, `apple-design`, `write-swift`, `ask-sonner`, `pick-ui-library`… | No | No aplican | Swift, Expo/React Native o librerías ajenas a esta web estática |

Sobre sesiones anteriores: el commit `d6d4771` declara un pulido «con Impeccable, Emil Kowalski y Taste Skill», pero Taste nunca estuvo en el proyecto y no queda registro de qué reglas suyas se usaron; en esta sesión, antes de hoy, solo consta la lectura de `impeccable/SKILL.md`. La optimización de animaciones del 15-12-2026 (`docs/rendimiento/animaciones.md`) sigue principios que coinciden con `animation-performance`, pero no consta la lectura del archivo.
