# Intervención integral de calidad, ingeniería y diseño (25-XII-2026)

Rama de trabajo: `intervencion/calidad-integral`, creada desde `main` en 9ac54e7. **No está fusionada ni publicada.**
`main`, `indice-normativo` y `contenido-coip` no se tocaron. El sitio público sigue siendo el de `main` hasta que se
apruebe la fusión.

Lo que no cambió:

- **Texto jurídico.** Ningún texto jurídico, estado de vigencia, fuente ni anotación cambió. Los 14 archivos de
  `biblioteca/` (catálogo, verificación, textos, compilación n1, originales) tienen la misma huella SHA-256 que antes de
  empezar.
- **Decisiones pendientes.** Las decisiones H1–H6 siguen pendientes.
- **Repositorio privado.** No se modificó.

## 1. Errores encontrados y corregidos

Cada corrección tiene una prueba automática que la vigila. En las del globo se comprobó además que la prueba falla con
el código anterior.

| # | Error | Cómo apareció | Prueba |
|---|---|---|---|
| 1 | La página principal se detenía entera si el navegador no ofrecía `<canvas>` 2D (bloqueo de privacidad, memoria) | Prueba sin `<canvas>` | `test:globo` |
| 2 | Al cambiar de vista muy deprisa quedaban promesas rechazadas sin atender (transiciones de vista saltadas) | Prueba de estrés | `test:estres` |
| 3 | Si el almacenamiento del navegador estaba lleno o bloqueado, notas, favoritos y lector perdían el dato **en silencio** | Prueba de estrés | `test:estres` |
| 4 | Importar una copia reemplazaba datos sin preguntar y podía quedar a medias si se llenaba el almacenamiento | Prueba de estrés | `test:estres` |
| 5 | Si el catálogo no cargaba, el aviso de la Sala quedaba tapado por estantes vacíos (carrera con el `resize` inicial del celular), y el aviso pedía «abrir desde un servidor local» | Prueba de usuario | `test:usuario` |
| 6 | Globo: al soltar el botón fuera del recuadro el arrastre quedaba colgado (animación continua y sedes sin iluminar) | Revisión de código (skill `code-review`) | `test:globo` |
| 7 | Globo: inercia aunque el puntero estuviera quieto al soltar | Revisión de código | `test:globo` |
| 8 | Globo sin `<canvas>`: la relación en texto quedaba dentro de un `role="img"`, invisible para lectores de pantalla | Revisión de código | `test:globo` |
| 9 | Con la CSP nueva, el PDF de la LOES se habría visto en blanco: `www.educacionsuperior.gob.ec` redirige a `educacion.gob.ec` | Revisión de código + `curl -L` a los 17 PDF | `test:csp` |
| 10 | El lector importaba `js/nucleo/datos.js` sin precargarlo (un viaje de red más antes de pedir el texto) | Revisión de la cadena de carga | — |
| 11 | Contraste insuficiente en las etiquetas de la cronología: «Control constitucional» 3,66:1 y la de reformas en oscuro 3,45:1 (ahora ≥ 4,5:1) | `scripts/medicion/accesibilidad.mjs` | auditoría |
| 12 | Zonas táctiles menores de 24 px: botón del índice del lector (22 px), números de artículo (16 px de alto), enlaces del pie (15 px) | auditoría | auditoría |
| 13 | El halo del globo se cortaba en línea recta | Revisión visual | — |
| 14 | Al abrir una ficha desde un enlace compartido (`#ficha-…`), el título aparecía enmarcado por un recuadro rojo: es el foco que se le da para orientar a los lectores de pantalla, pero un título no es un control | Revisión de las capturas | capturas |
| 15 | Globo en el celular: «OCÉANO PACÍFICO» cruzaba el borde del planeta y quedaba sobre Chile y Perú; «OCÉANO ATLÁNTICO», sobre Brasil. Ahora cada rótulo va en dos líneas, en mar abierto, y solo aparece si cabe en el agua sin tocar otro rótulo; el del Pacífico no cabe en el encuadre inicial y aparece al girar el globo hacia el oeste | Capturas de celular (29-XII) | `test:globo` |
| 16 | Globo en el celular: al girarlo hacia el oeste, «Galápagos» pisaba «CAN · Lima», y a 320 px se cortaba en el borde («alápagos») | Capturas de celular (29-XII) | `test:globo` |
| 17 | Globo: el botón «Centrar en Ecuador» podía tapar el rótulo del Pacífico | Capturas de celular (29-XII) | `test:globo` |

