# Intervención de diseño y experiencia · rama `intervencion/diseno-experiencia`

Rama independiente creada sobre `intervencion/calidad-integral` (6768154, la versión de la solicitud #8). Nada de esto
está publicado ni fusionado. No se modificó ningún texto normativo, ninguna compilación pendiente ni el repositorio
privado; la vigilancia sigue igual y Comunidad sigue desactivada.

**Qué es laboratorio y qué no.** Todas las mediciones y recorridos se hicieron en un contenedor sin GPU, con Chromium sin
interfaz (celular emulado: Pixel 7) y con WebKitGTK por WebDriver. No hubo teléfonos ni personas reales. Los números
sirven para comparar la versión anterior con la nueva en las mismas condiciones, no para prometer tiempos en un teléfono.

## 0. Segunda etapa: versión candidata a publicación

Lo pedido tras abrir la solicitud n.º 9: terminar las tres pantallas que no estaban al nivel comercial (ficha, catálogo y
metodología), enlaces propios por norma, carga progresiva de las normas extensas, avisos sin conexión, conservación de lo
guardado en las actualizaciones y una comparativa visual con lo publicado. Sigue sin publicarse ni fusionarse nada.

### Qué cambió

- **Ficha de la norma** (biblioteca y página propia): cabecera nocturna con la portada, la signatura y el estado; cuatro
  datos clave con su marca; índice lateral que sigue la lectura; ficha técnica por grupos; cronología (Constitución);
  fuentes, citas, notas y normas relacionadas sobre hilos finos, y «Cómo citarla» con copia en un toque. El marcado sale
  de un solo módulo (`js/nucleo/fichas.js`) que usan la biblioteca, las páginas propias y las imágenes para compartir.
- **Catálogo jurídico**: encabezado con las cifras de la Sala y el estado de las fichas, una sola barra de búsqueda y
  filtros (plegables en el celular, con contador), fichas con la materia en versalitas y el título en serifa, y una Lista
  con signatura, tipo y estado.
- **Metodología**: cabecera con la noche de la Sala, índice numerado que sigue la lectura (en el celular, tabla de
  contenido en dos columnas), apartados con su número en versalitas doradas, texto de lectura en Newsreader y el aviso
  legal como documento numerado con su versión. No cambia ningún texto.
- **Página propia por norma** (`normas/<nombre>/`, 62 páginas generadas por `scripts/paginas-normas.mjs`): título,
  descripción e imagen propias para WhatsApp y buscadores (`og:image` de 1200 × 630 con la portada de la norma), datos
  estructurados `Legislation` sin fechas inventadas, CSP propia y `sitemap.xml` con todas. Las direcciones son estables
  (`biblioteca/enlaces.json` conserva las anteriores) y «Copiar el enlace» de un artículo comparte
  `normas/coip/#art-2`, que lleva al artículo en el lector. GitHub comprueba en cada cambio que estén al día con el
  catálogo (paso nuevo de `guardia.yml`).
- **Carga progresiva** (lector): el texto se lee mientras llega y su primer bloque (40 partes) se pinta en cuanto está
  completo, con la cabecera, los avisos y el estado de la norma; el índice, las marcas, los ajustes y el paso de una parte
  a otra arrancan con el texto entero, y una búsqueda escrita mientras tanto se hace al terminar. El bloque provisional es
  idéntico al definitivo (prueba de regresión) y la página no salta al completarse. Con un enlace a un artículo
  (`#art-…`) o la vista Original se espera al texto entero, como antes. El texto que se usa es siempre `JSON.parse` del
  archivo completo: la lectura anticipada solo sirve para pintar antes y, si falla, se abandona sin afectar al texto.
- **Sin conexión, con fecha**: cada copia guardada lleva la fecha en que se guardó. Sin red, el lector dice «Copia
  guardada en este dispositivo el …» y que no se puede comprobar si el texto o su estado cambiaron; al volver la red
  compara la huella (ETag) de la copia con la del texto publicado, sin descargarlo, y dice si coincide o si hay una
  versión más reciente, con «Cargar la versión actual». La biblioteca y las páginas propias también dicen la fecha de lo
  que muestran. Una página propia nunca abierta lleva, sin red, a la ficha guardada en la biblioteca.
- **Conservación de lo guardado** (véase la tabla de errores): subrayados, notas y marcadores de partes que una versión
  nueva del texto renombre o retire ya no se borran; los subrayados cuyo inciso cambió se vuelven a situar por su texto y,
  si no se puede, no se pintan sobre un texto distinto; todo lo que una versión no puede mostrar aparece en el panel de
  marcas, «Guardado en una versión anterior del texto», con su texto y la opción de quitarlo a mano. Si la edición
  principal de una norma cambia (como pasó con la Constitución), se avisa de lo anotado en la otra edición. Las copias de
  seguridad admiten 2000 normas y nombres de partes futuros, y Mi espacio cuenta todas las ediciones con algo guardado.

### Errores encontrados y corregidos en esta etapa

| Error | Dónde | Corrección | Prueba |
| --- | --- | --- | --- |
| Subrayar o quitar un subrayado reescribía solo los visibles: los de partes que una versión nueva del texto hubiera renombrado o retirado se borraban en silencio (también en la versión publicada) | Lector | Se escribe siempre sobre todo lo guardado | `test:estres` actualizaciones |
| Un subrayado cuyo inciso cambió se pintaba sobre otro texto (mismas posiciones, texto distinto) | Lector | Se comprueba su texto; se vuelve a situar o no se pinta | `test:estres` actualizaciones |
| Marcadores y notas de partes retiradas: guardados pero invisibles, imposibles de quitar | Lector | Lista «Guardado en una versión anterior del texto» | `test:estres` actualizaciones |
| Importar una copia descartaba normas más allá de 300, favoritos más allá de 500, nombres de partes nuevos y colores de subrayado desconocidos | Mi espacio | Límites de escala y validación por forma, no por lista cerrada | `test:estres` exportar e importar |
| Mi espacio solo mostraba las ediciones del índice actual: lo anotado en una edición que dejara de ser la principal no se veía | Mi espacio | Toda edición con algo guardado | `test:estres` actualizaciones |
| Sin red, el lector mostraba una copia guardada sin decir de cuándo era | Lector, biblioteca | Fecha de la copia y comparación de huella al volver la red | `test:estres` sin conexión |
| Si la descarga del texto se cortaba, decía «esta norma todavía no tiene su texto» | Lector | «No se pudo descargar el texto… Volver a intentarlo» | `test:estres` carga progresiva |
| El bloque provisional se insertaba pero quedaba oculto hasta el final (introducido y corregido en esta etapa; la primera medición no comprobaba la visibilidad) | Lector | Visible desde el primer bloque; la medición exige `visibility: visible` | `test:estres` carga progresiva |
| Con el bloque provisional, la cursiva pedía 66 kB que competían con el texto en redes lentas (introducido y corregido) | Lector | Cursiva local hasta que llega el texto entero | lista de recursos en 3G |
| Las portadas de las imágenes para compartir cambiaban su huella en cada generación (número de trama global) | Imágenes | La huella ignora ese número | `test:normas` |
| «después del 30 may 2024» no cabía en la columna de fechas de la cronología y se montaba sobre la línea (también en la versión publicada; visto al revisar la comparativa) | Ficha | Las fechas no se parten por dentro; si no caben, pasan a dos líneas | `test:vistas`, escritorio y celular |

### Apertura de normas extensas (laboratorio)

`scripts/medicion/apertura-lector.mjs`, mediana de tres cargas en frío por caso, la misma máquina y el mismo método para
las dos versiones (antes: 1b26e23, sin carga progresiva). Primer texto: el primer artículo en pantalla y visible.
Celular: Pixel 7 emulado, CPU ÷4; 4G lento: 1,6 Mbit/s y 150 ms; 3G: 400 kbit/s y 400 ms.

| Norma · perfil | Primer texto visible | Lector completo |
| --- | --- | --- |
| COIP · 4G lento | 2,48 s → **1,27 s** | 2,42 s → 2,41 s |
| COIP · 3G | 8,88 s → **3,86 s** | 8,82 s → 8,84 s |
| Constitución · 4G lento | 2,17 s → **1,27 s** | 2,12 s → 2,09 s |
| Constitución · 3G | 7,53 s → **3,84 s** | 7,48 s → 7,50 s |
| COIP · escritorio | 0,12 s → 0,16 s | 0,11 s → 0,15 s |

El texto legible llega en la mitad de tiempo o menos en redes lentas; el lector completo tarda lo mismo, porque el límite
es descargar 185 kB comprimidos. En escritorio la diferencia es de centésimas.

### Comparativa visual

Un PDF de 42 láminas, entregado aparte (13 MB; no se guarda en el repositorio): las mismas pantallas en la versión
publicada (`main`, 9ac54e7: 31 capturas) y en la propuesta (esta rama: 35; las cuatro de más son las páginas propias, que
no existen en la publicada), con Chromium a 1440 × 900 y un celular emulado de 390 × 844 a 2×, en claro y en oscuro:
Sala, Catálogo, Sala internacional, Mi espacio, fichas de la Constitución y del COIP, lector (Constitución, COIP y
documento original), metodología, norma inexistente y páginas propias. La versión publicada pide sus tipografías a Google
Fonts; para comparar en igualdad se sirven en local los mismos archivos. Son capturas de laboratorio, no de teléfonos
reales. Se repite así (las salidas, fuera del repositorio):

```
mkdir -p ../cmp-pub && git archive origin/main | tar -x -C ../cmp-pub
node scripts/medicion/comparativa.mjs --raiz ../cmp-pub --salida ../cmp/publicada --fuentes-google assets/fuentes
node scripts/medicion/comparativa.mjs --raiz . --salida ../cmp/propuesta
python3 -I scripts/medicion/laminas.py ../cmp/publicada ../cmp/propuesta ../cmp/laminas assets/fuentes \
  "main, versión 9ac54e7" "intervencion/diseno-experiencia, versión <commit>" "<fecha>"
```

### Pruebas de esta etapa

Nuevas: grupo 10 de `test:usuario` (páginas propias) y, en `test:estres`, «carga progresiva del texto en red lenta»,
«actualizaciones: lo guardado se conserva» (incluye exportar e importar la copia) y las comprobaciones de fecha y huella
de «sin conexión»; en `test:vistas`, que ninguna fecha de la cronología desborde su columna. El servidor de pruebas
envía ETag, como GitHub Pages.

Resultados sobre 9419137 (todas las suites): `test:usuario` 214 ✓, `test:estres` 91 ✓, `test:vistas` 60 ✓,
`test:bloqueos` 37 ✓, `test:globo` 49 ✓, `test:webkit` 8 ✓ y `test:lex` 390 ✓, sin ningún fallo; `test:cabecera`,
`test:estilos`, `test:csp`, `test:normas`, `test:content` y `test:compilaciones`, sin problemas. Tras la corrección de
la cronología (f9f827b) se repitieron las afectadas: `test:vistas` (con las dos comprobaciones nuevas), `test:usuario`,
`test:webkit` y las rápidas, sin fallos. Las comprobaciones de GitHub pasan en la rama. No se probó Firefox (no está en
el entorno) ni ningún teléfono real.

## 1. Vista previa funcional

Sin publicar nada ni contratar servicios, igual que para la solicitud #8:

1. Descarga el ZIP de la rama: `https://github.com/cuentautmach-svg/lex-studium/archive/refs/heads/intervencion/diseno-experiencia.zip`
   y descomprímelo.
2. En esa carpeta: `py scripts\vista-previa-celular.py` (Windows) o `python3 scripts/vista-previa-celular.py`.
3. Abre en la computadora la dirección `http://localhost:…` que muestra, y en el teléfono (misma wifi) la dirección
   `http://192.168.…` y el código que indica. Cierra la ventana para apagarlo. Solo escucha en tu red local.

Qué probar en el teléfono (cinco minutos): la estantería (ningún título cortado), sacar un libro y ver su portada; la Sala
internacional (Ecuador, Galápagos y Quito; girar el globo y seguir bajando); abrir la Constitución y el COIP (el artículo
1 en la primera pantalla; «Leer el aviso completo»; la barra inferior con Índice y Buscar); buscar «140» en el COIP;
subrayar y anotar; ver «Mis apuntes» en Mi espacio; el menú «…» de un artículo («Copiar la cita», «Compartir el
artículo»). La lectura sin conexión solo puede probarse en la dirección `localhost` o, ya publicada, en GitHub Pages
(los navegadores la exigen segura).

## 2. Qué cambió

### Identidad visual
- **Emblema propio**: lomo granate con nervios dorados y el monograma «LS» trazado con Newsreader; favicon e iconos de
  instalación coherentes. Sustituye al icono genérico.
- **Paleta cálida con contraste medido**: papel y negro cálido, granate como acento, dorado reservado a filetes, tejuelos
  y el emblema (no a botones ni degradados). Los grises azulados heredados se eliminaron también del lector.
- **Una sola base de estilos** (`css/base.css`, copiada en línea por `scripts/estilos.mjs`; `npm run test:estilos` impide
  que las páginas diverjan).
- **Estantería encuadernada**: lomos con nervios, tejuelos con la sigla y títulos en Newsreader medidos con la fuente
  real; el libro crece antes de truncar (ningún título cortado a 1440 px ni en el celular, con prueba de regresión).
- **Portadas tipográficas** de colección (tela con trama por materia, doble filete, tejuelo, «Representación no
  oficial») en lugar de ilustraciones genéricas.
- **Menos tarjetas**: colecciones como vitrinas sobre un estante, fichero de materias como índice impreso de fichas,
  controles rectangulares y materias como pestañas.
- **Imagen para compartir** nueva (la estantería real con el emblema), con su generador.
- **Mi espacio sin esferas doradas**: el retrato de la cabecera y el de la portada de Mi espacio son un anillo fino de
  latón con las iniciales en Newsreader, en lugar de un círculo con degradado dorado.

### Sala internacional y globo
Mar con volumen y oscurecimiento del limbo, tierra opaca de contraste sobrio, Ecuador en dorado, Galápagos señaladas con
un anillo, arcos claros por organismo y noche cálida. Segundo escalón de rendimiento: si el equipo sigue lento tras el
modo ligero, baja la densidad de píxeles (1,25) en lugar de perder fluidez. Datos de Natural Earth (dominio público,
documentado en `assets/geo/LEEME.md`).

### Lector
- **Primera pantalla útil**: la procedencia y las reformas conocidas pasan a un desplegable; el aviso sobre el texto
  sigue siempre visible. En el celular, el artículo 1 aparece en la primera pantalla.
- **Aviso largo plegable** (compilación propia, solo celular): el mismo texto, con «no oficial» y la vigencia juntas al
  principio; «Leer el aviso completo» lo despliega. Los lectores de pantalla lo leen entero.
- **Una mano**: Índice y Buscar también en la barra inferior, junto a anterior y siguiente.
- **Compartir el artículo** con la hoja nativa del teléfono (WhatsApp, correo…): cita y enlace.
- **Cita limpia**: sin paréntesis anidados; de una compilación da versión, fecha y sus dos fechas de corte.
- **Salto estable en Safari/iPhone** (véase errores).
- **Última posición**: «Continuar donde lo dejaste» comprobado con prueba de regresión.
- **Diferenciación** entre «Compilación no oficial de Lex Studium» y «Facsímil del Registro Oficial» en la etiqueta, el
  aviso y la cita.

### Mi espacio
**Mis apuntes**: por cada norma, las notas y los subrayados en el orden del texto, con su color y enlace al artículo, para
repasar sin abrir el lector (antes solo se contaban: «1 nota · 2 subrayados»).

### Plataforma
- **Lectura sin conexión** (`sw.js`): la red manda; solo sin conexión se sirve lo ya abierto en ese dispositivo (hasta
  80 lecturas), con un aviso. No guarda los PDF ni el visor de PDF. Sin seguimiento ni servicios externos.
- **Enlaces compartidos**: tarjeta propia en el lector y completa en metodología.
- **Buscadores**: datos estructurados `WebSite` y `sitemap.xml`.

## 3. Errores encontrados y corregidos

| Error | Dónde | Corrección | Prueba |
| --- | --- | --- | --- |
| Títulos de lomo truncados («Jurispru…» y otros) | Sala | Medición con la fuente real, tres tamaños, el libro crece | `test:vistas` lomos · 1440 y celular |
| Bahía derecha vacía en ventanas altas | Sala | La Sala se asienta al terminar la entrada | `test:vistas` |
| Al saltar a un artículo, Safari/iPhone se detenía hasta 6.300 px lejos del destino (WebKit no tiene anclaje de desplazamiento) | Lector (también en la versión de la solicitud #8) | Reajuste por fotogramas hasta que la posición queda quieta | `test:webkit` (falla en la versión anterior, pasa en la nueva) |
| Desplazamiento de diseño al cargar el lector (CLS 0,023, introducido en esta rama) | Lector | La procedencia aparece junto con los datos | medición CLS 0,0004 |
| Mi espacio contaba notas y subrayados pero no los mostraba | Mi espacio | «Mis apuntes» | `test:vistas` mi espacio · apuntes |
| Cita con paréntesis anidados, difícil de pegar | Lector | Cita reescrita sin cambiar fechas ni fuentes | `perfiles.mjs` (docente) |
| En la vista Original de escritorio, el pie de página saltaba al llegar las páginas del PDF (CLS 0,13, también en la versión anterior) | Lector | El área de lectura ocupa al menos una pantalla | medición CLS 0,0005 |
| «Texto no disponible» encajonado en la columna del índice (280 px) | Lector | Ancho de lectura completo | captura |
| Dos saltos seguidos devolvían la vista al primero (carrera introducida en esta rama y corregida) | Lector | Cada salto anula el reajuste anterior | `test:vistas`, `test:webkit` |
| La Sala se maquetaba entera dentro de su construcción (regresión de esta rama, +345 ms con CPU ÷6) | Sala | Medición agrupada y aplazada al fotograma siguiente | medición: +164 ms |
| Recuadro de foco sobre el título de la Sala internacional en WebKit | Portada | La regla existente para h1 se extiende a h2 y h3 | captura WebKit |
| Con cientos de normas la entrada de los lomos se alargaba segundos | Sala | Escalonado acotado a 80 lomos | prueba de escala |
| Arcos y sedes del globo poco legibles sobre el mar más oscuro | Globo | Versión clara de cada color por organismo | `test:globo` |
| Con equipos lentos, el modo ligero del globo no bastaba | Globo | Segundo escalón: densidad de píxeles reducida, marcada en `data-densidad` | `test:globo` |
| En el celular, la cabecera del lector llenaba la primera pantalla: no se veía ningún artículo | Lector | Procedencia plegable, aviso compacto, favorito como icono | `test:vistas` lector · celular |

## 4. Mediciones comparables

`scripts/medicion/medir.mjs`, misma máquina, misma sesión, una versión tras otra y sin otra carga: «antes» es la
versión de la solicitud #8 (6768154) y «después», esta rama. Mediana de dos repeticiones. Escritorio: 1440 × 900.
Celular lento: 390 × 844, CPU dividida por cuatro y red de 1,6 Mbit/s con 150 ms de latencia. INP de laboratorio:
interacciones simuladas, no usuarios.

| Página · perfil | LCP ms | CLS | TBT ms | kB | INP lab ms | nodos | MB de JS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| sala · escritorio | 188 → 226 | 0 → 0 | 0 → 0 | 290 → 294 | 104 → 124 | 1721 → 1144 | 3.4 → 3.2 |
| tratados · escritorio | 136 → 136 | 0 → 0 | 0 → 0 | 343 → 347 | 84 → 60 | 1438 → 1125 | 3.2 → 3.4 |
| lector · Texto · escritorio | 184 → 166 | 0.0004 → 0.0004 | 0 → 0 | 328 → 333 | 28 → 24 | 9036 → 9058 | 8.9 → 9.1 |
| lector · Original · escritorio | 166 → 164 | 0.1304 → 0.0005 | 0 → 0 | 2069 → 2074 | 36 → 32 | 9288 → 9310 | 8.7 → 8.7 |
| sala · celular lento | 530 → 502 | 0.0002 → 0.0001 | 4 → 131 | 290 → 294 | 268 → 204 | 1697 → 1120 | 3.5 → 3.3 |
| tratados · celular lento | 516 → 492 | 0 → 0 | 566 → 129 | 343 → 347 | 76 → 132 | 1414 → 1101 | 4.1 → 4.2 |
| lector · Texto · celular lento | 2206 → 2164 | 0.0009 → 0.0005 | 67 → 42 | 328 → 333 | 88 → 60 | 9036 → 9059 | 4.5 → 4.5 |
| lector · Original · celular lento | 2152 → 2158 | 0.0009 → 0.0005 | 38 → 53 | 431 → 436 | 16 → 16 | 9036 → 9059 | 6.7 → 6.9 |

Lectura de la tabla:
- **CLS de la vista Original: de 0,13 a 0,0005.** Era un fallo que ya estaba en la versión anterior (sección 3).
- **Sala, celular lento: el bloqueo total sube de unos 5 ms a 109–153 ms**, por la medición de los títulos de los lomos
  con la fuente real. Sigue por debajo de 200 ms, el umbral habitual de «bueno». En cambio, en la Sala internacional baja
  de 418–714 ms a 116–142 ms.
- **Menos nodos en la Sala** (1721 → 1144) y en la Sala internacional (1438 → 1125).
- El peso apenas cambia: 4 a 5 kB más por página (estilos compartidos y emblema).
- **Reposo:** la Sala y el lector no gastan CPU en reposo (0,01 %). La Sala internacional usa en torno al 14 % durante
  los primeros segundos del giro del globo, igual que antes, y vuelve al 0,01 % al detenerse (medido a los 50-60 s).

**Globo** (`fps-globo`, Pixel 7 emulado, 5 s, tres repeticiones; cuadros en 5 s · mediana · percentil 95 del cuadro):

| CPU | Antes | Después |
| --- | --- | --- |
| normal | 295-300 · 16,7 ms · 16,8 ms | 295-300 · 16,7 ms · 16,8 ms |
| ÷4 | 110-118 · 16,7 ms · 150 ms | 109-146 · 16,7 ms · 100-150 ms |
| ÷6 | 21-28 · 183-250 ms · 233-283 ms | 23-30 · 167-217 ms · 183-250 ms |

Sin GPU, la mayor parte del tiempo es rasterizado por software («(program)» 2,6 s de 3 s con CPU ÷4); el JavaScript del
globo, unos 250 ms. No representa un teléfono real.

**Escala** (catálogo sintético, CPU ÷4, Pixel 7):

| Caso | Listo | Otros |
| --- | --- | --- |
| Sala con las 50 normas actuales | 0,88 s | asentada 2,1 s · 1120 nodos |
| Sala con 500 normas | 1,87 s | asentada 3,4 s · 2989 nodos |
| Lector del COIP (798 artículos) | 0,62–0,69 s | salto al art. 700: 0,33 s · búsqueda: 0,39 s · 3,1 MB |
| Lector con 5000 artículos | 1,1 s | salto: 1,06 s · búsqueda: 1,5 s (82 resultados) · 10,7 MB |

La arquitectura aguanta 500 normas y documentos de miles de artículos sin cambios de fondo. Con cientos de sentencias,
el límite será el tamaño de cada archivo JSON en conexiones lentas, no el código: la solución (índice más tramos) está en
la propuesta.

**WebKit** (`npm run test:webkit`, WebKitGTK 2.52.6): Sala, lomos sin desbordes, globo, lector, búsqueda, enlaces a
artículos, dos saltos seguidos y vista Original: todo correcto tras el arreglo del salto. Con la versión anterior, la
búsqueda de «76» y el enlace a `#art-140` fallaban (el artículo quedaba a 1495 y 6302 px del borde superior).

## 5. Recorridos por perfiles (laboratorio)

`scripts/medicion/perfiles.mjs` recorre seis perfiles en un Pixel 7 emulado (Chromium), con la versión de la solicitud
#8 («antes») y la de esta rama («después»). Son simulaciones automáticas, no personas.

| Perfil | Tarea | Antes | Después |
| --- | --- | --- | --- |
| Primer semestre | De la portada al art. 1 de la Constitución | 2 toques; el artículo 1 **no** se veía en la primera pantalla del lector | 2 toques; el artículo 1 en la primera pantalla |
| Abogado | De la portada al art. 140 del COIP | 4 toques y «coip», «140»; llega | igual; llega |
| Examen | Subrayar, marcar y anotar el art. 76 y encontrarlo en Mi espacio | la nota **no** aparecía en Mi espacio (solo «1 nota») | la nota y el subrayado aparecen en «Mis apuntes», con enlace |
| Docente | Copiar la cita del art. 76 | cita con paréntesis anidados | cita limpia: versión, fecha y fechas de corte |
| Gama baja (CPU ÷6) | Ver la estantería y el texto del COIP | ver tabla siguiente | ver tabla siguiente |
| Conexión lenta (3G, 400 kbit/s) | Ver la estantería y el texto del COIP | estantería 5,9 s · texto 9,6 s | estantería 6,0 s · texto 9,4 s |

**Gama baja, medido con cuidado.** Una sola pasada del recorrido daba la versión nueva bastante más lenta. Diez
repeticiones alternadas, cada una con un navegador nuevo (medianas, CPU ÷6, sin GPU):

| | Antes | Después |
| --- | --- | --- |
| Lector del COIP: primer contenido | 350 ms | 366 ms |
| Lector del COIP: texto en la página | 758 ms | 810 ms |
| Sala: primer contenido | 376 ms | 430 ms |
| Sala: lomos en la página | 638 ms | 801 ms |

Al medir así apareció una regresión que yo mismo había introducido: el desvanecido de los estantes obligaba a maquetar la
Sala entera dentro de su construcción. Corregido, la diferencia bajó de +345 ms a +164 ms. Lo que queda es el coste de los
lomos encuadernados (más elementos y más pintura, sin GPU) y de unos 7 kB más de estilos compartidos. Con la CPU normal
son 24 ms (93 → 117 ms); en el lector, ninguno (98 → 99 ms). Lo acepto a cambio del resultado visual, pero conviene comprobarlo en un teléfono de gama baja real.

## 6. Referencias estudiadas y qué se tomó

- **EUR-Lex**: los textos consolidados advierten que no tienen efecto jurídico y marcan cada modificación. Tomado: aviso
  siempre visible, procedencia a un toque, cita con fechas de corte.
- **Apple Books**: temas de lectura y espaciado como ajustes de primera clase; navegación mínima. Tomado: temas Papel,
  Sepia y Noche cálida, controles al alcance del pulgar.
- **Gallica**: distingue el «modo texto» (OCR) del facsímil y da enlaces permanentes. Tomado: Texto / Original y la
  etiqueta «Facsímil del Registro Oficial» frente a «Compilación no oficial».
- **vLex**: versiones, cambios y «citado en». Preparado: el lector separa por artículo texto, reformas, vigencia,
  derogación y jurisprudencia, para presentar más adelante reformas y sentencias sin rediseñar.
- **Europeana y Google Arts & Culture**: no se consultaron en esta sesión; solo se usaron patrones conocidos (colecciones
  como vitrinas, imagen protagonista). No se copió ninguna interfaz.

## 7. Evaluación crítica del resultado

**Qué se veía amateur o genérico antes, y qué se hizo.**

| Antes | Por qué restaba | Ahora |
| --- | --- | --- |
| Icono de libro genérico como logotipo | Cualquier plantilla lo trae; no se reconoce en una pestaña ni en la pantalla de inicio | Emblema propio: un lomo con nervios y el monograma, el mismo objeto que la estantería |
| Grises azulados y dorado en botones, círculos y degradados | El dorado repartido por todas partes deja de significar algo; el azul frío contradice el papel | Dorado solo en filetes, tejuelos y el emblema; granate como acento; negro cálido |
| Lomos con títulos truncados y libros de anchura arbitraria | Una biblioteca con rótulos cortados parece descuidada | Medidos con la fuente real; ninguno truncado |
| Portadas ilustradas | Parecían generadas; no decían de qué tipo de obra se trataba | Encuadernación tipográfica por colección, sobria y coherente con la estantería |
| Tarjetas con sombra para colecciones, materias y catálogo | El patrón más repetido de las interfaces generadas | Vitrinas, fichero impreso y filas; sin sombras de tarjeta |
| En el celular, el lector abría con cuatro párrafos de procedencia y ningún artículo | La primera impresión de una herramienta de lectura era un aviso | El artículo 1 en la primera pantalla; la procedencia, a un toque |

**Lo que está bien resuelto.** La Sala tiene una identidad que no se confunde con otra plataforma: la estantería nocturna,
los lomos encuadernados y el globo forman un mismo mundo, sin efectos de relleno. El lector cumple su función principal:
abre rápido, salta bien a cualquier artículo (ahora también en Safari), se maneja con el pulgar y nunca oculta que el texto
no es oficial. La diferencia entre compilación propia y facsímil histórico se ve en la etiqueta, en el aviso y en la cita.

**Lo que todavía no está al nivel de una plataforma comercial** (revisado en la segunda etapa, con la comparativa).
- **La ficha, el catálogo y la metodología**, que en la primera entrega eran planos, ya comparten la identidad de la Sala:
  la ficha dice en la primera pantalla qué es la norma, en qué estado está y qué se puede hacer; el catálogo tiene
  cabecera, una sola barra de filtros y portadas de la misma encuadernación que los lomos; la metodología tiene índice y
  tipografía de lectura. Lo que les queda: la ficha de la Constitución sigue siendo larga, sobre todo en el celular,
  porque la cronología ocupa casi la mitad; el catálogo es una cuadrícula ordenada, no un índice temático para explorar
  (eso sería el Índice Normativo, que sigue en espera), y sus portadas, todas de la misma encuadernación, se distinguen
  por el color de la colección y el título, no por una imagen; la metodología se lee mejor, pero sigue siendo un texto
  largo por naturaleza.
- **En 3G, el lector completo** (índice, búsqueda y anotaciones) sigue esperando a que llegue el texto entero, unos 9 s
  en el COIP, aunque el primer bloque ya se lea a los 4 s.
- **El globo** tiene presencia y realismo suficientes para su función, pero sigue siendo lo más costoso de la página. En el
  laboratorio sin GPU da 60 cuadros por segundo con la CPU normal, 22-29 con la CPU dividida por cuatro y solo 5-6 con la
  CPU dividida por seis, donde pasa al modo ligero. Falta medirlo en un teléfono de gama baja real.
- **La identidad depende de dos tipografías web** (Newsreader y Archivo, alojadas en el propio sitio): con conexión lenta
  se ve primero una de respaldo ajustada a sus medidas.
- **No hay todavía presentación de jurisprudencia ni de reformas por artículo** en el lector: la estructura está preparada,
  pero hasta que haya contenido aprobado no se puede juzgar el diseño de esa parte.

**Juicio de conjunto.** Lex Studium ya no parece una plantilla: tiene una identidad propia, sobria y reconocible, que
desde la segunda etapa se mantiene también en la ficha, el catálogo, la metodología y la página de cada norma. Su lector
resuelve bien lo esencial (abrir, encontrar, leer, anotar y citar) y ya no pierde lo anotado cuando cambia un texto. A mi
juicio, por las capturas de laboratorio, las pantallas principales ya tienen el acabado visual de una plataforma
comercial. Para afirmarlo sin reservas no falta diseño: faltan la prueba en teléfonos reales y contenido aprobado que
mostrar (jurisprudencia, reformas por artículo). La aprobación visual es tuya.

## 8. Limitaciones que permanecen

- **Ningún dispositivo físico.** Celular emulado en Chromium (Pixel 7) y WebKitGTK en Linux. WebKitGTK comparte el motor de
  maquetación con Safari, pero no su capa de sistema, su pantalla ni sus gestos: el iPhone real sigue sin comprobar.
- **Firefox no se probó.** En este contenedor solo se instala como paquete snap, que no funciona aquí.
- **Sin GPU.** Las cifras del globo miden rasterizado por software; en un teléfono real con GPU deberían ser mejores, pero
  no está comprobado.
- **Conexión lenta.** Con 3G emulado (400 kbit/s), el primer bloque del COIP ya se lee a los 3,9 s, pero el lector
  completo (índice, búsqueda y anotaciones) sigue esperando a los 185 kB comprimidos del texto entero: unos 8,8 s. Partir
  cada norma en índice y tramos lo bajaría; no se hizo porque cambia cómo se publican los textos.
- **Buscadores y WhatsApp por norma.** Resuelto con las páginas propias (`normas/<nombre>/`). El lector sigue sin
  indexarse (`noindex`, a propósito) y un artículo compartido usa la tarjeta de su norma, no una propia. Cómo se ve la
  tarjeta en WhatsApp real solo se podrá comprobar una vez publicada (WhatsApp lee la página desde internet).
- **Sin conexión.** Solo funciona en direcciones seguras (GitHub Pages o `localhost`); en la vista previa por wifi
  (`http://192.168…`) el teléfono no lo activará. Los PDF originales no se guardan para leer sin conexión.
- **WCAG 2.2 AA como referencia**, no como conformidad: contraste medido, foco, teclado y lectores de pantalla en lo
  probado; no hubo auditoría con personas que usan tecnologías de apoyo.
- **Las cifras de rendimiento son de laboratorio** y sirven para comparar versiones, no para prometer tiempos.

## 9. Propuesta para publicar

1. **Primero, la solicitud #8.** Esta rama parte de `intervencion/calidad-integral`; conviene fusionar antes aquella
   (tras tu prueba en el teléfono) para revisar aquí solo el diseño.
2. **Aprobación visual** con la comparativa (PDF) y, para verla en movimiento, con la vista previa de la sección 1 en el
   teléfono: la Sala, un libro y su ficha, el catálogo, el globo, la Constitución y el COIP, «Mis apuntes», la página
   propia de una norma (`normas/coip/`) y la metodología. Si puedes, prueba también en un iPhone: es la parte que solo se
   ha comprobado con WebKitGTK.
3. **La solicitud n.º 9 ya está abierta como borrador**, de `intervencion/diseno-experiencia` hacia `main`. Cuando la
   apruebes, pulsa «Ready for review» en GitHub. Las comprobaciones (guardia, verificación, contenido y páginas propias)
   se ejecutan solas en cada cambio y hoy pasan.
4. **Fusión por ti**, tras revisar la solicitud. GitHub Pages publica en unos minutos. El trabajador sin conexión se
   instala en la primera visita y se actualiza solo; si algo fallara, revertir la fusión lo retira en la visita siguiente.
5. **Comprobación tras publicar** (5 minutos): abrir el sitio; compartir por WhatsApp el enlace de una norma (por
   ejemplo, `…/normas/coip/`) y ver su tarjeta propia; abrir una norma, ponerse en modo avión y volver a abrirla: debe
   decir de qué fecha es la copia. Los buscadores tardarán días o semanas en incorporar las páginas nuevas.

No incluye ninguna compilación pendiente, ningún cambio de texto normativo ni ninguna de las decisiones H1–H6.

**Siguiente etapa propuesta** (sin coste, cuando lo decidas): el diseño editorial de los PDF propios que dejamos
pendiente y, si hace falta, textos partidos en tramos para que también el índice y la búsqueda lleguen antes en
conexiones lentas.
