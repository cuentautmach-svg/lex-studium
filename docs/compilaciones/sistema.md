# Compilaciones normativas de Lex Studium

Sistema reutilizable para reconstruir el texto de una norma, contrastarlo con las fuentes oficiales y publicarlo en el
lector y en PDF como **compilación no oficial de Lex Studium**. Código: `scripts/compilacion/`.

## Reglas

- Las ediciones comerciales (Lexis, Ediciones Legales, etc.) son solo **fuentes de consulta y contraste**. Sus PDF y todo
  lo que se extrae de ellos viven en una carpeta privada **fuera del repositorio** (`LEX_PRIVADO`, por defecto
  `~/lex-studium-privado`). Los scripts se niegan a usar una carpeta privada dentro del repositorio.
- Al repositorio solo pasa lo que genera `compilar.py`: texto normativo, estados de verificación, referencias a fuentes
  oficiales y huellas sha256. Nunca notas, concordancias, anotaciones, paginación ni el nombre del editor de la consulta.
- Cuando existe un texto oficial estructurado, el artículo que coincide con él (o que difiere sin reforma conocida) se
  publica **literalmente con el texto oficial**. El resto queda marcado como pendiente de verificación.
- Nada pendiente se presenta como comprobado. La revisión jurídica la hace una persona y se registra en `decisiones.json`.
- La modalidad «Original» del lector solo muestra publicaciones oficiales (`biblioteca/originales/`).

## Pasos

```bash
export LEX_PRIVADO=~/lex-studium-privado          # PDF de consulta y extracciones (privado)
export LEX_CACHE=~/lex-studium-privado/oficiales  # copias de documentos oficiales y tipografías del PDF

python3 scripts/compilacion/extraer.py   <norma> <pdf de consulta> [--perfil P]   # 1. texto normativo (privado)
python3 scripts/compilacion/contrastar.py <norma>                                  # 2. cotejo con el original oficial
NODE_USE_ENV_PROXY=1 node scripts/compilacion/verificar-ro.mjs <norma>            # 3. reformas en el Registro Oficial
python3 scripts/compilacion/compilar.py  <norma>                                   # 4. compilación pública y versión
node scripts/compilacion/pdf.mjs <norma>                                           # 5. PDF propio
npm run test:compilaciones                                                         # 6. integridad y privacidad
```

| Paso | Script | Qué hace |
|---|---|---|
| 1 | `extraer.py` (+ `tratado.py`) | Lee el PDF de consulta y separa artículos y disposiciones de las aportaciones editoriales. Perfiles: `ediciones-legales`, `lexis`, `lexis-word`, `tratado-columnas`, `ro-facsimil`. Escribe `$LEX_PRIVADO/candidatos/<norma>.json`. |
| 2 | `contrastar.py` | Coteja literalmente cada párrafo con el original oficial registrado en `registro.json` (texto del lector o facsímil descargado a `LEX_CACHE`, con su sha256). |
| 3 | `verificar-ro.mjs` | Comprueba en el portal del Registro Oficial que cada edición citada existe con esa fecha (`ok`: su sumario nombra la norma; `ref`: existe, falta cotejar el contenido; `pend`: no se halló). |
| 4 | `compilar.py` | Genera `biblioteca/compilaciones/<norma>/` y `docs/compilaciones/<norma>.md`. Se detiene si encuentra huellas editoriales (`huellas.json`) o identificadores repetidos. |
| 5 | `pdf.mjs` | PDF con la identidad de Lex Studium (Newsreader y Archivo, licencia OFL, desde `$LEX_CACHE/fuentes`; ver la cabecera del script). Cada página dice «Compilación no oficial · No sustituye al Registro Oficial». |
| 6 | `verificar.mjs` | Comprobación previa a publicar (ver abajo). |

## Archivos públicos de cada compilación

| Archivo | Contenido |
|---|---|
| `texto.json` | Texto para el lector (formato de `biblioteca/textos`). Cada parte lleva `ce` (estado), `tx` (`oficial` o `consulta`), `rf` (reformas y referencias con su verificación), `pag` (página del original oficial) y, si las hay, notas de Lex Studium (`av`, `nl`). |
| `fuentes.json` | Publicación original, fuentes oficiales (con sha256), reformas citadas y su verificación, y la huella sha256 de la fuente de consulta. |
| `historial.json` | Versiones: fecha, huella, corte, resumen, cambios respecto de la anterior, integridad, revisión. |
| `informe.json` | Integridad y **todo lo pendiente de verificación**. |
| `v/<n>.json` | Texto de cada versión anterior. |
| `<norma>-lex-v<n>.pdf` | PDF de la versión vigente. El de una versión anterior se regenera con `pdf.mjs <norma> --version n` (fuera del repositorio). |

Estados (`ce`): `original` (coincide literalmente con el original oficial), `reformado`, `agregado`, `derogado`
(según las reformas registradas, por cotejar), `discrepancia` y `sentencia` (se publica el texto original y queda en
revisión jurídica), `sin_correspondencia` y `sin_fuente` (no hay texto oficial para el cotejo).

## Lector

`lector.html?n=<norma>&ed=lex` abre la compilación. El lector muestra el aviso de compilación no oficial, el estado de cada
artículo, las reformas registradas, el enlace al PDF propio y, si existe, el original oficial página a página. La lectura,
los marcadores, los subrayados y las notas de una compilación se guardan aparte (`<norma>@lex`) para no mezclarse con los
del facsímil.

**Borradores:** una compilación sin aprobación jurídica registrada nunca está en este repositorio ni en GitHub Pages: vive
en el repositorio privado `lex-studium-interno`. `npm run test:compilaciones` falla si encuentra un borrador o su informe
aquí. Solo una versión aprobada (revisor, fecha y versión) se publica en `biblioteca/compilaciones/`.

## Revisión jurídica

1. Leer `docs/compilaciones/<norma>.md` y revisar en el lector las partes en revisión y las pendientes.
2. Anotar las decisiones en `scripts/compilacion/decisiones.json`: por parte, `texto` (`oficial` o `consulta`), `revisado`
   y una `nota` que se mostrará con el artículo; por norma, `aprobada` y `revisado_por`.
3. Volver a ejecutar `compilar.py` y `pdf.mjs`. Se crea una versión nueva y la anterior se conserva en `v/`.

## Antes de publicar

`npm run test:compilaciones` comprueba:

- que cada compilación está completa, con un historial coherente y sus versiones anteriores conservadas;
- que los identificadores son únicos y válidos, que cada parte tiene estado y texto, y que el aviso de compilación no oficial está;
- que el texto declarado «oficial» coincide literalmente con el original del repositorio y que los facsímiles conservan su sha256;
- que no hay huellas editoriales en el texto ni en las versiones anteriores, y que cada página del PDF lleva la leyenda;
- que en el repositorio no hay PDF fuera de `biblioteca/originales` y de las compilaciones, ni archivos con el nombre, el
  sha256 o las huellas de una fuente de consulta privada.

## Añadir una norma

1. Registrar en `registro.json` su publicación y sus fuentes oficiales, con su estado (`disponible`, `no_accesible`,
   `pendiente`). Un facsímil oficial se registra con su URL y su sha256. Para la vista «Original», también con `original_lector`.
2. Ejecutar los pasos 1 a 6. Si la edición de consulta tiene otra maquetación, añadir un perfil en `extraer.py`.
