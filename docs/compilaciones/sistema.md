# Compilaciones normativas de Lex Studium

Sistema reutilizable para reconstruir el texto de una norma y contrastarlo con las fuentes oficiales. Tras la revisión
jurídica y su aprobación expresa, publica la norma en el lector y en PDF como **compilación no oficial de Lex Studium**.
El código está en `scripts/compilacion/`. El manual completo de instalación y mantenimiento está en `docs/manual/`.

## Tres lugares, siempre separados

| Lugar | Contenido |
|---|---|
| Repositorio público `lex-studium` | El sitio y estas herramientas. Solo recibe versiones **aprobadas** por la revisión editorial de la persona responsable. |
| Repositorio privado `lex-studium-interno` (`LEX_INTERNO`, por defecto la carpeta hermana `../lex-studium-interno`) | Borradores, cotejos, documentos oficiales descargados (con sha256), `datos/registro.json`, `datos/decisiones.json`, registro de publicaciones y vigilancia. |
| Carpeta de consulta `LEX_CONSULTA` (por defecto `~/lex-studium-consulta`) | Los PDF de las ediciones comerciales. **Nunca** van en un repositorio; los scripts se niegan a leerlos si están dentro de uno. |

## Reglas

- Las ediciones comerciales (Lexis, Ediciones Legales, etc.) son solo **fuentes de consulta y contraste**. Nunca se
  guardan sus notas, concordancias, anotaciones o paginación, ni el nombre del editor: solo texto normativo y la huella sha256.
- **Lo automático nunca llega a «comprobado».** Si un artículo difiere del original oficial sin una reforma conocida, queda
  **en conflicto**, sin texto elegido, con las dos versiones a la vista, hasta que decida la persona responsable.
- Encontrar una edición del Registro Oficial, o que su sumario mencione la norma, no equivale a cotejar el contenido de la reforma.
- Que un artículo coincida con el original no acredita que esté vigente: la vigencia es una dimensión aparte.
- Los borradores llevan en cada página: **BORRADOR DE COMPILACIÓN · VIGENCIA NO VERIFICADA · NO DIFUNDIR**.
- La modalidad «Original» del lector solo muestra publicaciones oficiales (`biblioteca/originales/`).

## Modelo de verificación (`modelo.py`)

Cada artículo o disposición tiene cinco dimensiones independientes (`d` en `texto.json`):

| Dimensión | Qué indica | Valores automáticos | Valores que solo fija la persona responsable (revisión editorial) |
|---|---|---|---|
| `texto` | Autenticidad del texto | `original_comprobado`: coincide literalmente con el original oficial. `reformado_coincide`: cada párrafo nuevo está literalmente en el texto oficial de una reforma. `pendiente`. `en_conflicto` | `reformado_comprobado` |
| `reformas` | Comprobación de reformas | `sin_reformas_registradas`, `por_cotejar`, `coinciden_fuentes` | `comprobadas` |
| `vigencia` | Vigencia | `no_comprobada` (siempre, por defecto) | `comprobada`, con fecha de corte |
| `derogacion` | Derogación | `sin_indicios`, `posible` | `comprobada`, `descartada` |
| `jurisprudencia` | Afectación por sentencias o resoluciones | `sin_indicios`, `posible_afectacion` | `afectacion_comprobada`, `descartada` |

Cada referencia a una reforma (`rf`) lleva su nivel de evidencia (`e`): `no_hallada`, `edicion_localizada`,
`sumario_menciona`, `texto_obtenido` o `cotejada`. Las sentencias y resoluciones llevan `sin_verificar`.

### Niveles de comprobación (25-XII-2026)

Hay cuatro niveles de comprobación. Ninguno sustituye a otro ni se registra como si fuera otro.

1. **Cotejo automatizado.** Lo hacen los scripts: comparación literal, similitud con la capa de texto o con el OCR, firmas
   y controles de puntuación. Fija los valores automáticos de la tabla anterior. Si el OCR que sirvió para reconstruir un
   texto coincide consigo mismo, eso no cuenta como comprobación independiente.
2. **Cotejo visual asistido por IA.** Un asistente de inteligencia artificial lee la imagen de la página oficial y la
   compara con el texto. Queda registrado con ese nombre en los controles y en el campo `origen` de las operaciones
   documentales. **No es una revisión humana.**
3. **Aprobación editorial de la persona responsable de Lex Studium** (nivel A). Es la única que fija los valores «que
   solo fija la persona responsable», las decisiones y la aprobación de una versión (`revisado_por`, `aprobado_el`,
   `tipo: aprobacion_editorial`). Se registra desde el panel, nunca la escribe un script ni un asistente.
4. **Revisión jurídica profesional** (nivel B). La hace una persona profesional del Derecho, identificada, sobre un
   alcance definido. Hoy no hay ninguna registrada. La certificación por una autoridad competente es el nivel C.

En `<norma>-decisiones.json`, cada operación indica su `origen`:

- `decision_del_responsable`: decisión expresa de la persona responsable sobre ese pasaje.
- `criterio_del_responsable_aplicado_con_ia`: un criterio general aprobado por la persona responsable, aplicado al pasaje
  por la IA.
