# Atlas · sistema visual de Lex Studium

**Papel de timbre y tinta de sello.** Lex Studium es una sala de consulta: se busca, se lee y se va a la fuente. El diseño se contiene (modo Operate + Read): la expresión está en la tipografía, en un único acento y en una marca propia, el sello de revisión.

## Tokens (`css/lex.css`)

| | Claro | Oscuro |
| --- | --- | --- |
| Papel `--paper` | `#EEF1EC` (verdoso) | `#0D1310` |
| Tinta `--ink` | `#0F1C18` | `#E4EAE5` |
| Tinta secundaria `--ink-2` | `#46534D` | `#9EABA4` |
| Filete `--rule` | `#C7D0C6` | `#26312C` |
| Acento único `--accent` | `#2B3A9E` | `#A9B4FF` |

El tema sigue al sistema la primera vez y después se recuerda (`lexAppearance`).

## Tipografía

- **Newsreader**: títulos, nombres de normas y lectura.
- **Public Sans**: interfaz, metadatos y controles.
- Alojadas en `materiales/identidad/` (latín, peso variable, licencias OFL). Sin cursivas decorativas ni monoespaciadas.

## Estructura

- **Barra superior**: Biblioteca, Mis lecturas, Material compartido, Comunidad, Mi espacio y tema. Entre 720 y 1023 px usa etiquetas cortas. Por debajo de 720 px la navegación pasa a una barra de pestañas inferior.
- **Biblioteca**: búsqueda y filtros siempre visibles; la lista avanza de 10 en 10 («Ver más normas»). Filas separadas por filetes, no tarjetas.
- **Ficha**: desde 1024 px se lee junto a la lista, en columna fija, sin modal ni tarjeta. Por debajo ocupa la página, con «Volver a la lista», Escape, el botón Atrás del navegador y el enlace `#norma-N`.
- **Sello de revisión**: doble filete en el color del acento, con la fecha real del enlace revisado, al final de cada ficha.
- **Material compartido, Comunidad y Mi espacio** usan el mismo lenguaje: filas, filetes y un único botón principal por pantalla.

## Movimiento (criterios de Emil Kowalski)

- Todo `:hover` va dentro de `@media (hover: hover) and (pointer: fine)`.
- Al pulsar, `scale(.97)` en 140 ms. Curva `cubic-bezier(.23, 1, .32, 1)`. Todas las duraciones están por debajo de 300 ms.
- La ficha y las primeras 8 filas entran con un desplazamiento breve. No se anima con teclado ni al escribir en la búsqueda.
- `prefers-reduced-motion: reduce` lo apaga todo.
- Rendimiento: solo se anima `transform` y `opacity`. Nada de `filter`, `backdrop-filter` ni `mix-blend-mode` sobre zonas grandes que se recomponen mientras algo se mueve. Un desenfoque de fondo entra cuando el movimiento termina. `will-change` solo en el elemento activo. Las animaciones de JavaScript usan WAAPI o `requestAnimationFrame` con tiempo real y parten del estado actual para poder interrumpirse. Detalle y mediciones en `docs/rendimiento/animaciones.md`.

## Prohibiciones (Impeccable · Taste)

Etiquetas sobre títulos, numeración 01/02, ficha como modal, tarjetas anidadas o repetidas, degradados, sombras decorativas y glifos Unicode usados como iconos. Los iconos son SVG de trazo. `test:lex` comprueba degradados, sombras, cursivas, `:hover` y duraciones.

## Pendiente de verificar

Firefox y Safari, lectores de pantalla, dispositivos móviles reales, red real y la API real de GitHub (en las pruebas se simula).