**Observación sin resolver.** Una sola vez en 11 cargas, el lector original en escritorio registró un CLS de 0,13. No
se reprodujo en 8 intentos dirigidos (0,0004 o 0).

## 2. Seguridad y privacidad

- **Fuentes propias.** Archivo y Newsreader (licencia OFL) se sirven desde `assets/fuentes/`. Ya no se piden a Google
  Fonts: no hay peticiones a terceros que revelen la visita ni una hoja externa que bloquee la primera pintura.
  Procedencia y huellas en `assets/fuentes/LEEME.md`.
- **CSP más estricta en las tres páginas.**
  - `style-src` y `font-src` admiten solo el propio sitio.
  - `frame-src` pasa de «cualquier `https:`» a los 12 orígenes oficiales de los PDF del catálogo, redirecciones incluidas.
  - `npm run test:csp` lo comprueba y avisa si se añade una norma de otro portal.
- **GitHub Actions.**
  - `vigilancia.yml`: acciones fijadas por huella y checkout sin guardar el token. Sigue sin escribir en el repositorio;
    solo abre una incidencia.
  - `guardia.yml`: se ejecuta en **todas** las ramas, porque en un repositorio público cualquier rama enviada es visible.
  - Las 44 ramas públicas pasan la guardia.
- **PDF.js 4.10.38.** Es idéntico byte a byte al paquete oficial de npm (integridad sha512 verificada) y es posterior a
  la corrección de CVE-2024-4367.
- **XSS.**
  - Los valores del usuario se escapan: notas, colecciones, perfil, búsqueda y rutas de materiales.
  - Las imágenes de perfil solo se aceptan como `data:` base64 estricto.
  - Revisión manual y skill `security-review`: sin vulnerabilidades con confianza alta.
- **Enlaces externos.** Todos llevan `rel="noopener"`.
- **Guardia de privacidad.** Rechaza archivos privados simulados (`trabajo/`, PDF fuera de las rutas permitidas, aviso de
  BORRADOR).
- **Riesgo residual (no corregido, requiere decisión).** El commit 5ed1ef7 (16-XII-2026) publicó por error compilaciones v1
  de n3 (COIP), n16, n17, n46 y t-cdn. e820fbc las retiró el mismo día, pero siguen en el historial público de Git.
  Borrarlas exige reescribir el historial, lo que está prohibido, así que no se hizo.

## 3. Rendimiento (laboratorio, no dispositivos reales)

**Cómo se midió.** Chromium sin interfaz, `scripts/medicion/medir.mjs`, mediana de 2 cargas en frío.

- **Escritorio:** 1440×900 sin limitación.
- **Celular lento:** 390×844, CPU ×4, 150 ms de latencia y 1,6 Mbit/s.

**La versión anterior dependía de Google Fonts.** Para medirla se emuló Google Fonts con un servidor HTTPS local que
responde como `fonts.googleapis.com` y `fonts.gstatic.com`, así que paga la misma red limitada. La emulación omite el
DNS real y la distancia física a Google, lo que **favorece a la versión anterior**. Una primera línea base se había
medido sin fuentes, porque la CSP antigua bloqueaba las servidas en local; se descartó y se repitió.

