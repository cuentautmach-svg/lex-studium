# Sistema visual de Lex Studium

**Una sala de lectura de noche.** Lex Studium es una biblioteca de estudio: se busca, se lee y se va a la fuente. La personalidad está en la estantería encuadernada, en la tipografía y en una marca propia. El resto de la interfaz se contiene: papel cálido, filetes y un solo acento por función.

## Marca

- **Emblema** (`assets/marca/emblema.svg`): el lomo de un libro granate con tejuelo dorado y las iniciales LS en Newsreader. Es el mismo objeto que llena la Sala, reducido a un signo.
- **Iconos de la aplicación** (`assets/marca/icono-*.svg` y `assets/icons/*.png`): el tejuelo con LS sobre granate plano. La versión *maskable* deja el dibujo dentro de la zona segura.
- **Imagen para compartir** (`assets/og/lex-studium-1200x630.jpg`): fotografía de la estantería real con el emblema y el lema. Se regenera con `node scripts/imagen-compartir.mjs`.

## Tokens (`css/base.css`)

`scripts/estilos.mjs` copia esta base al principio del `<style>` de `index.html`, `lector.html` y `metodologia.html`. `npm run test:estilos` comprueba que las tres copias son idénticas.

| | Claro | Oscuro |
| --- | --- | --- |
| Fondo `--bg` | `#F3F0E9` | `#0F0E0C` |
| Superficie `--bg2` / `--panel` | `#FDFCF9` / `#F8F6F0` | `#171513` / `#141210` |
| Tinta `--ink` | `#1B1915` | `#ECE6DA` |
| Tinta secundaria `--mute` | `#5D584F` | `#A7A094` |
| Filete `--line` | `#DBD5C9` | `#2B2824` |
| Dorado de texto `--gold` | `#7A5A1C` | `#D9B76E` |
| Acento (guardado, avisos) `--acc` | `#9A2B22` | `#E8846C` |

Colores de marca: granate `#5C1D22`, dorado `#D6B46A`, latón `#B8975A`, noche `#0F0E0C`. Todos los textos superan 5,5:1 de contraste sobre las tres superficies, en los dos modos.

El dorado se reserva para tres usos: los dorados de lomos y portadas, las signaturas (CON 01, PEN 03) y los subrayados de los accesos directos. No se usa en botones, fondos ni degradados.

## Tipografía

- **Newsreader** (variable, OFL): títulos, nombres de normas, lomos, portadas y lectura.
- **Archivo** (variable con anchura, OFL): interfaz, tejuelos, signaturas y rótulos de latón (versalitas con espaciado de .14em).
- Alojadas en `assets/fuentes/`, con fuentes de respaldo ajustadas a sus métricas para que el texto no salte al cargar.

## La Sala

- La Sala es siempre nocturna, también en modo claro: es una escena, no una superficie de la interfaz.
- **Lomos**: tela del color de su materia (paleta de encuadernación, `AREA` en `js/biblioteca.js`), sombreado cilíndrico, nervios con filetes dorados, tejuelo con la sigla y signatura al pie. El título se reparte en columnas medidas con la fuente real: primero 12 px, después 10,5 y 9,5 px. Un libro crece en anchura y, si una palabra no cabe, en altura, antes de recortar nada.
- **Cajas de archivo** para la jurisprudencia y los reglamentos, con ventana de latón y agujero de agarre.
- Los estantes se reparten con una partición lineal que equilibra su anchura. En escritorio caben enteros desde 1440 px. Por debajo, cada estante se desliza y un velo indica que hay más.

## Portadas y colecciones

- Las portadas son una colección tipográfica: tela con una trama tono sobre tono propia de la familia de materias, doble filete, tejuelo con el título y la marca «Representación no oficial». No usan ilustraciones, sellos ni símbolos institucionales.
- Las colecciones son vitrinas: tres libros sobre una balda fina y el texto debajo, sin tarjeta.
- El fichero de materias es un índice impreso de fichas, con el color de la tela en el canto y la signatura en dorado.

## Interfaz

- Controles rectangulares de esquinas suaves (8 px), no píldoras. Las materias y los organismos se eligen en un índice de pestañas sobre un filete.
- Cada pantalla tiene un solo botón principal.
- La ficha de una norma se lee junto al catálogo en escritorio y ocupa la página en el celular.

## Movimiento

- Todo `:hover` va dentro de `@media (hover: hover) and (pointer: fine)`.
- Curva `cubic-bezier(.23, 1, .32, 1)`. Solo se animan `transform` y `opacity`.
- Los lomos entran una vez. Terminada la entrada, la Sala pasa a `.asentado` y su animación se retira.
- `prefers-reduced-motion: reduce` lo apaga todo. Detalle y mediciones en `docs/rendimiento/animaciones.md`.

## Prohibiciones

Degradados decorativos en superficies de interfaz, tarjetas anidadas o repetidas, sombras sin función, glifos Unicode como iconos (los iconos son SVG de trazo), ilustraciones genéricas y cualquier imitación de sellos o escudos oficiales.

## Aplicación anterior

`anterior.html` conserva el sistema «Atlas» (`css/lex.css`): papel verdoso, Public Sans y un acento azul. `npm run test:lex` lo comprueba. No comparte tokens con el sitio actual.

## Pendiente de verificar

Safari en dispositivos reales, lectores de pantalla y teléfonos físicos de gama baja.
