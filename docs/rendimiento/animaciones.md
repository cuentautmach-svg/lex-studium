# Fluidez de las animaciones de la biblioteca

Rama `optimizacion/animaciones-60fps`. Este documento recoge el diagnóstico, los cambios y las mediciones antes y después. No se sirve en la web porque `docs/` está excluido en `_config.yml`.

## Cómo se midió

- Chromium con interfaz bajo Xvfb, controlado por Playwright. Las trazas se tomaron con las categorías `devtools.timeline`, `cc`, `gpu` y `viz`.
- Fotogramas presentados y perdidos: evento `PipelineReporter`. Recálculo de estilos: `UpdateLayoutTree`. GPU: tareas del proceso GPU.
- **fps efectivos** = 60 × presentados / (presentados + perdidos).
- Se midieron tres perfiles:

  | Perfil | Pantalla | CPU |
  |---|---|---|
  | Escritorio | 1366×860 | sin limitar |
  | Gama media / gráficos integrados | 1920×1080 | ×4 más lenta |
  | Móvil | Pixel 7, DPR 2,625, táctil | ×4 más lenta |

- Cada escena se repitió dos veces y se promedió. Los guiones de medición están fuera del repositorio.
- **Limitación importante:** el contenedor no tiene GPU. La composición se emula por software con SwiftShader, que cuesta entre 20 y 60 ms por fotograma a pantalla completa. Ese coste es un suelo que ninguna página real con varias capas puede bajar aquí.
  - Por eso las cifras sirven para **comparar antes y después**, no como fps absolutos de un equipo real.
  - Con estas mediciones **no se puede afirmar que se alcancen 60 fps**.
  - Para confirmarlo hace falta medir en hardware real (Chrome DevTools → Performance, con «Frame rendering stats»).

## Causas encontradas

1. **Recálculo de estilos muy caro**
   - La textura de ruido era una URL `data:` de unos 22 KB dentro de la variable CSS `--noise`. Cada lomo y cada portada la volvía a resolver en cada recálculo. Ahora es una URL `blob:`.
   - Marcar `main` como `inert` (4.226 elementos) costaba entre 240 y 390 ms con CPU ×4, justo al empezar cada animación. Ahora se hace cuando la animación termina, y las secciones fuera de pantalla usan `content-visibility:auto`. La banda internacional, que tiene fondo oscuro propio, queda fuera para que las auditorías de contraste lean su fondo real.
   - El cambio de tema escribía `--x` y `--y` en `:root`, lo que obligaba a un recálculo completo extra. Ahora el círculo se anima con WAAPI sobre `::view-transition-new(root)`.
2. **Coste de GPU de toda la pantalla mientras algo se mueve**
   - `filter: drop-shadow` sobre todo el mueble. Se sustituye por una sombra fija en `::before`; el desenfoque se duplica porque `drop-shadow` usa desviación típica.
   - `mix-blend-mode: screen` en la luz de las lámparas.
   - `filter: blur() saturate()` en el fondo de la sala. Ahora es una imagen ya desenfocada, `assets/photography/library-sala.jpg`.
   - `backdrop-filter: blur(6px)` a pantalla completa bajo el libro extraído: 151 ms por fotograma frente a 35–40 ms sin él.
     - Ahora el desenfoque vive en una capa `.enfoque` que aparece cuando el libro se detiene (cambio de foco) y se retira cuando vuelve a moverse.
     - En reposo la imagen es idéntica: diferencia media de 0,03/255.
3. **Capas permanentes:** `.c3{transform: rotateX(var(--rx)) rotateY(var(--ry))}` convertía cada portada del catálogo en una capa 3D. Las capas con contenido pasan de **161 a 112** y su área de **25,2 a 11,4 millones de píxeles**.
4. **Animación fuera de pantalla:** los arcos del globo se animaban al cargar la página. Ahora empiezan cuando el globo entra en pantalla (IntersectionObserver).