| Página | Perfil | FCP (ms) | LCP (ms) | CLS máx. | KB al abrir |
|---|---|---|---|---|---|
| Sala | escritorio | 266 → **126** | 330 → **126** | 0,0001 → 0 | 349 → **290** |
| Sala internacional | escritorio | 266 → **82** | 266 → **82** | 0,0001 → 0 | 310 → 341 |
| Lector (texto) | escritorio | 212 → **60** | 264 → **104** | 0,101 → **0,0004** | 388 → **328** |
| Lector (original) | escritorio | 148 → **60** | 196 → **102** | 0,240 → **0,0004** | 2129 → **2068** |
| Sala | celular lento | 584 → **436** | 584 → **436** | 0,0002 → 0,0002 | 349 → **290** |
| Sala internacional | celular lento | 522 → **416** | 522 → **416** | 0 → 0 | 310 → 341 |
| Lector (texto) | celular lento | 586 → **404** | 2562 → **2008** | 0,0009 → 0,0009 | 388 → **328** |
| Lector (original) | celular lento | 468 → **390** | 2468 → **1994** | 0,0009 → 0,0009 | 491 → **431** |

**Sala internacional (globo).**

- La CPU del hilo principal con el globo animado (segundos 5–15) pasa de 7,9 % a 9,4 %. El globo nuevo dibuja un mapa
  real; antes de optimizarlo consumía 11,2 %.
- Entre los segundos 50 y 60, el globo anterior seguía en 7,3 % **indefinidamente**. El nuevo se detiene tras 45 s sin
  interacción: **0,005 %**.
- La optimización consiste en redibujar el mapa a 10 cuadros por segundo durante la animación ambiental, con un
  desplazamiento menor de 0,5 px por cuadro. Se eligió entre cuatro variantes medidas.

**Otras métricas.**

- Latencia de interacción de laboratorio (no es el INP de usuarios reales): Sala 100 → 72 ms, lector Original↔Texto
  24 → 20 ms. Sala internacional 52 → 60 ms, por el reencuadre del globo al filtrar.
- La Sala internacional pesa 31 KB más por los datos cartográficos (19 KB comprimidos).
- Memoria JS sin cambios relevantes (3–8,5 MB).
- La prueba de estrés abre y cierra libros 24 veces y comprueba que no crecen la memoria, los nodos ni los
  manejadores de eventos.

## 4. Globo de la Sala internacional

- **Proyección y datos.** Proyección ortográfica dibujada en `<canvas>` con datos de **Natural Earth** (dominio público;
  commit, versión y huellas en `assets/geo/LEEME.md`).
- **Contenido del mapa.**
  - Continentes, costas, lagos, fronteras discretas y océanos rotulados.
  - Línea ecuatorial, y Ecuador con las Galápagos en dorado.
  - Quito en marfil.
  - Sedes reales con arcos de círculo máximo: ONU (Nueva York), OEA (Washington), OIT (Ginebra), HCCH (La Haya) y CAN
    (Lima).
  - Las fronteras no tienen valor jurídico.
- **Interacción.**
  - Arrastre con límite elástico, para que Ecuador nunca salga de la cara visible.
  - Vuelta al encuadre a los 6 s y encuadre por organismo.
  - Elegir organismo tocando su sede.
  - Botón «Centrar en Ecuador».
  - Reposo sin consumo tras 45 s.
- **Accesibilidad y alternativas.**
  - Descripción accesible.
  - Relación textual «Quito → ciudad (organismo): km» si no hay `<canvas>`.
  - Si no cargan los datos del mapa, quedan la retícula, los arcos y Quito.
  - Movimiento reducido respetado.
- **Sin dependencias.** No usa APIs externas, servicios de pago ni bibliotecas nuevas.
- **En el celular.** Deslizar en vertical sobre el globo desplaza la página; en horizontal, lo gira. Los rótulos no se
  pisan entre sí ni con el botón, y no salen del planeta ni del recuadro (comprobado a 320 px y en un Pixel 7 emulado).
- **Pruebas.** `npm run test:globo`: 49 comprobaciones.

## 5. Diseño, experiencia de usuario y accesibilidad

**Referencia: WCAG 2.2 AA.** No se afirma conformidad completa, que no se ha comprobado.

