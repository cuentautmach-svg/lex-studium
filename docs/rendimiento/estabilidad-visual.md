# Estabilidad visual (CLS) y carga: revisión del 16 de diciembre de 2026

Criterios de la skill `fix-layout-shift` (`.agents/skills/fix-layout-shift/`): cada desplazamiento se midió, se le buscó la causa y se volvió a medir tras corregirlo. Nada se corrigió «por si acaso».

## Cómo se midió

- Chromium de Playwright **virtual** (no es un teléfono ni un ordenador físicos), red emulada Slow 4G (562,5 ms de latencia, 180 kB/s de bajada), caché desactivada.
- Dos pantallas: 390 × 844 táctil con la CPU ralentizada ×4 (aproximación a un móvil medio) y 1440 × 900.
- Tres cargas por ruta y pantalla (dos en la medición inicial). CLS por ventanas de sesión (pausa < 1 s, ventana ≤ 5 s), sin contar lo que sigue a una acción del usuario. Se registró qué elementos se movían y cuánto.
- El servidor de pruebas no comprime (GitHub Pages sí), así que los tiempos absolutos son peores que los reales; sirven para comparar antes y después en las mismas condiciones.

## Resultado

CLS máximo de cada ruta (cuanto más bajo, mejor; «bueno» es ≤ 0,1):

| Ruta | 390 px antes | 390 px después | 1440 px antes | 1440 px después |
| --- | --- | --- | --- | --- |
| Sala (`index.html`) | 0,387 | 0,0002 | 0,545 | 0,0001 |
| Catálogo (`#catalogo`) | 0,852 | 0 | 0,971 | 0,0002 |
| Sala internacional (`#tratados`) | 0,146 | 0 | 0,138 | 0,0001 |
| Mi espacio (`#mi-espacio`) | 0,403 | 0,0001 | 0,097 | 0,0001 |
| Lector (`lector.html?n=n1`) | 0,726 | 0,0009 | 0,737 | 0,0004 |
| Metodología | 0,0007 | 0,0001 | 0,011 | 0,0116 |
| Versión anterior (`anterior.html`) | 0 | 0 | 0,349 (5 de 6 cargas) | 0,0001 |

Primer contenido pintado (mediana, Slow 4G): Sala 1,37 → 1,31 s; lector 1,89 → 1,30 s; metodología 1,93 → 1,30 s; el resto sin cambios. En el Catálogo enlazado directamente, el «mayor contenido» (LCP) pasa de 1,26 a 3,84 s a 1440 px: antes la primera pintura enseñaba la Sala, que no era lo pedido, y el LCP se quedaba con ella; ahora se mide cuando aparecen los resultados del Catálogo, que es lo que el usuario espera ver.

## Causas y correcciones

1. **Sala.** Los estantes vacíos medían 0 px hasta que llegaba `catalogo.json`; los accesos rápidos y el contador los añadía el JavaScript; y a partir de 1100 px el mostrador se movía de sitio con JavaScript tras los datos (desplazamiento horizontal de 0,54). Ahora el mostrador va primero en el documento y la rejilla lo coloca; los estantes vacíos reservan su altura final, y los accesos y el contador están en el HTML. Esto corrigió de paso un defecto visible en móvil y tableta: el estante derecho, vacío, asomaba como una franja oscura de 16 a 24 px en el borde derecho.
2. **Cambio de fuente.** Al llegar Newsreader y Archivo, el título del móvil pasaba de una a dos líneas y el buscador bajaba 30 px. Se añadieron fuentes de respaldo con métricas ajustadas (`size-adjust`, `ascent-override`…) sobre fuentes del sistema compatibles (Times New Roman / Liberation Serif / Tinos; Arial / Liberation Sans / Arimo; Noto Serif y Roboto en Android). Se limitan al rango latino para que símbolos como «←» se sigan dibujando con la fuente de antes.
3. **Vistas enlazadas** (`#catalogo`, `#tratados`, `#mi-espacio`). La primera pintura enseñaba la Sala y el pie de página, y luego saltaba a la vista pedida. El script de cabecera marca la vista antes de pintar. Las definiciones de firma, ratificación, etc. y las opciones de los filtros pasan al HTML (son fijas o salen de los mismos datos); el contador del Catálogo reserva su texto; resultados, tratados y las listas de Mi espacio reservan su sitio hasta que llegan los datos.
4. **Lector.** El pie de página se veía bajo «Cargando…» y salía disparado al llegar el texto (distancia máxima: por eso 0,73). Mientras carga solo se ve la cabecera; la barra, el texto y el pie aparecen ya colocados. La verificación (estado de vigencia) se pide a la vez que el texto y se pinta con él, en lugar de llegar un segundo después y empujar el texto.
5. **Versión anterior.** Su título estático no coincidía con el que ponía el JavaScript, y la lista vacía dejaba ver el pie. Ahora el título es el mismo y la lista reserva su sitio.
6. **Script de cabecera incrustado.** Un script externo en `<head>` retrasaba unos 0,6 s la primera pintura en red lenta (medido: 1,3 s sin él, 1,9 s con él). Va incrustado y la CSP lo autoriza por su huella SHA-256: solo ese texto exacto puede ejecutarse en línea (`scripts/cabecera.js`, `npm run test:cabecera`).

Queda un residuo aceptable en Metodología a 1440 px (0,0116): un ajuste de óptica del título al llegar Newsreader.

## Rendimiento (sin limitación de red)

| Medida | Antes | Después |
| --- | --- | --- |
| CPU en reposo, Sala / Catálogo / Mi espacio (escritorio) | 0,02–0,03 % | 0,02–0,03 % |
| CPU en reposo, Sala internacional con el globo girando | 9,3 % (escritorio), 27 % (móvil ×4) | 8,8 %, 26,8 % |
| Memoria tras 15 ciclos por las cuatro vistas | 2,0 MB de heap, 6692 nodos, 66 oyentes | 2,0 MB, 6689 nodos, 66 oyentes |
| Lector: nodos y oyentes tras recorrerlo | 15 491 / 57 | 15 491 / 57 |
| Errores de JavaScript | 0 | 0 |

No hay fugas: tras 15 vueltas por las vistas, el heap, los nodos y los oyentes se estabilizan. El globo ya se detiene fuera de la vista, con la pestaña oculta y en equipos lentos; consume CPU solo mientras se mira y no se tocó. El documento principal pesa 10 kB más sin comprimir (contenidos que antes generaba el JavaScript y las fuentes de respaldo).

## Lo que no se tocó

- El pequeño retraso al cambiar entre «Original» y «Texto» en el lector, por indicación expresa.
- La caché de GitHub Pages (10 minutos, no configurable). No se añadió un service worker: complicaría las actualizaciones de textos jurídicos.
- `assets/photography/library.jpg` (242 kB) solo se usa bajo un velo oscuro en la cabecera de Mi espacio; podría recomprimirse, pero hacerlo sin comparar la imagen con el original a la vista del propietario cambiaría el diseño.

## Límites de estas mediciones

Son simulaciones en un navegador virtual. Las cifras de fotogramas por segundo (60 por segundo con el globo) son las del entorno virtual y **no** acreditan 60 fps en un teléfono físico; el comportamiento táctil real (inercia, zoom, barra del navegador) debe confirmarse en un dispositivo.