## Cambios en las interacciones

| Interacción | Antes | Ahora |
|---|---|---|
| **Extraer, cambiar y devolver un libro** | Al interrumpir, el libro volvía a empezar | Animaciones WAAPI de `transform`/`opacity` que se pueden interrumpir: parten de la transformación actual (`getComputedStyle().transform`). Pulsar Escape durante el vuelo devuelve el libro desde donde está; varias flechas seguidas se acumulan en un solo salto |
| **Abrir la ficha** | — | Se pinta oculta mientras el libro vuela, para que el último fotograma no tenga que construirla |
| **Cerrar fichas y salas** | Desaparecían de golpe | Salida de 200 ms (`opacity` + `translate`, `display … allow-discrete`) |
| **Inclinación de las portadas** | — | `requestAnimationFrame` con suavizado exponencial según el tiempo transcurrido (`k = 1 − e^(−dt/70)`): igual a 60, 90 o 120 Hz. `will-change` solo en la portada activa |
| **Etiqueta del estante** | `left`/`top` | `translate3d` |

- **Movimiento reducido:** se respeta. Con `prefers-reduced-motion` o la preferencia propia de la cuenta, no hay vuelos ni transiciones de tema y el foco se mueve al instante.
- **Promoción de capas descartada:** probé promover los lomos con `will-change` mientras el cursor está en el estante y lo descarté. Empeoró el barrido del cursor (39,3 → 30,6 fps efectivos) por el coste de crear y destruir capas.

## Resultados (fps efectivos, antes → después)

| Escena | Escritorio | Gama media | Móvil |
|---|---|---|---|
| Extraer libro | 4,4 → 20,7 | 2,0 → 15,0 | 10,4 → 38,9 |
| Cambiar de libro (3 seguidos) | 7,6 → 23,7 | 4,7 → 10,8 | 20,3 → 37,3 |
| Devolver al estante | 8,9 → 20,0 | 6,8 → 7,9 | 28,5 → 35,7 |
| Desplazamiento vertical | 16,9 → 29,8 | 13,8 → 18,9 | 41,6 → 40,8 |
| Inclinación de portadas | 21,6 → 30,4 | 17,7 → 17,6 | — |
| Pasar el cursor por los lomos | 17,4 → 17,5 | 14,8 → 24,7 | — |
| Desplazamiento horizontal del estante | — | — | 41,3 → 40,0 |

### Recálculo de estilos durante la interacción (ms)

| Escena | Escritorio | Gama media | Móvil |
|---|---|---|---|
| Extraer libro | 62 → 18 | 292 → 113 | 505 → 85 |
| Devolver al estante | 65 → 14 | 167 → 58 | 219 → 73 |
| Inclinación de portadas | 103 → 14 | 423 → 67 | — |
| Cambio de tema | 186 → 23 | 584 → 234 | 587 → 152 |

Este segundo cuadro es anterior a la animación del tema con WAAPI, que en una prueba A/B aparte quita entre un 30 % y un 48 % más.

### Salas, ficha y tema

En estas transiciones cortas, los fps efectivos no sirven para comparar:

- Antes, el hilo principal quedaba bloqueado entre 217 y 256 ms al empezar (CPU ×4). Durante ese bloqueo el compositor ni siquiera intentaba fotogramas, así que no contaban como perdidos.
- Ahora el bloqueo más largo es de 25 a 65 ms y se presentan los mismos fotogramas o más. Pero el emulador de GPU no da abasto con dos capas a pantalla completa, y los intentos se cuentan como perdidos.
- Lo que nota el usuario, el congelamiento al abrir o cerrar, bajó entre 3 y 5 veces.

## Pendiente

- Medir en hardware real (gráficos integrados Intel/AMD, un Android de gama media y un iPhone) para confirmar los 16,7 ms por fotograma.
- Firefox y Safari: `display … allow-discrete` y `content-visibility` degradan sin errores (cierre instantáneo y pintado normal).
