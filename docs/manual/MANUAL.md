# Manual de mantenimiento de Lex Studium

Guía completa para instalar, usar, administrar, actualizar y recuperar Lex Studium **sin depender de Claude ni de ningún
servicio de pago**. Vale para Windows y Linux. Última revisión: 16 de diciembre de 2026.

> Principio que no cambia: **ninguna modificación jurídica se aplica ni se publica sin la aprobación expresa de la persona
> responsable de Lex Studium (revisión editorial).** El sistema detecta, compara y prepara; usted decide.

## Índice

1. [Cómo está organizado](#1-cómo-está-organizado)
2. [Instalación del equipo (Windows y Linux)](#2-instalación-del-equipo)
3. [Los dos repositorios y la carpeta de consulta](#3-los-dos-repositorios-y-la-carpeta-de-consulta)
4. [Uso diario: el panel de administración](#4-uso-diario-el-panel-de-administración)
5. [Revisión jurídica de una norma](#5-revisión-jurídica-de-una-norma)
6. [Incorporar normas y reformas](#6-incorporar-normas-y-reformas)
7. [Publicar, restaurar y retirar](#7-publicar-restaurar-y-retirar)
8. [Vigilancia normativa diaria](#8-vigilancia-normativa-diaria)
9. [Respaldos y recuperación desde cero](#9-respaldos-y-recuperación-desde-cero)
10. [Actualizar el sistema](#10-actualizar-el-sistema)
11. [Seguridad](#11-seguridad)
12. [Solución de problemas](#12-solución-de-problemas)
13. [Referencia: órdenes, archivos, versiones y licencias](#13-referencia)

---

## 1. Cómo está organizado

Lex Studium tiene **tres lugares, siempre separados**:

| Lugar | Qué contiene | Dónde |
|---|---|---|
| **Repositorio público** `lex-studium` | El sitio web (GitHub Pages), las herramientas y **solo** las compilaciones aprobadas | https://github.com/cuentautmach-svg/lex-studium — el sitio se publica desde la rama `main` |
| **Repositorio privado** `lex-studium-interno` | Borradores, cotejos, decisiones jurídicas, documentos oficiales descargados, vigilancia normativa, propuestas, respaldos | https://github.com/cuentautmach-svg/lex-studium-interno (privado) |
| **Carpeta de consulta** | Los PDF comerciales (Lexis, Ediciones Legales…) que se usan solo como referencia | En su equipo: `lex-studium-consulta` dentro de su carpeta personal. **Nunca** en un repositorio |

Piezas principales:

- **Vigilancia diaria** (GitHub Actions, en el repositorio privado). Revisa el Registro Oficial cada día y prepara
  propuestas. Funciona con el equipo apagado y no usa inteligencia artificial.
- **Panel local** (`python scripts/lex.py panel`). Es una página que se abre en su navegador y solo funciona en su
  equipo. Desde ella se revisa, se decide, se compila, se aprueba y se publica.
- **Herramientas de compilación** (`scripts/compilacion/`). Extraen, cotejan con las fuentes oficiales, compilan el
  borrador y generan el PDF.
- **Guardias**. Antes de cada commit, y otra vez en GitHub, comprueban que no se publique nada privado, ningún
  borrador ni ningún PDF comercial.

Flujo de una norma: **propuesta o alta → procesar (extraer, contrastar, cotejar reformas) → compilar borrador → revisión
jurídica en el panel → aprobar → publicar**.

## 2. Instalación del equipo

Necesita una sola vez cuatro programas gratuitos y oficiales. Descárguelos siempre de su sitio oficial.

| Programa | Para qué | Versión recomendada | Dónde |
|---|---|---|---|
| Git | Sincronizar con GitHub | 2.40 o superior | https://git-scm.com |
| Python | Panel y compilación | 3.10 o superior (probado con 3.13) | https://www.python.org |
| Node.js | Vigilancia, PDF y pruebas | 24 LTS (el proyecto declara Node 24) | https://nodejs.org |
| Poppler (`pdftotext`) | Leer la capa de texto de los PDF oficiales | 24 o superior | Linux: paquete del sistema. Windows: ver más abajo |

### Windows

1. **Git para Windows**: instálelo con las opciones por defecto. Incluye *Git Credential Manager*, que guarda de forma
   segura su acceso a GitHub. La primera vez que sincronice se abrirá el navegador para iniciar sesión.
2. **Python**: en el instalador marque **«Add python.exe to PATH»**. Después, en *Configuración → Aplicaciones → Alias de
   ejecución de aplicaciones*, desactive los alias «python.exe» y «python3.exe» de Microsoft Store si están activos.
   En Windows puede escribir `py` en lugar de `python`.
3. **Node.js 24 LTS**: instalador oficial `.msi`, con las opciones por defecto.
4. **Poppler**: solo hace falta para *contrastar* y *cotejar reformas*, no para revisar, aprobar ni publicar. La opción
   más sencilla y verificable es **WSL** (Subsistema de Windows para Linux, de Microsoft):
   - abra PowerShell como administrador y ejecute `wsl --install -d Ubuntu`;
   - reinicie y, dentro de Ubuntu, ejecute `sudo apt install poppler-utils git python3 python3-pip` (Node.js 24 se instala
     por el método oficial de https://nodejs.org);
   - ejecute los pasos de procesamiento desde Ubuntu siguiendo las instrucciones de Linux.

   El panel puede seguir usándose en Windows.
5. Abra **PowerShell** en la carpeta donde quiera guardar Lex Studium, por ejemplo `Documentos`, y continúe con el
   [capítulo 3](#3-los-dos-repositorios-y-la-carpeta-de-consulta).

### Linux (Ubuntu o Debian)

```bash
sudo apt update
sudo apt install git python3 python3-pip poppler-utils
# Node.js 24 LTS: use el método oficial indicado en https://nodejs.org (gestor de versiones o paquete oficial)
```

### Dependencias del proyecto (Windows y Linux, una sola vez)

Desde la carpeta `lex-studium`:

```bash
python -m pip install --user -r scripts/requirements.txt   # pdfplumber, pypdf (versiones fijadas)
npm ci                                                     # Playwright, con la versión fijada en package-lock.json
npx playwright install chromium                            # navegador para generar PDF y ejecutar pruebas
python scripts/lex.py instalar                             # comprueba todo y activa las guardias de Git
```

`lex.py instalar` marca con ✓ lo correcto y con ✗ lo que falta. Puede ejecutarlo tantas veces como quiera.

## 3. Los dos repositorios y la carpeta de consulta

Los dos repositorios deben quedar **uno al lado del otro**, en la misma carpeta:

```bash
git clone https://github.com/cuentautmach-svg/lex-studium
git clone https://github.com/cuentautmach-svg/lex-studium-interno
```

Resultado:

```
Documentos/
├── lex-studium/            ← público
└── lex-studium-interno/    ← privado
```

El repositorio privado solo puede clonarlo su cuenta. Si se lo pide, inicie sesión en GitHub en la ventana que abre Git.

**Carpeta de consulta.** Copie los PDF comerciales en `lex-studium-consulta`, dentro de su carpeta personal:
- Windows: `C:\Users\<usuario>\lex-studium-consulta`
- Linux: `~/lex-studium-consulta`

`lex.py instalar` crea la carpeta. Nunca la ponga dentro de un repositorio; las herramientas se niegan a usarla en ese
caso.

**Otras ubicaciones (opcional).** Si guarda las carpetas en otro lugar, indíquelo con variables de entorno:
- Windows (PowerShell, permanente):
  ```powershell
  setx LEX_INTERNO "D:\ruta\lex-studium-interno"
  setx LEX_CONSULTA "D:\ruta\consulta"
  ```
- Linux: añada a `~/.bashrc`:
  ```bash
  export LEX_INTERNO=/ruta/lex-studium-interno
  export LEX_CONSULTA=/ruta/consulta
  ```

## 4. Uso diario: el panel de administración

```bash
cd lex-studium
python scripts/lex.py panel
```

Qué hace esta orden:
1. trae de GitHub los últimos resultados de la vigilancia;
2. inicia el panel;
3. abre el navegador con un **enlace personal** que cambia en cada arranque.

Para cerrar el panel, pulse `Ctrl+C` en la consola.

Secciones del panel:

| Sección | Para qué |
|---|---|
| **Inicio** | Estado de la vigilancia, propuestas por revisar, cuota gratuita de GitHub Actions, normas y avisos de cambios sin enviar |
| **Propuestas** | Novedades detectadas en el Registro Oficial. Abrir la edición oficial, anotar observaciones y marcar *en estudio*, *aceptada* o *descartada* |
| **Normas y revisión** | Partes de cada norma por dimensión, comparación de versiones de artículos, decisiones, compilación, PDF y aprobación |
| **Incorporar norma** | Registrar una norma nueva a partir de su publicación oficial |
| **Publicación** | Publicar, restaurar o retirar versiones aprobadas |
| **Historial** | Quién decidió qué y cuándo; publicaciones; cambios en ambos repositorios |
| **Vigilancia** | Funcionamiento de la tarea diaria, últimos días, documentos oficiales vigilados y último informe |
| **Configuración** | Su nombre, que queda registrado como «revisado por» |

**Primera vez:** en *Configuración*, escriba su nombre.

**Al terminar:** pulse **«Sincronizar con GitHub»**. Así guarda sus decisiones en el repositorio privado y las envía a
GitHub; si no lo hace, quedan solo en su equipo. La guardia comprueba cada envío.

## 5. Revisión jurídica de una norma

En **Normas y revisión**, elija la norma. Cada parte tiene cinco dimensiones independientes:

| Dimensión | Qué indica | Quién la confirma |
|---|---|---|
| Texto | Si el texto coincide con la publicación oficial (*original comprobado*), coincide con original + reformas (*reformado: coincide*), es *pendiente* o está *en conflicto* | El cotejo automático propone; **usted** confirma *reformado comprobado* |
| Reformas | Si tiene reformas registradas y si se cotejaron | **Usted** confirma *comprobadas* |
| Vigencia | Si está vigente a una fecha de corte | **Solo usted**, con fecha de corte |
| Derogación | Indicios de derogación | **Usted** confirma o descarta |
| Jurisprudencia | Posible afectación por sentencias constitucionales | **Usted** confirma o descarta |

Que una parte coincida con el texto original **no** significa que esté vigente: la vigencia solo la confirma usted.

Pasos para cada parte:

1. **Filtre** por *En conflicto* (por aquí conviene empezar), *Texto pendiente*, *Con reformas* o *Derogación o
   jurisprudencia*.
2. **Elija una parte**. Verá:
   - sus dimensiones;
   - un **comparador** de dos textos cualesquiera: oficial original, edición de consulta, borrador actual, borradores
     anteriores o versión publicada (en verde lo que añade el texto B; tachado lo que solo está en el A);
   - las **instrucciones oficiales de reforma** que nombran esa parte. Se muestran para que las lea; nunca se aplican
     solas.
3. **Abra el documento oficial**, desde la lista «Documentos oficiales», y compruebe el texto.
4. **Registre la decisión**:
   - *Texto que debe usarse*:
     - **oficial**: el texto del documento oficial original;
     - **consulta**: el de la edición comercial; seguirá «pendiente» salvo que usted lo confirme;
     - **revisado**: usted escribe el texto, un párrafo por línea, y la fuente oficial con la que lo comprobó.
   - *Dimensiones comprobadas*: solo las que usted verificó. Las marcadas «requiere fuente» exigen indicar la fuente
     oficial.
   - *Nota de Lex Studium*: aparece junto al artículo en el sitio.
5. Cuando termine un grupo de decisiones, pulse **«5 · Compilar»** y después **«6 · Generar PDF»**. Se crea una versión
   nueva del borrador; las anteriores se conservan.
6. Para marcar vigencias, registre antes la **fecha de corte de la vigencia** de la norma.

Todos los borradores, en pantalla y en PDF, llevan la advertencia **«BORRADOR DE COMPILACIÓN · VIGENCIA NO VERIFICADA ·
NO DIFUNDIR»**. No los difunda.

**Aprobación.** Cuando la versión completa esté revisada, escriba la frase que indica el panel (por ejemplo
`APRUEBO n46 v5`) y pulse *Aprobar*. El panel se niega mientras quede alguna parte en conflicto. Si compila de nuevo
después de aprobar, la aprobación deja de valer, porque cambia la huella: debe aprobar la nueva versión.

## 6. Incorporar normas y reformas

**Norma nueva.** Puede venir de una propuesta del tipo «ley o código nuevo», o de su propia iniciativa.
1. En **Incorporar norma**, complete:
   - el identificador: `n` + número para normas nacionales, `t-` + letras para tratados;
   - el título oficial;
   - la publicación oficial original;
   - la dirección HTTPS del documento en un portal oficial (`.gob.ec`, Naciones Unidas, OEA, OIT…). El panel rechaza
     cualquier otra.
2. Copie la edición de consulta (si la hay) en la carpeta de consulta.
3. En **Normas y revisión → Procesar**, ejecute en orden: 1 Extraer, 2 Contrastar, 3 Registro Oficial, 4 Cotejar
   reformas, 5 Compilar, 6 Generar PDF.
4. Revise y apruebe como en el capítulo 5.

**Qué hace el paso 3 (Registro Oficial).** Comprueba en el índice público que existen las ediciones que la fuente de
consulta cita como reformas y, además, descarga sus PDF oficiales del listado del Registro Oficial (organizado por año
y mes; los archivos los sirve el repositorio documental de la Corte Constitucional). Para cada cita anota en
`trabajo/ro/<norma>.json` cómo se localizó:

| Localización | Significado |
|---|---|
| exacta | la edición con ese tipo, número y fecha nombra la norma en su texto |
| por_contenido | la cita es imprecisa (p. ej. «Suplemento» por «Cuarto Suplemento»); la edición que nombra la norma es otra de la misma fecha y número |
| varias | varias ediciones de esa fecha nombran la norma y ninguna se titula reformatoria de ella: decide la revisión |
| sin_mencion_en_texto | ninguna la nombra en su capa de texto (las escaneadas sin texto necesitan OCR) |
| sin_edicion | no hay edición con ese número y fecha; se proponen candidatas del mismo mes |

Solo las localizaciones *exacta* y *por_contenido* se registran como fuentes de reforma. Las ediciones descargadas
para comprobar y no usadas se borran, pero su dirección y su sha256 quedan en `oficiales/catalogo.json → descartados`.
Un PDF de más de 80 MB (límite de GitHub) se guarda como texto extraído, con el sha256 del PDF. Localizar una edición
no prueba la reforma: el cotejo literal es el paso 4 y la decisión es siempre de la persona responsable (revisión editorial).

Si la edición tiene un formato que el extractor no reconoce, hace falta añadir un «perfil» en `extraer.py`. Es la única
tarea que requiere programar (consulte `docs/compilaciones/sistema.md`).

**Reforma de una norma del catálogo.** Puede venir de una propuesta «posible reforma».
1. En la norma, use **«Registrar una reforma oficial»**: edición, número, fecha y dirección oficial del documento.
2. Ejecute **4 · Cotejar reformas** y **5 · Compilar**.
3. Revise cada parte afectada. El sistema solo identifica las partes que la reforma nombra y si el texto nuevo coincide
   literalmente. Nunca aplica una reforma por su cuenta.

**Tratados.** Use el texto auténtico en español publicado por Naciones Unidas, o por la organización depositaria, y
registre sus enmiendas con su fecha de entrada en vigor.

## 7. Publicar, restaurar y retirar

En **Publicación**:

- **Publicar**: solo se puede si existe una aprobación de la versión vigente del borrador. Escriba la frase de
  confirmación (`PUBLICAR n46`). El sistema:
  1. comprueba la integridad y que no quede ningún conflicto ni ninguna advertencia de borrador;
  2. guarda la versión anterior;
  3. copia la versión aprobada al sitio;
  4. genera el PDF final, rotulado como compilación no oficial de Lex Studium;
  5. hace el commit y lo envía a GitHub.

  Si algo falla, deshace la operación.
- **Restaurar**: vuelve a poner en el sitio una versión publicada antes (`RESTAURAR n46 v2`).
- **Retirar**: quita la compilación del sitio y conserva una copia privada (`RETIRAR n46`).

GitHub Pages actualiza el sitio unos minutos después de cada envío a `main`.

**Ramas.** El sitio se publica desde la rama `main`. Si el panel avisa de que el repositorio público está en otra rama,
cámbiese antes de publicar:

```bash
git -C lex-studium switch main
git -C lex-studium pull
```

**Por consola** (sin panel): `python scripts/lex.py publicar n46`, `restaurar n46 2` o `retirar n46`. También piden la
frase de confirmación.

## 8. Vigilancia normativa diaria

**Qué hace.** La tarea «Vigilancia normativa diaria» del repositorio privado se ejecuta en GitHub Actions:
- a las **06:23** (hora de Ecuador);
- otra vez a las **18:41**, solo si la de la mañana no terminó bien.

En cada ejecución:
1. lee el índice público del Registro Oficial y procesa las ediciones nuevas o modificadas;
2. descarta duplicados (misma URL, o mismo tipo, número y fecha) y detecta sumarios que cambiaron;
3. si hubo días sin ejecución, **recupera lo omitido** desde la última revisión correcta: hasta 400 ediciones por
   ejecución, y el resto en las siguientes. Las ediciones que no pudieron leerse se **reintentan** solas;
4. busca en los sumarios:
   - reformas y derogaciones de normas del catálogo;
   - sentencias y dictámenes constitucionales;
   - tratados ratificados;
   - leyes o códigos que aún no están en el catálogo;
5. cada lunes comprueba que los documentos oficiales registrados no hayan cambiado (huella SHA-256);
6. guarda el registro, el historial y las **propuestas** (siempre *pendientes* de su decisión) en `vigilancia/`.

**Avisos.** Solo hay aviso cuando hay **novedades relevantes, errores persistentes, una recuperación tras inactividad o
riesgo de cuota**. Llega como *issue* del repositorio privado, con etiqueta `vigilancia`, `vigilancia-error` o `cuota`.
Las notificaciones de GitHub llegan a la web, al correo y a la aplicación móvil de GitHub, según sus preferencias de
notificación. Los avisos de error se cierran solos cuando la vigilancia vuelve a funcionar.

Un corte puntual del portal no genera aviso. Solo se avisa si falla dos veces seguidas: la ejecución de la mañana y la
de respaldo.

**Comprobar que funciona:**
- en el panel, **Vigilancia** muestra la última revisión correcta (alerta si pasan más de 50 horas);
- en GitHub, la pestaña **Actions** del repositorio privado muestra cada ejecución.

**Ejecutarla a mano** (por ejemplo, para revisar desde una fecha concreta):
1. abra el repositorio privado en GitHub y vaya a **Actions → Vigilancia normativa diaria → Run workflow**;
2. opcionalmente, indique «desde» con una fecha `AAAA-MM-DD`.

Desde su equipo: `python scripts/lex.py vigilar --desde 2026-12-01`, y después «Sincronizar».

### Reactivar la vigilancia si se suspende

- **Tarea desactivada.** Puede ocurrir porque alguien la desactivó o porque GitHub suspende las tareas programadas de
  los repositorios **públicos** tras **60 días sin actividad**. Para reactivarla:
  1. abra el repositorio, vaya a **Actions** y elija la tarea;
  2. pulse **«Enable workflow»**;
  3. pulse **«Run workflow»** para comprobarla.

  La tarea privada guarda cada día su estado con un commit, así que el repositorio nunca queda inactivo. La regla de los
  60 días afecta sobre todo a la tarea mensual del repositorio público («Vigilancia mensual»).
- **Tras un periodo largo sin ejecuciones.** Al reactivarla, recupera sola lo omitido. Para periodos muy largos, use
  *Run workflow* con la fecha «desde» y repítalo hasta que el panel indique «quedan 0 para la próxima ejecución».
- **Actions desactivado en el repositorio.** Vaya a *Settings → Actions → General* y permita las acciones. Es
  recomendable elegir **«Allow actions created by GitHub»**: las tareas solo usan `actions/checkout` y la guardia lo
  comprueba.

### Cuota gratuita y coste cero

- Los repositorios **públicos** no consumen minutos.
- El plan gratuito de GitHub incluye **2 000 minutos al mes** para repositorios **privados**, compartidos entre todos los
  privados de la cuenta. La vigilancia usa alrededor de **1 minuto por ejecución**: unos 30 a 60 minutos al mes.
- Cada día la tarea mide lo consumido. Si se acerca al límite prudente de **1 500 minutos**, **se detiene**, abre un
  aviso con la etiqueta `cuota` y se reanuda sola el mes siguiente.
- Para mantener el coste en cero:
  - no registre un método de pago en GitHub. Sin él, GitHub no puede cobrar: al agotarse la cuota, las tareas se
    bloquean;
  - no contrate planes, almacenamiento ni dominios;
  - compruebe de vez en cuando *Settings → Billing and plans* en su cuenta.
- Para cambiar el límite prudente, edite `LEX_CUOTA_MINUTOS` en `.github/workflows/vigilancia-diaria.yml` del
  repositorio privado.

### OCR de ediciones escaneadas

Muchas ediciones del Registro Oficial de 2017 a 2025 (sobre todo suplementos y Ediciones Constitucionales) son
imágenes escaneadas sin texto. Para saber si nombran una norma, el sistema las reconoce con **Tesseract OCR** en
**GitHub Actions** (repositorio privado). No se instala nada en su computadora ni hace falta tenerla encendida.

**Qué produce.** Por cada edición, `ocr/resultados/<sha256>.json` contiene:
- la referencia oficial, la URL de procedencia, la fecha, el número y el tipo de edición, y la huella SHA-256 del PDF;
- el texto reconocido página por página, con el número de **página del PDF**;
- advertencias en los puntos delicados (números de artículo, fechas, negaciones, disposiciones derogatorias,
  cantidades y signos de puntuación);
- métricas de calidad, las versiones de las herramientas y el **estado de revisión** (`pendiente` hasta que una
  persona lo cambie).

El texto OCR **no es un texto oficial verificado ni acredita vigencia**: sirve para localizar la edición y las páginas
donde mirar. Toda cifra, negación o derogación debe confirmarse en el PDF oficial.

**Qué documentos procesa.** Solo los de `ocr/cola.json`, que `ocr_ro.py cola` prepara a partir de la localización
de reformas:
- prioridad 1: ediciones escaneadas sin las cuales no se puede decidir una cita;
- prioridad 2: ediciones ya localizadas cuyo contenido solo es legible por OCR.

Las demás ediciones escaneadas, descartadas ya por el texto de otra, no se procesan.

**Ejecutar.** Edite `ocr/solicitud.json` en el repositorio privado y súbalo (`git push`); también puede usar
*Actions → OCR del Registro Oficial → Run workflow*. Campos principales:

| Campo | Significado |
|---|---|
| `activo` | `true` para procesar; `false` detiene todo |
| `modo` | `lotes` (cola completa, en lotes) o `piloto` (solo los `documentos` indicados) |
| `max_paginas`, `max_minutos` | Límite de cada lote (por defecto 600 páginas y 40 minutos) |
| `encadenar` | `true`: al terminar un lote, si quedan documentos y hay cuota, lanza el siguiente |
| `prioridad_maxima` | 1 = solo lo imprescindible; 2 = también las ediciones localizadas |

**Detener.** Ponga `"activo": false` y súbalo. Para pararlo de inmediato, use *Actions → OCR del Registro Oficial →
Disable workflow*. Si hay un lote en curso, pulse *Cancel run* en esa ejecución.

**Reanudar.** Ponga `"activo": true` y súbalo, o vuelva a activar el workflow. Un documento a medias continúa en la
página siguiente a la última guardada. Lo ya hecho no se repite: cada resultado se identifica por la huella del PDF.
Si una cadena de lotes se interrumpe, la tarea programada de los lunes la retoma mientras queden documentos.

**Recuperar.** Los resultados están en Git; para volver atrás, use `git log -- ocr/` y `git revert`. Si un documento
falla tres veces, o el portal sirve un archivo con otra huella, queda anotado en `ocr/errores.json` y se abre un aviso
con la etiqueta `ocr-error`. Cuando lo haya revisado, borre su entrada de ese archivo para reintentarlo.

**Coste y cuota.** Antes de cada lote se miden los minutos del mes y el lote no empieza si superaría:
- `LEX_OCR_MINUTOS`: 700 minutos al mes para el OCR;
- `LEX_CUOTA_MINUTOS`: 1 500 minutos para todo el repositorio, de los 2 000 gratuitos.

Si no se pueden medir, tampoco se procesa. En ese caso abre un aviso con la etiqueta `cuota`. Ambos límites están en
`.github/workflows/ocr.yml`. GitHub reparte la cuota gratuita entre todos sus repositorios privados, y desde un
repositorio no se ve el consumo de los demás: compruébelo en *Settings → Billing and plans*.

**Revisar un resultado (en su computadora, sin internet).**
```
python3 -I scripts/ocr/ocr_ro.py estado
python3 -I scripts/ocr/ocr_ro.py texto <sha256> --pagina 5
python3 -I scripts/ocr/ocr_ro.py revisar <sha256> --estado revisado --revisor "Nombre" --nota "Cotejado el art. 60"
python3 -I scripts/compilacion/localizar_reformas.py n3 --ocr
python3 -I scripts/compilacion/historial_legislativo.py n3
```
`localizar_reformas.py --ocr` anota en cada cita las páginas exactas del PDF donde el OCR encuentra la norma. No
registra fuentes ni da nada por cotejado. El historial legislativo muestra ese dato junto a cada edición citada.

**Versiones fijadas** (en `.github/workflows/ocr.yml`):
- `tesseract-ocr` y `libtesseract5` 5.3.4-1build5;
- `tesseract-ocr-spa` 1:4.1.0-2.

Proceden del archivo oficial de Ubuntu 24.04 (`noble/universe`). El modelo español se comprueba por su huella SHA-256;
si alguna versión deja de estar disponible, el workflow falla y avisa. Para actualizarlas, cambie las versiones y la
huella y haga una nueva calibración. `poppler-utils` no se fija, para recibir las actualizaciones de seguridad de
Ubuntu; su versión queda anotada en cada resultado.

## 9. Respaldos y recuperación desde cero

**Respaldo completo** (recomendado cada mes y antes de cambios grandes):

```bash
python scripts/lex.py respaldo                  # crea copias en <carpeta personal>/lex-studium-respaldos
python scripts/lex.py respaldo --destino E:\respaldos   # por ejemplo, un disco externo
```

Crea un archivo `.bundle` por repositorio, con todo el historial. Guárdelos fuera del equipo: un disco externo o su
almacenamiento personal. Los PDF comerciales de la carpeta de consulta **no** se incluyen: consérvelos aparte.

GitHub ya conserva ambos repositorios. Además, antes de cada publicación se guardan copias de la versión anterior
(capítulo 7), y la carpeta `respaldos/` del repositorio privado contiene lo retirado del sitio en la fase 0.

**Recuperar todo en un equipo nuevo:**
1. Instale los programas (capítulo 2).
2. Clone los dos repositorios (capítulo 3). Si GitHub no estuviera disponible, use los respaldos:
   ```bash
   git clone lex-studium-AAAAMMDD-HHMM.bundle lex-studium
   git clone lex-studium-interno-AAAAMMDD-HHMM.bundle lex-studium-interno
   ```
3. Instale las dependencias y ejecute `python scripts/lex.py instalar`.
4. Copie los PDF de consulta a su carpeta.
5. Abra el panel y compruebe *Inicio* y *Vigilancia*.

**Si se perdiera el repositorio privado en GitHub:**
1. Cree uno nuevo, **privado**, con el mismo nombre.
2. Desde la copia recuperada, ejecute:
   ```bash
   git -C lex-studium-interno remote set-url origin https://github.com/<usuario>/lex-studium-interno
   git -C lex-studium-interno push -u origin --all
   ```
3. En **Actions**, active las tareas y ejecute «Vigilancia normativa diaria» con *Run workflow*.

**Si se perdiera el repositorio público:** haga lo mismo con `lex-studium`. Después active GitHub Pages en *Settings →
Pages* («Deploy from a branch», rama `main`, carpeta raíz).

**Historial expuesto.** Las cinco compilaciones retiradas en la fase 0 siguen accesibles en el historial público de Git.
La explicación y las opciones están en `docs/exposicion-historial.md` del repositorio privado. Reescribir el historial
es una decisión que queda pendiente.

## 10. Actualizar el sistema

- **Código y datos:** `python scripts/lex.py sincronizar`. El panel también sincroniza al abrirse.
- **Dependencias de Python:**
  1. cambie las versiones en `scripts/requirements.txt`;
  2. ejecute `python -m pip install --user -r scripts/requirements.txt`;
  3. ejecute `python scripts/lex.py pruebas`.
- **Playwright y Node:**
  1. cambie la versión de `playwright` en `package.json`;
  2. ejecute `npm install`, `npx playwright install chromium` y `python scripts/lex.py pruebas`;
  3. confirme también el nuevo `package-lock.json`.
- **Acciones de GitHub:** los workflows fijan `actions/checkout` por su identificador completo (SHA) y la guardia rechaza
  cualquier otra forma. Para actualizar:
  1. abra https://github.com/actions/checkout/releases;
  2. elija una versión publicada hace al menos dos semanas;
  3. copie el SHA completo de su commit;
  4. sustitúyalo en `.github/workflows/*.yml` de ambos repositorios, conservando el comentario con la versión.
- **Avisos de GitHub sobre versiones de Node en Actions:** cuando GitHub anuncie que una versión de Node deja de admitirse
  en las acciones, actualice `actions/checkout` como se indica arriba.
- **Cambios en el portal del Registro Oficial:** si la vigilancia avisa de que «el índice del Registro Oficial no lista
  mapas de ediciones», el portal cambió de estructura y hay que adaptar `scripts/vigilancia/vigilar-diario.mjs`.
  Mientras tanto, las ediciones pendientes se recuperarán solas cuando vuelva a funcionar.

Después de cualquier actualización, ejecute `python scripts/lex.py pruebas` antes de publicar.

## 11. Seguridad

- **El panel escucha solo en 127.0.0.1:** no es accesible desde la red local ni desde Internet.
  - Cada arranque crea una clave nueva; no comparta el enlace que muestra la consola.
  - El panel comprueba la cabecera *Host*, exige una segunda clave en cada operación (CSRF), no carga recursos externos
    (política de seguridad de contenido) y pide frases de confirmación para aprobar, publicar, restaurar y retirar.
- **No se guardan contraseñas ni tokens** en los repositorios ni en el panel. El acceso a GitHub lo gestiona Git: *Git
  Credential Manager* en Windows, o el gestor de credenciales de su sistema.
- **Guardias:**
  - `scripts/hooks/pre-commit` en el repositorio público y `.githooks/pre-commit` en el privado se activan con
    `lex.py instalar`;
  - además, GitHub repite la comprobación en cada envío (*Guardia de publicación* y *Guardia de privacidad*);
  - impiden guardar PDF comerciales, borradores en el sitio, datos privados en el repositorio público y documentos no
    registrados como oficiales.
- **No desactive** el antivirus, el cortafuegos ni Windows Defender. Ninguna parte del sistema lo necesita.
- Instale solo programas de sus sitios oficiales (capítulo 2). Las tareas de GitHub solo usan acciones oficiales de
  GitHub, fijadas por SHA.

## 12. Solución de problemas

| Síntoma | Solución |
|---|---|
| «Sesión no iniciada» en el panel | Abra el enlace completo que muestra la consola (cambia en cada arranque) |
| «Address already in use» | El panel ya está abierto, o use `python scripts/lex.py panel --puerto 8766` |
| `python` abre Microsoft Store (Windows) | Desactive los alias de ejecución de Python (capítulo 2) o use `py` |
| «No se encuentra el repositorio privado» | Clone `lex-studium-interno` junto a `lex-studium` o defina `LEX_INTERNO` (capítulo 3) |
| La guardia rechaza un commit | Lea el motivo: casi siempre es un PDF o un dato que no debe ir en ese repositorio. No la desactive |
| Falla «Generar PDF» | Ejecute `npm ci` y `npx playwright install chromium` |
| Falla «Contrastar» o «Cotejar reformas» con `pdftotext` | Instale Poppler (capítulo 2); en Windows, use WSL |
| «El documento oficial cambió (sha256…)» | El portal publicó otra versión del documento: revísela antes de volver a cotejar. Nunca se usa en silencio |
| Rechazo al enviar a GitHub (*push*) | Pulse «Sincronizar con GitHub», que trae primero los cambios de la vigilancia |
| Conflicto de Git al sincronizar | Si no está seguro de cómo resolverlo, no fuerce nada: haga un respaldo y consulte a alguien con experiencia en Git |
| Aviso `vigilancia-error` en GitHub | Abra el enlace del registro de la ejecución. Si es un corte del portal, se resuelve solo |
| Aviso `cuota` | La vigilancia se detuvo para no superar la cuota gratuita; se reanuda el mes siguiente (capítulo 8) |

## 13. Referencia

### Órdenes de `lex.py`

| Orden | Qué hace |
|---|---|
| `python scripts/lex.py instalar` | Comprueba el equipo y activa las guardias |
| `python scripts/lex.py panel [--puerto N]` | Sincroniza y abre el panel |
| `python scripts/lex.py estado` | Resumen en la consola |
| `python scripts/lex.py sincronizar` | Guarda y envía el repositorio privado; actualiza el público |
| `python scripts/lex.py vigilar [--desde AAAA-MM-DD] [--documentos]` | Vigilancia desde este equipo |
| `python scripts/lex.py procesar <norma> [--consulta archivo.pdf]` | Extraer, contrastar, Registro Oficial, reformas, compilar y PDF |
| `python scripts/lex.py compilar <norma>` / `pdf <norma>` | Un solo paso |
| `python scripts/lex.py publicar <norma>` / `restaurar <norma> <v>` / `retirar <norma>` | Con confirmación escrita |
| `python scripts/lex.py guardia` | Revisa el repositorio privado |
| `python scripts/lex.py pruebas` | Pruebas del sitio y de las compilaciones |
| `python scripts/lex.py respaldo [--destino carpeta]` | Copia completa con historial |

### Archivos del repositorio privado

| Archivo | Contenido |
|---|---|
| `datos/registro.json` | Normas y sus fuentes oficiales (original y reformas) |
| `datos/decisiones.json` | Decisiones jurídicas por parte, fecha de corte de vigencia y aprobaciones (se editan desde el panel) |
| `datos/historial-panel.jsonl` | Cada operación hecha desde el panel, con persona y fecha |
| `datos/publicaciones.json` | Publicaciones, restauraciones y retiradas |
| `borradores/<norma>/` | Borrador vigente (`texto.json`), versiones anteriores (`v/`), fuentes, informe y PDF del borrador |
| `oficiales/` | Documentos oficiales descargados y su catálogo con huellas SHA-256 |
| `trabajo/` | Extracciones, cotejos y cotejo de reformas |
| `vigilancia/` | Estado, latido, cuota, historial mensual, propuestas e informe de la vigilancia |
| `ocr/` | Cola, solicitud, resultados OCR por huella (`resultados/`), calibración, ejecuciones, errores, cuota y léxico |
| `respaldos/` | Copias de lo retirado del sitio |

### Versiones comprobadas (16-12-2026)

- Python 3.13.18 (mínimo 3.10)
- Node.js 22.23.5 en pruebas (el proyecto declara Node 24)
- Git 2.43
- Poppler `pdftotext` 24.02
- Tesseract OCR 5.3.4 (Leptonica 1.82.0) y modelo español `tesseract-ocr-spa` 1:4.1.0-2, solo en GitHub Actions
- Paquetes de Python, fijados en `scripts/requirements.txt`: pdfplumber 0.11.10, pdfminer.six 20260107 y pypdf 6.17.0
- Playwright 1.62.1, fijado en `package.json` y `package-lock.json`
- `actions/checkout` v7.0.1 (`3d3c42e5aac5ba805825da76410c181273ba90b1`)
- Ejecutor de GitHub Actions: `ubuntu-24.04`

### Licencias de terceros

| Componente | Licencia |
|---|---|
| pdfplumber, pdfminer.six, charset-normalizer | MIT |
| pypdf | BSD-3-Clause |
| Pillow | MIT-CMU |
| pypdfium2 | BSD-3-Clause / Apache-2.0 |
| cryptography | Apache-2.0 o BSD-3-Clause |
| Playwright | Apache-2.0 |
| pdf.js (`js/vendor/pdfjs`) | Apache-2.0 |
| Fuentes Newsreader y Archivo (`scripts/compilacion/fuentes`) | SIL Open Font License 1.1 |
| actions/checkout | MIT |
| Poppler | GPL (se usa como programa externo; no se distribuye) |
| Tesseract OCR y sus modelos de idioma | Apache-2.0 (se usa en GitHub Actions; no se distribuye) |

Los textos normativos oficiales proceden del Registro Oficial y de los portales oficiales citados en cada compilación.
Las ediciones comerciales se usan solo como referencia privada: ni sus PDF ni sus aportaciones editoriales se publican.
