# Lector jurídico por artículos · Estudio de viabilidad

Fase 2, 14 de diciembre de 2026. Es solo un estudio: no se implementó nada.

## Conclusión

Es **viable sin servidor, sin dependencias nuevas y sin cambiar la identidad visual**. El sitio seguiría siendo estático en GitHub Pages.

El obstáculo principal no es técnico, sino **documental**: no hay textos consolidados oficiales. Hay que decidir qué texto se carga y cómo se mantiene. Se recomienda un piloto con 3 normas antes de ampliar.

## 1. Fuentes de texto

| Fuente | Ventaja | Problema |
|---|---|---|
| Facsímil del Registro Oficial (Asamblea, algunas normas) | Texto oficial | Solo el texto original, sin reformas. Hay normas sin facsímil disponible. PDF a dos columnas, difícil de extraer |
| Compilaciones de la Defensoría Pública (Ediciones Legales/FielWeb) | Texto con reformas, notas por artículo («Reformado por el Art. 1 de la Ley s/n, R.O. 107-S, 24-XII-2019») | No oficiales; derechos de la editorial sobre la compilación (ver §2) |
| PDF de ministerios (SRI, Ministerio de Producción, etc.) | Portal oficial | Cortes antiguos (2011–2019), formatos diversos |

Prueba hecha: del PDF del COIP de la Defensoría (352 páginas) se extrae el texto con `pdftotext`. El patrón `Art. N.-` aparece 894 veces y separa los artículos limpiamente. El texto completo pesa 1,07 MB, y 275 KB comprimido con gzip.

## 2. Derechos de reutilización

- **El texto de las normas es libre.** El art. 107 del Código Orgánico de la Economía Social de los Conocimientos (RO S 899, 9-dic-2016, facsímil verificado) dice: «No son objeto de protección las disposiciones legales y reglamentarias, los proyectos de ley, las resoluciones judiciales, los actos, decretos, acuerdos, resoluciones, deliberaciones y dictámenes de los organismos públicos, y los demás textos oficiales de orden legislativo, administrativo o judicial, así como sus traducciones oficiales».
- **La compilación puede estar protegida.** El art. 104, num. 2, del mismo Código protege las «colecciones de obras, tales como enciclopedias, antologías o compilaciones y bases de datos de toda clase, que por la selección o disposición de las materias constituyan creaciones intelectuales originales». Las notas editoriales, concordancias y la disposición de FielWeb pueden quedar cubiertas.
- **La licencia de la Defensoría es ambigua.** Su repositorio dice que sus ítems se distribuyen bajo licencia Creative Commons, pero los PDF son de una editorial privada. No conviene apoyarse en esa licencia sin confirmarla.
- **Recomendación:**
  - Cargar el texto normativo y quitar las notas y concordancias editoriales.
  - Citar siempre la fuente y el corte.
  - Preferir facsímiles oficiales cuando existan.
  - Antes de publicar, consultar a la Defensoría Pública sobre el uso de sus compilaciones. Es una decisión tuya.

## 3. Arquitectura propuesta

- **Datos:** un archivo JSON por norma (`biblioteca/textos/n3.json`), generado una sola vez y fuera de línea a partir del PDF, con:
  - metadatos: fuente, corte, estado tomado de `verificacion.json`;
  - índice: libros, títulos, capítulos;
  - artículos: número, epígrafe, texto y nota de reforma, si es texto oficial.
  - El script de conversión vive en `scripts/` y no se publica.
- **Carga:** solo al abrir una norma (carga diferida). GitHub Pages sirve los archivos comprimidos: unos 200–300 KB para el COIP y menos de 100 KB para leyes medianas. Primera visita a la biblioteca: sin cambio de peso.
- **Búsqueda:** en el navegador, dentro de la norma abierta. Por número («art. 150», «150.1») va directo al artículo. Por palabras se usa un índice sin tildes construido al cargar (milisegundos para 900 artículos). No hace falta una biblioteca externa.
- **Lectura por artículos:** cada artículo con ancla propia (`#ficha-n3/art-150`) para enlazar, citar y continuar la lectura.
- **Índice interactivo:** árbol de libros, títulos y capítulos, con el mismo estilo de las fichas actuales.
- **Subrayado, notas y marcadores:** en el dispositivo, con las mismas claves `lexv2.` y la misma copia de seguridad (exportar/importar) que ya existe. Se guardan por norma, artículo y rango de texto. Si el texto cambia con una reforma, se avisa al usuario de que una nota quedó en un artículo modificado.
- **Continuar la lectura:** la última norma y el último artículo leídos, en `localStorage`.
- **Copiar cita:** la función «Cómo citar» ya existente, con el artículo añadido: «Código Orgánico Integral Penal, art. 150, RO S 180, 10-feb-2014; texto con reformas hasta 2-oct-2026 (compilación no oficial)».
- **Fuentes oficiales:** enlace a la edición del Registro Oficial que publicó la norma y a la que reformó el artículo, cuando la nota lo indique.
- **Jurisprudencia:** relacionar un artículo con las sentencias de la Corte Constitucional que lo nombran. Los sumarios del Registro Oficial ya permiten detectarlas (p. ej., COIP art. 150 num. 2, sentencia 34-19-IN). Se haría a mano y con verificación; el buscador de la Corte es una aplicación que no se puede consultar desde un sitio estático.

Todo cabe en el JavaScript actual (`js/biblioteca.js` u otro módulo `js/lector.js`), con la CSP `script-src 'self'`. No requiere React, motores 3D, autenticación ni inteligencia artificial.

## 4. Rendimiento

- 900 artículos en una sola página: se pinta solo la zona visible y se generan más al desplazarse. Así el tiempo de bloqueo queda por debajo de los 100 ms actuales.
- La búsqueda se hace sobre cadenas ya normalizadas, sin trabajo en cada tecla.
- Sin conexión: se puede guardar en el dispositivo las normas abiertas (opcional y posterior).

## 5. Riesgos

| Riesgo | Mitigación |
|---|---|
| Texto desactualizado tras una reforma | La vigilancia mensual (`vigilar-registro-oficial.mjs`) marca la norma. La ficha muestra el corte y el estado. |
| Errores de extracción (artículos partidos, tablas) | Validación automática: numeración continua, conteo y revisión humana de una muestra |
| Derechos sobre compilaciones | §2: texto normativo sin notas editoriales; consulta previa a la Defensoría |
| Notas del usuario en artículos reformados | Guardar una huella del texto y avisar si cambia |

## 6. Plan sugerido

1. **Piloto:** Constitución, COIP y COGEP. Conversión y validación de artículos, lectura, búsqueda y cita. Unas 2 a 3 sesiones de trabajo.
2. Subrayado, notas, marcadores y continuar la lectura.
3. Ampliar a las demás normas con texto disponible y relacionar la jurisprudencia.

Decisiones que necesito de ti antes del piloto:

- qué fuente de texto aceptar;
- si consultamos a la Defensoría Pública;
- qué tres normas usar en el piloto.