**Auditoría automática (`scripts/medicion/accesibilidad.mjs`).** Cubre 8 vistas × escritorio/celular × claro/oscuro.

- Contraste: 0 fallos en todos los textos evaluables. El texto sobre fotografía, degradado o lienzo se cuenta como «no
  evaluable», sin darlo por bueno ni por malo.
- Zonas táctiles menores de 24 px: solo quedan 2 enlaces dentro de una frase en Mi espacio, exentos según 2.5.8.
- 0 controles sin nombre accesible, 0 imágenes sin `alt` y 0 identificadores repetidos.

**Identidad visual.** Se conservó: la Sala, `library.jpg`, la paleta y las tipografías. No se añadieron tarjetas
genéricas, cristal ni animaciones.

**Comparación visual.** Hay láminas antes/después de 21 vistas y estados en escritorio y celular, en claro y en oscuro
(42 capturas), entregadas aparte. Se regeneran con `medir.mjs --capturas` y `scripts/medicion/comparar-capturas.py`.

- Fuera de la Sala internacional cambia entre el 0,00 % y el 0,13 % de los píxeles; la Sala, el 0,5 %, por su textura
  aleatoria. La identidad se conserva y las fuentes propias se ven igual que las de Google.
- La Sala internacional cambia un 3,5 % en escritorio y un 7,7 % en celular: es el globo nuevo.

## 6. Autonomía

- **El sitio.** Es estático en GitHub Pages: sin servidor, base de datos ni compilación. Con las fuentes propias ya no
  depende de Google en tiempo de ejecución.
- **Repositorio privado.**
  - La vigilancia diaria, el OCR y la vigilancia por texto completo hacen sus commits solos. El último fue el 24-XII-2026
    a las 19:36 UTC.
  - Mantiene el respaldo vespertino y la reanudación semanal.
  - Consumo de 2026-12: OCR 210/500 min, Actions 307/1500 min.
- **Repositorio público.** La vigilancia mensual abre una incidencia y no cambia datos.
- **Dependencias de la sesión.** Ningún script ni workflow usa rutas temporales de Claude ni de esta sesión; se buscó en
  ambos repositorios. El panel local escucha solo en `localhost`.
- **Coste.** Cero: sin dominios, servidores ni servicios de pago. Comunidad sigue desactivada.

## 7. Pruebas ejecutadas (resultados reales)

Véase la tabla final de la sección 11.

**No se pudieron realizar:**

- **Otros motores.** Firefox y WebKit no están instalados y no se instalaron. Solo se probó Chromium.
- **Dispositivos físicos.** Los perfiles «celular» son emulaciones de Chromium, no teléfonos reales.
- **Lectores de pantalla.** No hay ninguno disponible en este entorno.
- **Métricas de usuarios reales.** No hay seguimiento, por decisión de diseño.
- **Lighthouse.** No está instalado; se usaron mediciones propias equivalentes (FCP, LCP, CLS, TBT, bytes, CPU).
- **Vista previa en red local en Windows.** `scripts/vista-previa-celular.py` se probó en Linux con Python 3.8, 3.9,
  3.11, 3.12 y 3.13. El aviso del cortafuegos de Windows y una wifi real con un teléfono no se pudieron probar aquí.

## 8. Dependencias

- **Añadidas:**
  - `assets/fuentes/archivo.woff2`, `newsreader.woff2` y `newsreader-italic.woff2` (OFL, 229 KB en total);
  - `assets/geo/mundo.json` (Natural Earth, dominio público, 54 KB; 19 KB comprimido).
- **Eliminadas:** la dependencia de Google Fonts en tiempo de ejecución.
- **Sin cambios:** no hay paquetes npm nuevos ni pasos de compilación. Las herramientas de medición usan el Playwright
  ya existente.

## 9. Limitaciones y riesgos que quedan

- Las cifras son de laboratorio, con Chromium emulando un celular. En teléfonos reales y en otros navegadores pueden ser
  distintas.
