# Lex Studium

Biblioteca de estudio de Derecho ecuatoriano: 41 normas con sus fuentes institucionales, búsqueda sin tildes, filtros por materia y tipo, favoritos («Mis lecturas»), material compartido desde GitHub y un perfil local («Mi espacio»). Todo se guarda en el navegador; no hay backend ni registro. Comunidad aparece como «Próximamente» y el simulador está en pausa (`SIMULATOR_ENABLED = false` en `index.html`).

## Diseño Atlas

La rama `diseno/atlas-rediseno-total` rehace la interfaz desde cero: papel de timbre y tinta de sello, una sola hoja de estilos y la ficha de cada norma leída junto a la lista. Las decisiones están en [DESIGN.md](DESIGN.md).

## Estructura

| Archivo | Qué contiene |
| --- | --- |
| `index.html` | Página principal: la biblioteca visual (sala, estantería 3D, fichas, sala internacional) |
| `anterior.html` | Versión anterior de la app (antes `index.html`): esqueleto, datos jurídicos (protegidos) y JS de navegación, perfil y tema |
| `css/lex.css` | Única hoja de estilos: tokens, componentes y movimiento. Sin compilación |
| `library-view.js` | Lista de normas, ficha, sello de revisión y estantes |
| `campus.js` | Navegación, Escape, botón Atrás y enlaces `#norma-N` |
| `shared-files.js` | Material compartido (API pública de GitHub, carpeta `materiales/`) |
| `simulator-flow.js`, `learning-feedback.js` | Simulador en pausa; su CSS está en `legacy/`, sin cargar |
| `materiales/identidad/` | Newsreader y Public Sans (`.woff2`) con licencias OFL |

## Desarrollo y pruebas

Requiere Node y Playwright solo para las pruebas; la página es estática.

```sh
npm ci
npm run test:content   # protege normas, fuentes, fechas y notas (7 comprobaciones)
npm run test:lex       # suite completa; levanta su propio servidor
npm run test:bloqueos  # estante y lector (Original ↔ Texto) en celular y escritorio
npm run test:vistas    # vistas independientes, transiciones, posición y movimiento reducido
npm run test:globo     # globo de la Sala internacional: carga bajo demanda, animación, pausa y movimiento reducido
npm run test:cabecera  # el script de cabecera de las tres páginas coincide con scripts/cabecera.js y su huella CSP
npm run test:usuario   # recorrido de usuario: navegación, búsqueda, estantes, favoritos, apariencia, interrupciones, lector (marcadores y subrayados), casos límite y táctil
```

`test:lex` usa `CHROMIUM_PATH` si está definido; si no, busca Edge, Chrome o `/usr/bin/chromium`. `CHROMIUM_ARGS` añade argumentos al navegador. `test:bloqueos`, `test:vistas` y `test:globo` aceptan `LEX_URL` para probar el sitio publicado (por ejemplo `LEX_URL=https://cuentautmach-svg.github.io/lex-studium/`). Si no hay navegador: `npx playwright install chromium`. Guarda el informe en `docs/lex/informe.json` y las capturas en `docs/lex/capturas/`.

Cubre: funciones (41 normas, búsqueda, filtros, favoritos, material compartido con respuesta de GitHub simulada, perfil, tema, simulador desactivado), ficha a página completa por debajo de 1024 px (Escape, Atrás, Adelante, `#norma-N`), teclado, 9 anchos de 320 a 1920 px en claro y oscuro, contraste AA, texto ≥ 12 px, controles ≥ 44 px, `:hover` protegido, movimiento reducido, CLS y peso de carga.

Para abrirla a mano: `python -m http.server 4174 --bind 127.0.0.1` y visitar `http://127.0.0.1:4174/`.

Para probar una rama en el celular sin publicarla: `py scripts\vista-previa-celular.py` en Windows, o
`python3 scripts/vista-previa-celular.py` en macOS y Linux. El programa muestra la dirección que hay que abrir en un
teléfono conectado a la misma wifi. Solo escucha en la red local y no muestra carpetas ni archivos ocultos. Se apaga
solo a las dos horas. Si Windows pregunta, permite el acceso solo en «Redes privadas».