- `lectura_documental_con_ia`: transcripción o lectura hecha por la IA desde la publicación oficial.

El registro de reformas copia ese campo y marca estas operaciones con `decision_documental`, no como decisiones humanas.

## Pasos

Lo habitual es hacerlo todo desde el panel local (`python scripts/lex.py panel`) o con `python scripts/lex.py procesar <norma>`;
el manual completo está en `docs/manual/MANUAL.md`. Equivalencia con los scripts:

```bash
python3 scripts/compilacion/extraer.py    <norma> <pdf de consulta> [--perfil P]  # 1. texto normativo (privado)
python3 scripts/compilacion/contrastar.py <norma>                                 # 2. cotejo con el original oficial
NODE_USE_ENV_PROXY=1 node scripts/compilacion/verificar-ro.mjs <norma>           # 3. ediciones del Registro Oficial
python3 scripts/compilacion/localizar_reformas.py <norma> --bajar                 # 3b. PDF oficiales de esas ediciones
python3 scripts/compilacion/localizar_reformas.py <norma> --registrar             #     y su registro como fuentes de reforma
python3 scripts/compilacion/localizar_reformas.py <norma> --ocr                   #     páginas que señala el OCR (ocr/resultados; sin cotejar)
python3 scripts/compilacion/reformas.py   <norma>                                 # 4. cotejo con las reformas oficiales
python3 scripts/compilacion/compilar.py   <norma>                                 # 5. borrador y versión (privado)
python3 scripts/compilacion/historial_legislativo.py <norma>                      #    historial y modificaciones por artículo (privado)
node scripts/compilacion/pdf.mjs <norma>                                          # 6. PDF del borrador (privado)
#    revisión editorial y aprobación: desde el panel (datos/decisiones.json, nunca a mano)
python3 scripts/compilacion/publicar.py   <norma>                                 # 7. copia la versión aprobada al sitio
npm run test:compilaciones                                                        # 8. integridad y privacidad
```

`publicar.py <norma> --restaurar N` vuelve a poner en uso una versión publicada antes, y `publicar.py <norma> --retirar`
quita la compilación del sitio (se guarda una copia en el repositorio privado). Ninguno de los dos hace commit ni push.

## Revisión jurídica y aprobación

En `lex-studium-interno/datos/decisiones.json`, normalmente desde el panel local:

- **Por parte** (`partes.<id>`):
  - `texto`: `oficial` o `consulta`, para resolver un conflicto;
  - `dimensiones`: por ejemplo, `{"vigencia": "comprobada"}`;
  - `nota`: se mostrará con el artículo;
  - `fuente`: la fuente de la comprobación;
  - `revisado_por` y `fecha`: obligatorios.
- **Por norma**:
  - `vigencia_corte`: fecha a la que se comprobó la vigencia;
  - `aprobacion`: `{version, huella, revisado_por, aprobado_el}` de la versión vigente del borrador.

`publicar.py` se niega a publicar en tres casos:

- la aprobación no corresponde a la versión y la huella vigentes del borrador;
- queda algún conflicto sin resolver;
- algo figura como «comprobado» sin una revisión registrada.

## Antes de publicar

`npm run test:compilaciones` (`verificar.mjs`) comprueba en el repositorio público:

- que solo hay versiones aprobadas, con revisor y fecha, y sin la advertencia de borrador;
- que cada compilación está completa, con su historial coherente y sus versiones anteriores conservadas;
- que cada parte tiene sus cinco dimensiones con valores válidos, que no queda ningún conflicto y que nada figura como «comprobado» sin revisión;
- que el texto declarado «oficial» coincide literalmente con el original y que los facsímiles conservan su sha256;
- que no hay huellas editoriales y que cada página del PDF lleva la leyenda de compilación no oficial;
- que no hay PDF fuera de los lugares permitidos ni archivos con el nombre, el sha256 o las huellas de una fuente de consulta.

En el repositorio privado, `guardia.py` (gancho `pre-commit`) rechaza los PDF no registrados como oficiales, las ediciones
de consulta y sus textos característicos.

## Lector

`lector.html?n=<norma>&ed=lex` abre una compilación publicada. Arriba, el lector muestra el aviso de compilación no oficial
y si la vigencia está comprobada. En cada artículo muestra:

- el estado de su texto y de su vigencia;
- las posibles derogaciones o afectaciones;
- las referencias, con su nivel de evidencia.

La lectura, los marcadores, los subrayados y las notas de una compilación se guardan aparte (`<norma>@lex`).

## Añadir una norma

1. Registrar en `datos/registro.json` su publicación y sus fuentes oficiales, con su estado (`disponible`, `no_accesible`,
   `pendiente`). Un documento oficial se registra con su URL y su sha256 (`oficiales/catalogo.json`).
2. Ejecutar los pasos 1 a 5 y someter el borrador a la revisión editorial. Si la edición de consulta tiene otra maquetación,
   añadir un perfil en `extraer.py`.