- Si se añade una norma cuyo PDF esté en un portal nuevo (o que redirija a otro dominio), hay que añadir ese origen a
  `frame-src`. `npm run test:csp` avisa del primer caso; el segundo solo se detecta probando el PDF.
- Las fuentes son subconjuntos latinos. Un carácter fuera del subconjunto se muestra con la fuente del sistema.
- La confirmación de importación usa el diálogo nativo del navegador (`confirm`).
- Las compilaciones v1 retiradas siguen en el historial público (véase la sección 2).
- Muchos portales oficiales prohíben mostrar sus PDF dentro de otra página (`X-Frame-Options: SAMEORIGIN`). Esto no lo
  causa la CSP y ya ocurría antes.

## 10. Cómo revertir

- **No fusionar la rama:** `main` sigue intacto en 9ac54e7.
- **Fusionarla y deshacer una parte:** `git revert` del commit correspondiente.
  - 8c74a09: globo.
  - bd406c6: fuentes propias y CSP (revertirlo devuelve Google Fonts).
  - da308c6: errores y accesibilidad.
  - 0330bb4: correcciones del globo, CSP de la LOES y medición.
- **Ningún cambio toca datos guardados en los navegadores.** La importación nueva es más conservadora: pregunta antes
  de reemplazar.

## 11. Pruebas: resultado de la batería final

Ejecutada sobre el código final de la rama (Chromium 1440×900 y 390×844 emulado; 25-XII-2026):

| Prueba | Resultado |
|---|---|
| `test:content` | 7 ✓ |
| `test:cabecera` | 3 ✓ |
| `test:csp` | 20 ✓ |
| `test:compilaciones` | sin problemas (290 archivos) |
| `test:bloqueos` | 37 ✓ |
| `test:vistas` | 35 ✓ |
| `test:globo` | 39 ✓ |
| `test:usuario` | 198 ✓ |
| `test:estres` | todas superadas (sale con 0; 50 líneas de comprobación) |
| `test:lex` | 390 de 390 |
| `guardia_publica.py --todo` | 289 archivos, sin problemas |
| Auditoría de accesibilidad | 32 combinaciones; solo 2 enlaces dentro de una frase menores de 24 px (exentos) |
| Huellas de `biblioteca/` | 14 de 14 idénticas a la línea base |

Las tres pruebas nuevas del globo se ejecutaron también contra el código anterior, y fallan, como debe ser. Las
métricas de la sección 3 vienen de `scripts/medicion/medir.mjs`. Las láminas antes/después y las capturas del globo se
entregan aparte; no se suben al repositorio, para no aumentar su tamaño de forma permanente.

**Repetición del 29-XII-2026.** Tras el ajuste de los rótulos del globo (errores 15 a 17), sobre el código final:

- **Resultados.**
  - `test:globo`: 49 ✓. Hay 10 comprobaciones nuevas:
    - los rótulos no se pisan, ni en reposo ni con el globo girado, a 320 px y en un Pixel 7 emulado;
    - deslizar en vertical sobre el globo desplaza la página, y en horizontal lo gira.
  - `test:usuario`: 198 ✓.
  - `test:bloqueos`: 37 ✓.
  - `test:vistas`: 35 ✓.
  - `test:estres`: 50.
  - `test:content`: 7 ✓.
  - `test:cabecera`: 3 ✓.
  - `test:csp`: 20 ✓.
  - `test:compilaciones`: sin problemas.
  - `test:lex`: 390 de 390.
- **Con la vista previa en red local.** `test:globo`, `test:bloqueos` y `test:usuario` se repitieron con el sitio servido
  por `scripts/vista-previa-celular.py`. El resultado fue el mismo.
- **Las pruebas nuevas detectan los fallos.** Fallan con dos versiones alteradas del globo, como deben:
  - con `touch-action: none`, la página deja de desplazarse;
  - con la colocación anterior de los rótulos, se pisan y se salen del planeta.
- **Consumo.** La CPU del globo animado en escritorio es 13,6 % antes y 13,6 % después. Es la media de tres
  mediciones de 10 s.