## Publicación

Se publica desde `main` con GitHub Pages y solo con autorización del propietario. Las normas y sus reformas deben contrastarse con las fuentes oficiales.

## Biblioteca visual (rama `diseno/biblioteca-visual`)

`biblioteca.html` es la nueva dirección artística: una sala de lectura con estantería en 3D, portadas ilustradas por materia (representaciones no oficiales), sala internacional y fichas con cronología. Lee las 41 normas desde `biblioteca/catalogo.json`, que se genera desde los datos protegidos de `index.html` sin modificarlos:

```sh
npm run build:catalog   # regenera biblioteca/catalogo.json
```

Los tratados de la sala internacional son una propuesta: su situación para Ecuador sigue pendiente de verificación con cada depositario. No se ha fusionado con `main`.


## Arquitectura de la página principal y del lector

Módulos ES servidos tal cual, sin compilación ni dependencias:

| Archivo | Responsabilidad |
| --- | --- |
| `js/nucleo/util.js` | Utilidades sin dependencias (`$`, `esc`, `norm`, `toast`, `enReposo`, almacenamiento `store`) |
| `js/nucleo/datos.js` | Validación de lo que guarda cada estudiante (`lexv2.*`) para migrar, importar y exportar; lista de textos del lector |
| `js/nucleo/etiquetas.js` | Cómo se nombra cada parte de una norma en el lector, las citas y Mi espacio |
| `js/biblioteca.js` | Página principal. Las secciones bajo el pliegue se construyen al acercarse, en reposo o cuando una acción las necesita |
| `js/lector.js` | Lector de texto: pintado por bloques, índice, búsqueda, subrayados, notas, marcadores |
| `js/lector/original.js` | Vista «Original» con PDF.js; se carga solo al abrirla |
| `js/vendor/pdfjs/` | PDF.js 4.10.38 sin modificar |
| `scripts/cabecera.js` | Script de cabecera incrustado en `index.html`, `lector.html` y `metodologia.html` (tema elegido, color de la barra del navegador, tema de lectura y vista pedida por la dirección, antes de la primera pintura). La CSP lo autoriza por su huella SHA-256: se edita aquí y `node scripts/cabecera.mjs` copia el código y actualiza la huella |

- **Añadir una norma al lector:** su texto en `biblioteca/textos/<id>.json` (scripts en `scripts/lector/`), el PDF oficial en `biblioteca/originales/<id>.pdf` y una entrada en `biblioteca/textos/indice.json`. No hace falta tocar el código.
- **Añadir una herramienta** (simulador, jurisprudencia, anotaciones): importa de `js/nucleo/` lo que necesite y guarda sus datos con `store` bajo el prefijo `lexv2.`. Para que Mi espacio los exporte e importe, se añade su validador en `clean` (`datos.js`); una clave sin validador no se importa.
- **Apariencia:** claro, oscuro o el del sistema se elige en Mi espacio › Preferencias (`lexv2.theme`; sin valor = sistema). No hay botón de tema en la barra superior.
- **Estabilidad visual:** lo que llega con los datos reserva su sitio antes (estantes, contador, filtros, resultados) y el texto del lector aparece ya colocado; mediciones en `docs/rendimiento/estabilidad-visual.md`.
- **Rendimiento:** solo se anima `transform` y `opacity`; el lector y la portada no construyen de golpe lo que no se ve; PDF.js pinta una página a la vez y cede el turno entre tramos.

## Página principal

Desde esta versión la biblioteca visual es `index.html`. La app anterior se conserva en `anterior.html` y sigue siendo la fuente de los datos protegidos (`npm run build:catalog` regenera `biblioteca/catalogo.json` desde ella). `biblioteca.html` redirige a la página principal conservando el enlace a la ficha (`#ficha-…`). Respaldo de la versión oficial previa: rama `respaldo/version-oficial-anterior`.
