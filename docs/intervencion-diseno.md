# Intervención de diseño y experiencia · rama `intervencion/diseno-experiencia`

Rama independiente creada sobre `intervencion/calidad-integral` (6768154, la versión de la solicitud #8). Nada de esto
está publicado ni fusionado. No se modificó ningún texto normativo, ninguna compilación pendiente ni el repositorio
privado; la vigilancia sigue igual y Comunidad sigue desactivada.

**Qué es laboratorio y qué no.** Todas las mediciones y recorridos se hicieron en un contenedor sin GPU, con Chromium sin
interfaz (celular emulado: Pixel 7) y con WebKitGTK por WebDriver. No hubo teléfonos ni personas reales. Los números
sirven para comparar la versión anterior con la nueva en las mismas condiciones, no para prometer tiempos en un teléfono.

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
| Títulos de lomo truncados («Jurispru…», CEDAW, LOOTUGS) | Sala | Medición con la fuente real, tres tamaños, el libro crece | `test:vistas` lomos · 1440 y celular |
| Bahía derecha vacía en ventanas altas | Sala | La Sala se asienta al terminar la entrada | `test:vistas` |
| Al saltar a un artículo, Safari/iPhone se detenía hasta 6.300 px lejos del destino (WebKit no tiene anclaje de desplazamiento) | Lector (también en la versión de la solicitud #8) | Reajuste por fotogramas hasta que la posición queda quieta | `test:webkit` (falla en la versión anterior, pasa en la nueva) |
| Desplazamiento de diseño al cargar el lector (CLS 0,023, introducido en esta rama) | Lector | La procedencia aparece junto con los datos | medición CLS 0,0004 |
| Mi espacio contaba notas y subrayados pero no los mostraba | Mi espacio | «Mis apuntes» | `test:vistas` mi espacio · apuntes |
| Cita con paréntesis anidados, difícil de pegar | Lector | Cita reescrita sin cambiar fechas ni fuentes | `perfiles.mjs` (docente) |
| Recuadro de foco sobre el título de la Sala internacional en WebKit | Portada | La regla existente para h1 se extiende a h2 y h3 | captura WebKit |
| Con cientos de normas la entrada de los lomos se alargaba segundos | Sala | Escalonado acotado a 80 lomos | prueba de escala |
| Colores del globo poco legibles sobre el mar nuevo (HCCH, OIT) | Globo | Paleta clara por organismo | `test:globo` |
| En el celular, la cabecera del lector llenaba la primera pantalla: no se veía ningún artículo | Lector | Procedencia plegable, aviso compacto, favorito como icono | `test:vistas` lector · celular |

## 4. Mediciones comparables

<!-- MEDICIONES -->

## 5. Recorridos por perfiles (laboratorio)

<!-- PERFILES -->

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

<!-- CRITICA -->

## 8. Limitaciones que permanecen

<!-- LIMITES -->

## 9. Propuesta para publicar

<!-- PROPUESTA -->
