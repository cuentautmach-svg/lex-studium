#!/usr/bin/env python3
"""OCR de las ediciones ESCANEADAS del Registro Oficial (Tesseract + Poppler) para LOCALIZAR y REVISAR reformas.

El texto reconocido nunca se da por correcto ni por vigente: cada resultado lleva el aviso AVISO_OCR, advertencias por
página (números de artículo, fechas, negaciones, disposiciones derogatorias, cantidades, signos de puntuación) y un
estado de revisión «pendiente» que solo una persona puede cambiar. No resuelve conflictos jurídicos ni modifica borradores.

Uso (LEX_INTERNO = copia del repositorio privado lex-studium-interno):
  python3 -I scripts/ocr/ocr_ro.py cola [--incluir SHA256 --motivo "..."]   prepara ocr/cola.json (trabajo/ro/*.json)
  python3 -I scripts/ocr/ocr_ro.py procesar [--solicitud ocr/solicitud.json] [--max-paginas N] [--max-minutos M]
                                            [--documentos SHA,SHA] [--hilos K]
  python3 -I scripts/ocr/ocr_ro.py calibrar SHA256 URL [--paginas 8]      OCR de un PDF con capa de texto fiable y cotejo
  python3 -I scripts/ocr/ocr_ro.py estimar                                 coste previsto de lo que queda en la cola
  python3 -I scripts/ocr/ocr_ro.py cuota [--plan MIN]                      minutos de Actions de este mes (solo en Actions)
  python3 -I scripts/ocr/ocr_ro.py lexico                                  ocr/lexico.txt a partir de los PDF oficiales con texto
  python3 -I scripts/ocr/ocr_ro.py texto SHA256 [--pagina N]               muestra el texto reconocido (para revisarlo)
  python3 -I scripts/ocr/ocr_ro.py revisar SHA256 --estado revisado --revisor "Nombre" [--nota "..."]
  python3 -I scripts/ocr/ocr_ro.py estado                                  resumen de la cola, resultados y errores

Resultados: ocr/resultados/<sha256 del PDF>.json (uno por documento; la huella evita repetir trabajo).
Los PDF se descargan a una carpeta temporal, se comprueba su sha256 contra el registrado y se borran al terminar.
Requisitos: python3 (solo biblioteca estándar), poppler-utils (pdftoppm, pdftotext, pdfinfo, pdfimages), tesseract-ocr
y tesseract-ocr-spa. Versiones fijadas y su procedencia: .github/workflows/ocr.yml del repositorio privado.
"""
import argparse, csv, hashlib, io, json, os, re, resource, shutil, subprocess, sys, tempfile, threading, time
import unicodedata, urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
# comun.py: el de este mismo árbol (scripts/compilacion) o, si se ejecuta la copia del repositorio privado
# (.github/scripts/ocr_ro.py), el del clon de las herramientas públicas indicado en LEX_HERRAMIENTAS
for _d in [AQUI.parent / 'compilacion'] + ([Path(os.environ['LEX_HERRAMIENTAS']) / 'scripts' / 'compilacion']
                                          if os.environ.get('LEX_HERRAMIENTAS') else []):
    if (_d / 'comun.py').exists(): sys.path.insert(0, str(_d)); break
from comun import interno, leer_json, escribir_json  # noqa: E402

AVISO_OCR = 'TEXTO OBTENIDO POR OCR · NO VERIFICADO · NO ACREDITA VIGENCIA · NO DIFUNDIR'
NOTA_OCR = ('Reconocimiento automático de una imagen escaneada. Puede confundir cifras, omitir negaciones o signos y '
            'alterar el orden de las columnas. Sirve para localizar pasajes; antes de usar cualquier dato hay que '
            'cotejarlo con la página indicada del PDF oficial. No resuelve conflictos ni acredita vigencia.')
UA = 'LexStudium-verificacion (proyecto académico; https://github.com/cuentautmach-svg/lex-studium)'
PAUSA = 1.0                      # segundos entre descargas al portal oficial
DPI, OEM, PSM, IDIOMA = 300, 1, 3, 'spa'
UMBRAL_DUDOSA = 90               # confianza (0-100) por debajo de la cual se advierte un dato sensible
UMBRAL_BAJA = 80                 # palabra de baja confianza (métrica)
SEGUNDA_SI = 94                  # confianza media por debajo de la cual se prueba una segunda pasada umbralizada
UMBRAL_BINARIO = 180             # nivel de gris (0-255) que separa tinta de fondo en la segunda pasada
MAX_ADVERTENCIAS = 80            # por página; el resto se cuenta
MAX_INTENTOS = 3                 # descargas o procesamientos fallidos antes de dejar un documento para revisión humana
CAPA_MIN = 200                   # caracteres de la capa de texto por debajo de los cuales la página se reconoce por OCR
IMAGEN_MIN = 0.30                # fracción de la página cubierta por imágenes a partir de la cual se reconoce por OCR
# Ediciones mixtas (casi todo con capa de texto y algunas páginas escaneadas), añadidas por la vigilancia con
# «solo_paginas_sin_capa»: se reconocen solo las páginas cuya capa de texto (pdftotext sin -layout, como la vigilancia)
# tiene menos de «umbral_capa» caracteres; el resto ya lo leyó la vigilancia y no se guarda aquí.
NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
               'noviembre', 'diciembre']
MESES = set(NOMBRES_MES) | {'setiembre'}
NEGACIONES = {'no', 'ni', 'sin', 'nunca', 'jamas', 'tampoco', 'nadie', 'ninguno', 'ninguna', 'ningun', 'nada',
              'salvo', 'excepto', 'prohibido', 'prohibida', 'prohibese', 'prohibe'}
VERBOS_REFORMA = ('sustitu', 'reform', 'agreg', 'suprim', 'elimin', 'incorpor', 'anad', 'refund', 'renumer', 'interpret')
ARTICULO = {'art', 'arts', 'articulo', 'articulos'}
CIFRA_CONFUSA = re.compile(r'\d[OoIlSBZ|]|[OoIlSBZ|]\d')
PRIORIDAD_TIPO = ['disposicion_derogatoria', 'negacion', 'numero_articulo', 'fecha', 'cantidad', 'cifra_dudosa',
                  'verbo_de_reforma', 'palabra_breve_dudosa', 'puntuacion_dudosa']
AHORA = lambda: datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def llano(s):
    return unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower()


def carpeta():
    d = interno() / 'ocr'; (d / 'resultados').mkdir(parents=True, exist_ok=True); return d


def guardar(ruta, datos, compacto=False):
    """Escritura atómica: un corte a mitad nunca deja un JSON a medias."""
    ruta = Path(ruta); tmp = ruta.with_suffix(ruta.suffix + '.tmp')
    escribir_json(tmp, datos, compacto); os.replace(tmp, ruta)


def salida(clave, valor):
    """Valor para los pasos siguientes de GitHub Actions (no hace nada fuera de Actions)."""
    f = os.environ.get('GITHUB_OUTPUT')
    if f:
        with open(f, 'a', encoding='utf-8') as h: h.write('%s=%s\n' % (clave, valor))


def resumen_actions(md):
    f = os.environ.get('GITHUB_STEP_SUMMARY')
    if f:
        with open(f, 'a', encoding='utf-8') as h: h.write(md + '\n')


def ejecutar(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, check=True, **kw)


# ---------------------------------------------------------------- herramientas y versiones
def versiones():
    v = {}
    try:
        t = ejecutar(['tesseract', '--version']).stdout.decode(errors='replace').splitlines()
        v['tesseract'] = t[0].strip(); v['leptonica'] = next((x.strip() for x in t if 'leptonica' in x), '')
    except (OSError, subprocess.CalledProcessError): v['tesseract'] = 'no instalado'
    try: v['poppler'] = ejecutar(['pdftoppm', '-v']).stderr.decode(errors='replace').splitlines()[0].strip()
    except (OSError, subprocess.CalledProcessError, IndexError): v['poppler'] = 'no instalado'
    try:
        q = ejecutar(['dpkg-query', '-W', '-f=${Package}=${Version}\n', 'tesseract-ocr', 'tesseract-ocr-spa',
                      'libtesseract5', 'poppler-utils']).stdout.decode()
        v['paquetes_ubuntu'] = [x for x in q.splitlines() if x]
    except (OSError, subprocess.CalledProcessError): pass
    m = modelo()
    if m: v['modelo'] = {'archivo': str(m), 'sha256': huella(m)}
    v['python'] = sys.version.split()[0]
    return v


def modelo():
    td = os.environ.get('TESSDATA_PREFIX')
    if td and (Path(td) / (IDIOMA + '.traineddata')).is_file(): return Path(td) / (IDIOMA + '.traineddata')
    try:
        t = ejecutar(['tesseract', '--list-langs']).stdout.decode(errors='replace')
        d = re.search(r'"([^"]+)"', t)
        if d and (Path(d.group(1)) / (IDIOMA + '.traineddata')).is_file(): return Path(d.group(1)) / (IDIOMA + '.traineddata')
    except (OSError, subprocess.CalledProcessError): pass
    return None


def huella(ruta):
    h = hashlib.sha256()
    with open(ruta, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()


# ---------------------------------------------------------------- memoria
class Memoria:
    """Pico de memoria del sistema (MemTotal - MemAvailable) mientras dura el procesamiento, muestreado cada 0,5 s."""
    def __init__(self):
        self.base = self.usada(); self.pico = self.base; self._fin = threading.Event()
        self._h = threading.Thread(target=self._bucle, daemon=True); self._h.start()

    @staticmethod
    def usada():
        try:
            m = dict(x.split(':', 1) for x in open('/proc/meminfo').read().splitlines() if ':' in x)
            return (int(m['MemTotal'].split()[0]) - int(m['MemAvailable'].split()[0])) // 1024
        except (OSError, KeyError, ValueError): return 0

    def _bucle(self):
        while not self._fin.wait(0.5): self.pico = max(self.pico, self.usada())

    def parar(self):
        self._fin.set(); self._h.join(2)
        hijo = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss // 1024
        propio = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024
        return {'sistema_base_mb': self.base, 'sistema_pico_mb': self.pico, 'incremento_pico_mb': self.pico - self.base,
                'proceso_hijo_maximo_mb': hijo, 'proceso_python_mb': propio}


# ---------------------------------------------------------------- descarga
def descargar(url, destino, esperado=None):
    """Descarga en bloques, calcula el sha256 al vuelo y comprueba que sea un PDF."""
    ultimo = None
    for i in range(3):
        try:
            h = hashlib.sha256(); n = 0
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=120) as r, open(destino, 'wb') as f:
                for b in iter(lambda: r.read(1 << 20), b''):
                    h.update(b); f.write(b); n += len(b)
            time.sleep(PAUSA)
            with open(destino, 'rb') as f:
                if f.read(5) != b'%PDF-': raise ValueError('la respuesta no es un PDF')
            return h.hexdigest(), n
        except Exception as e:  # noqa: BLE001 - se reintenta y se informa
            ultimo = e; time.sleep(5 * (i + 1))
    raise RuntimeError('No se pudo descargar %s: %s' % (url, ultimo))


# ---------------------------------------------------------------- análisis del PDF
def info_pdf(pdf):
    t = ejecutar(['pdfinfo', str(pdf)]).stdout.decode(errors='replace')
    paginas = int(re.search(r'^Pages:\s+(\d+)', t, re.M).group(1))
    m = re.search(r'^Page size:\s+([\d.]+) x ([\d.]+)', t, re.M)
    area = (float(m.group(1)) / 72) * (float(m.group(2)) / 72) if m else 8.27 * 11.69
    return paginas, area


def cobertura_imagenes(pdf, area):
    """Fracción de cada página cubierta por imágenes (pulgadas² según su resolución), para detectar páginas escaneadas."""
    cob = Counter()
    try: t = ejecutar(['pdfimages', '-list', str(pdf)], timeout=600).stdout.decode(errors='replace')
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired): return cob
    for linea in t.splitlines()[2:]:
        c = linea.split()
        if len(c) < 14 or c[2] != 'image': continue
        try: cob[int(c[0])] += (int(c[3]) / max(1, int(c[12]))) * (int(c[4]) / max(1, int(c[13])))
        except ValueError: continue
    return Counter({k: min(1.0, v / area) for k, v in cob.items()})


def capa_simple(pdf):
    """Capa de texto por página sin -layout: el mismo criterio que la vigilancia por texto completo."""
    try: t = ejecutar(['pdftotext', '-enc', 'UTF-8', str(pdf), '-'], timeout=900).stdout.decode('utf-8', 'replace')
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired): return []
    return t.split('\f')


def capa_de_texto(pdf):
    try: t = ejecutar(['pdftotext', '-layout', str(pdf), '-'], timeout=900).stdout.decode('utf-8', 'replace')
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired): return []
    return t.split('\f')


# ---------------------------------------------------------------- OCR de una página
def tesseract(img, tessdata=None):
    cmd = ['tesseract', str(img), 'stdout', '--dpi', str(DPI), '-l', IDIOMA, '--oem', str(OEM), '--psm', str(PSM),
           '-c', 'tessedit_create_tsv=1', '-c', 'tessedit_create_txt=0']
    if tessdata: cmd[3:3] = ['--tessdata-dir', tessdata]
    return ejecutar(cmd, timeout=900, env=dict(os.environ, OMP_THREAD_LIMIT='1')).stdout.decode('utf-8', 'replace')


def umbralizar(pgm, destino, umbral=UMBRAL_BINARIO):
    """Blanco y negro con un umbral fijo (solo biblioteca estándar: PGM binario P5). Borra la marca de agua gris clara
    («CORTE CONSTITUCIONAL DEL ECUADOR») que el archivo de la Corte superpone a las ediciones y confunde al OCR."""
    datos = Path(pgm).read_bytes()
    m = re.match(rb'P5\s+(?:#[^\n]*\n\s*)*(\d+)\s+(\d+)\s+(\d+)\s', datos)
    if not m or int(m.group(3)) != 255: return False
    tabla = bytes(255 if v > umbral else 0 for v in range(256))
    Path(destino).write_bytes(datos[:m.end()] + datos[m.end():].translate(tabla))
    return True


def calidad(met):
    """Orden para elegir entre pasadas: primero la proporción de palabras del léxico oficial, después la confianza."""
    return (met.get('tasa_lexico') or 0, met.get('confianza_media') or 0)


def ocr_pagina(pdf, n, tmp, lex, tessdata=None):
    """OCR de una página. Si la confianza media queda por debajo de SEGUNDA_SI, repite con la imagen umbralizada y se
    queda con la pasada de mejor calidad (anotada en «preproceso»). Devuelve (texto, métricas, advertencias, preproceso,
    segundos de render, segundos de OCR)."""
    base = Path(tmp) / ('p%05d' % n)
    t0 = time.monotonic()
    ejecutar(['pdftoppm', '-r', str(DPI), '-gray', '-singlefile', '-f', str(n), '-l', str(n), str(pdf), str(base)], timeout=600)
    img = base.with_suffix('.pgm'); t1 = time.monotonic()
    texto, met, adv = analizar(tesseract(img, tessdata), lex); pre = 'ninguno'
    if met['palabras'] >= 20 and (met['confianza_media'] or 0) < SEGUNDA_SI:
        img2 = base.with_name(base.name + '-u.pgm')
        if umbralizar(img, img2):
            t2, m2, a2 = analizar(tesseract(img2, tessdata), lex)
            met['segunda_pasada'] = {'umbral': UMBRAL_BINARIO, 'confianza_media': m2['confianza_media'],
                                     'tasa_lexico': m2.get('tasa_lexico'), 'elegida': calidad(m2) > calidad(met)}
            if calidad(m2) > calidad(met):
                m2['segunda_pasada'] = dict(met['segunda_pasada'], confianza_primera=met['confianza_media'],
                                            tasa_lexico_primera=met.get('tasa_lexico'))
                m2['segunda_pasada'].pop('confianza_media', None); m2['segunda_pasada'].pop('tasa_lexico', None)
                texto, met, adv, pre = t2, m2, a2, 'umbral_%d' % UMBRAL_BINARIO
            img2.unlink(missing_ok=True)
    t2 = time.monotonic()
    img.unlink(missing_ok=True)
    return texto, met, adv, pre, round(t1 - t0, 3), round(t2 - t1, 3)


def palabras_tsv(tsv):
    filas = csv.DictReader(io.StringIO(tsv), delimiter='\t', quoting=csv.QUOTE_NONE)
    out = []
    for f in filas:
        if f.get('level') != '5' or not (f.get('text') or '').strip(): continue
        try: conf = float(f['conf'])
        except (TypeError, ValueError): continue
        out.append({'t': f['text'].strip(), 'c': conf, 'k': (int(f['block_num']), int(f['par_num']), int(f['line_num']))})
    return out


def componer(palabras):
    """Texto de la página a partir del TSV: una línea por renglón, línea en blanco entre bloques. Devuelve (texto, nº de
    línea de cada palabra, líneas)."""
    lineas, nlin, previo = [], [], None
    for p in palabras:
        b, par, ln = p['k']
        if previo is None or (b, par, ln) != previo:
            if previo is not None and b != previo[0]: lineas.append('')
            lineas.append(p['t'])
        else:
            lineas[-1] += ' ' + p['t']
        nlin.append(len(lineas)); previo = (b, par, ln)
    return '\n'.join(lineas), nlin, lineas


def advertir(palabras, nlin, lineas):
    """Advertencias jurídicas: solo señalan dónde mirar en el PDF oficial; nunca corrigen el texto."""
    adv = []; vistas = set()          # cada palabra se advierte una sola vez
    def add(tipo, i, conf=None, nota=None):
        if i in vistas: return
        vistas.add(i); ln = nlin[i]; frag = lineas[ln - 1]
        a = {'tipo': tipo, 'palabra': palabras[i]['t'], 'confianza': round(conf if conf is not None else palabras[i]['c'], 1),
             'linea': ln, 'fragmento': frag[:160]}
        if nota: a['nota'] = nota
        adv.append(a)
    L = [llano(p['t']).strip('.,;:()[]«»"“”\'-') for p in palabras]
    n = len(palabras)
    for i, p in enumerate(palabras):
        t, c, w = p['t'], p['c'], L[i]
        digitos = any(ch.isdigit() for ch in t)
        if w.startswith('derog'):
            add('disposicion_derogatoria', i, nota='revisar siempre en el PDF oficial' + (' (lectura dudosa)' if c < UMBRAL_DUDOSA else ''))
            continue
        if w in NEGACIONES and c < UMBRAL_DUDOSA:
            add('negacion', i); continue
        if w in ARTICULO:
            sig = [j for j in range(i + 1, min(n, i + 4)) if any(ch.isdigit() for ch in palabras[j]['t'])][:2]
            dud = [j for j in sig if palabras[j]['c'] < UMBRAL_DUDOSA or CIFRA_CONFUSA.search(palabras[j]['t'])]
            if dud: add('numero_articulo', dud[0], nota='número de artículo de lectura dudosa')
            elif c < UMBRAL_BAJA: add('numero_articulo', i, nota='la palabra «artículo» se leyó con baja confianza')
            continue
        if w in MESES:
            ventana = [j for j in range(max(0, i - 3), min(n, i + 4)) if j != i and any(ch.isdigit() for ch in palabras[j]['t'])]
            dud = [j for j in ventana if palabras[j]['c'] < UMBRAL_DUDOSA or CIFRA_CONFUSA.search(palabras[j]['t'])]
            if dud or c < UMBRAL_BAJA:
                add('fecha', dud[0] if dud else i, conf=min([palabras[j]['c'] for j in dud] + [c]), nota='fecha de lectura dudosa')
            continue
        if digitos and CIFRA_CONFUSA.search(t):
            add('cifra_dudosa', i, nota='letras y cifras mezcladas (O/0, l/1, S/5, B/8)'); continue
        if digitos and c < UMBRAL_DUDOSA:
            sig = L[i + 1] if i + 1 < n else ''
            monetaria = '$' in t or '%' in t or sig in ('dolares', 'usd', '%', 'por', 'salarios', 'remuneraciones', 'sbu')
            add('cantidad' if monetaria else 'cifra_dudosa', i); continue
        if c < UMBRAL_DUDOSA and w.startswith(VERBOS_REFORMA):
            add('verbo_de_reforma', i); continue
        letras = re.sub(r'[^a-zñ]', '', w)
        if c < 60 and 0 < len(letras) <= 3:
            add('palabra_breve_dudosa', i, nota='podría ser una negación u otra palabra breve mal leída'); continue
        if c < 70 and re.search(r'[.,;:]$', t):
            add('puntuacion_dudosa', i)
    adv.sort(key=lambda a: (PRIORIDAD_TIPO.index(a['tipo']), a['linea']))
    return adv


def lexico():
    p = carpeta() / 'lexico.txt'
    if not p.is_file(): return None
    return set(x for x in p.read_text(encoding='utf-8').split() if x)


def analizar(tsv, lex):
    palabras = palabras_tsv(tsv)
    texto, nlin, lineas = componer(palabras)
    confs = [p['c'] for p in palabras]
    adv = advertir(palabras, nlin, lineas) if palabras else []
    m = {'palabras': len(palabras), 'confianza_media': round(sum(confs) / len(confs), 1) if confs else None,
         'palabras_baja_confianza': sum(c < UMBRAL_BAJA for c in confs)}
    if lex is not None:
        alfa = [unicodedata.normalize('NFC', p['t']).strip('.,;:()[]«»"“”\'-¿?¡!').lower() for p in palabras]
        alfa = [w for w in alfa if len(w) >= 3 and w.isalpha()]
        if alfa: m['tasa_lexico'] = round(sum(w in lex for w in alfa) / len(alfa), 3)
    return texto, m, adv


# ---------------------------------------------------------------- cola
def referencia_oficial(e):
    f = e.get('fecha') or ''
    try:
        a, mm, d = f.split('-'); larga = '%d de %s de %s' % (int(d), NOMBRES_MES[int(mm) - 1], a)
    except (ValueError, IndexError): larga = f
    t = (e.get('titulo') or 'Registro Oficial').strip()
    if llano(t) == 'registro oficial': return 'Registro Oficial No. %s, %s' % (e.get('numero'), larga)
    return '%s del Registro Oficial No. %s, %s' % (t, e.get('numero'), larga)


MOTIVOS = {
    'sin_mencion_en_texto': 'Ninguna edición con texto nombra la norma: el OCR puede revelar la reforma en las escaneadas.',
    'sin_edicion': 'La cita no coincide con ninguna edición; esta es la candidata más próxima y está escaneada.',
    'varias': 'Varias ediciones del mismo número y fecha; esta está escaneada y no se pudo descartar por su texto.',
    'candidata_probable': 'Candidata probable para una cita con número o fecha inexactos; está escaneada.',
}


def cola(a):
    base = interno(); d = carpeta(); previa = leer_json(d / 'cola.json', {})
    cat = leer_json(base / 'oficiales' / 'catalogo.json', {'documentos': [], 'descartados': []})
    en_cat = {x.get(k) for x in cat['documentos'] + cat.get('descartados', []) for k in ('sha256', 'sha256_pdf')} - {None}
    # PDF de más de 80 MB: el catálogo guarda su texto; la huella que identifica el PDF del portal es sha256_pdf
    de_texto = {x['sha256']: x['sha256_pdf'] for x in cat['documentos'] + cat.get('descartados', [])
                if str(x.get('archivo', '')).endswith('.txt') and x.get('sha256_pdf')}
    docs = {}
    def add(e, prioridad, motivo, norma, r):
        sha = de_texto.get(e.get('sha256'), e.get('sha256'))
        if not sha or not e.get('url'): return
        x = docs.setdefault(sha, {'sha256': sha, 'url': e['url'], 'uuid': e.get('uuid'),
                                  'edicion': {'titulo': e.get('titulo'), 'numero': e.get('numero'), 'fecha': e.get('fecha'),
                                              'paginas': e.get('paginas')},
                                  'referencia_oficial': referencia_oficial(e), 'caracteres_por_pagina': e.get('caracteres_por_pagina'),
                                  'en_catalogo': sha in en_cat, 'prioridad': prioridad, 'motivos': [], 'citas': []})
        x['prioridad'] = min(x['prioridad'], prioridad)
        if motivo not in x['motivos']: x['motivos'].append(motivo)
        cita = {'norma': norma, 'cita': ' '.join(s for s in (r.get('tipo'), r.get('numero'), r.get('fecha')) if s),
                'localizacion': r.get('localizacion'), 'partes': len(r.get('partes') or [])}
        if cita not in x['citas']: x['citas'].append(cita)
    excluidas = 0; todas = {}
    for f in sorted((base / 'trabajo' / 'ro').glob('*.json')):
        t = leer_json(f); norma = t.get('norma') or f.stem
        for r in t.get('referencias', []):
            for e in (r.get('ediciones') or []) + (r.get('candidatas_probadas') or []) + ([r['pdf']] if r.get('pdf') else []):
                todas.setdefault(e.get('sha256'), []).append((norma, r, e))
            if r.get('pdf'):
                if r['pdf'].get('escaneada'):
                    add(r['pdf'], 2, 'Edición localizada, pero escaneada: el OCR permite cotejar su contenido.', norma, r)
                excluidas += sum(1 for e in r.get('ediciones') or [] if e.get('escaneada') and e.get('sha256') != r['pdf'].get('sha256'))
                continue
            for e in (r.get('ediciones') or []) + (r.get('candidatas_probadas') or []):
                if e.get('escaneada'): add(e, 1, MOTIVOS.get(r.get('localizacion'), 'Edición escaneada sin decidir.'), norma, r)
    manuales = previa.get('manuales', [])
    if a.incluir:
        if not re.fullmatch(r'[0-9a-f]{64}', a.incluir): sys.exit('--incluir necesita un sha256')
        if not a.motivo: sys.exit('--incluir necesita --motivo')
        manuales = [m for m in manuales if m['sha256'] != a.incluir] + [{'sha256': a.incluir, 'motivo': a.motivo, 'forzar_ocr': True}]
    for m in manuales:
        x = docs.get(m['sha256'])
        if not x:  # buscarlo en el catálogo
            e = next((y for y in cat['documentos'] + cat.get('descartados', []) if m['sha256'] in (y.get('sha256'), y.get('sha256_pdf'))), None)
            if not e: print('Aviso: %s no está en el catálogo; no se añade.' % m['sha256'][:12]); continue
            ed = e.get('edicion') or {}
            x = docs[m['sha256']] = {'sha256': m['sha256'], 'url': e['url'], 'uuid': e.get('uuid'),
                                     'edicion': {'titulo': ed.get('tipo'), 'numero': ed.get('numero'), 'fecha': ed.get('fecha'),
                                                 'paginas': ed.get('paginas')},
                                     'referencia_oficial': referencia_oficial({'titulo': ed.get('tipo'), 'numero': ed.get('numero'), 'fecha': ed.get('fecha')}),
                                     'en_catalogo': True, 'prioridad': 1, 'motivos': [], 'citas': []}
        x['prioridad'] = 1; x['forzar_ocr'] = bool(m.get('forzar_ocr'))
        for norma, r, e in todas.get(m['sha256'], []): add(e, 1, m['motivo'], norma, r)
        if m['motivo'] not in x['motivos']: x['motivos'].append(m['motivo'])
    # las ediciones que añade la vigilancia por texto completo (vigilancia/texto_completo.py) no salen de trabajo/ro:
    # se conservan tal como estaban para no perder su prioridad ni su rastro
    for x in previa.get('documentos', []):
        if x.get('sha256') and x['sha256'] not in docs and any(str(m).startswith('Vigilancia') for m in x.get('motivos', [])):
            docs[x['sha256']] = x
    lista =sorted(docs.values(), key=lambda x: (x['prioridad'], x['edicion']['fecha'] or '', x['sha256']))
    paginas = sum(npag(x) for x in lista)
    guardar(d / 'cola.json', {
        'nota': 'Ediciones oficiales escaneadas que necesitan OCR para localizar o cotejar reformas. Prioridad 1: sin '
                'ellas no se puede decidir la cita; 2: edición ya localizada cuyo contenido solo es legible por OCR. '
                'Las demás ediciones escaneadas (otras del mismo número y fecha, ya descartadas por el texto de la '
                'elegida) no se procesan.',
        'actualizada': AHORA(), 'documentos_total': len(lista), 'paginas_total': paginas,
        'excluidas_por_innecesarias': excluidas, 'manuales': manuales, 'documentos': lista})
    print('Cola: %d documentos, %d páginas (prioridad 1: %d; 2: %d). Excluidas por innecesarias: %d.' % (
        len(lista), paginas, sum(x['prioridad'] == 1 for x in lista), sum(x['prioridad'] == 2 for x in lista), excluidas))
    sin_cat = [x['sha256'][:12] for x in lista if not x['en_catalogo']]
    if sin_cat: print('Aviso: no están en oficiales/catalogo.json: %s' % ', '.join(sin_cat))


def npag(x):
    if x.get('paginas_estimadas') is not None: return int(x['paginas_estimadas'])     # edición mixta: solo sus páginas sin capa
    try: return int(str(x['edicion'].get('paginas') or 0).split()[0])
    except ValueError: return 0


# ---------------------------------------------------------------- estado
def resultado(sha):
    return leer_json(carpeta() / 'resultados' / (sha + '.json'), {})


def situacion(x, errores):
    r = resultado(x['sha256'])
    if r.get('procesamiento', {}).get('estado') == 'completo': return 'hecho'
    e = errores.get(x['sha256'], {})
    if e.get('bloqueado') or e.get('intentos', 0) >= MAX_INTENTOS: return 'error'
    return 'parcial' if r else 'pendiente'


def estado(a=None):
    d = carpeta(); c = leer_json(d / 'cola.json', {'documentos': []}); err = leer_json(d / 'errores.json', {})
    s = Counter(); p = Counter()
    for x in c['documentos']:
        e = situacion(x, err); s[e] += 1; p[e] += npag(x)
    print('Cola OCR: %d documentos · hechos %d (%d p.) · parciales %d · pendientes %d (%d p.) · con error %d' % (
        len(c['documentos']), s['hecho'], p['hecho'], s['parcial'], s['pendiente'], p['pendiente'] + p['parcial'], s['error']))
    for sha, e in err.items(): print('  error %s: %s' % (sha[:12], e.get('ultimo_error')))
    salida('pendientes', s['pendiente'] + s['parcial']); salida('paginas_pendientes', p['pendiente'] + p['parcial'])
    salida('hechos', s['hecho']); salida('errores', s['error'])
    return s, p


# ---------------------------------------------------------------- procesamiento
def procesar(a):
    inicio = time.monotonic(); d = carpeta()
    sol = leer_json(Path(a.solicitud), {}) if a.solicitud else {}
    if sol and sol.get('activo') is False:
        print('La solicitud %s está desactivada («activo»: false): no se procesa nada.' % sol.get('id')); salida('pendientes', 0); return
    max_pag = a.max_paginas or sol.get('max_paginas') or 600
    max_min = a.max_minutos or sol.get('max_minutos') or 40
    pmax = sol.get('prioridad_maxima', 2)
    elegidos = [x for x in (a.documentos or '').split(',') if x] or sol.get('documentos') or []
    hilos = a.hilos or sol.get('hilos') or os.cpu_count() or 2
    tessdata = sol.get('tessdata')
    c = leer_json(d / 'cola.json', {'documentos': []}); err = leer_json(d / 'errores.json', {})
    for sha in sol.get('rehacer') or []:      # resultados hechos con parámetros anteriores: se rehacen una sola vez
        r = resultado(sha); par = r.get('procesamiento', {}).get('parametros', {})
        if r and par.get('umbral_segunda_pasada') != UMBRAL_BINARIO:
            (d / 'resultados' / (sha + '.json')).unlink(); print('Se rehace %s con los parámetros actuales (el anterior queda en Git).' % sha[:12])
    lex = lexico(); ver = versiones()
    if 'no instalado' in (ver.get('tesseract'), ver.get('poppler')): sys.exit('Faltan Tesseract o Poppler: %s' % ver)
    cand = [x for x in c['documentos'] if situacion(x, err) in ('pendiente', 'parcial')]
    if elegidos: cand = [x for x in cand if x['sha256'] in elegidos] + \
        [{'sha256': s, 'faltante': True} for s in elegidos if s not in {y['sha256'] for y in c['documentos']}]
    else: cand = [x for x in cand if x['prioridad'] <= pmax]
    for x in [y for y in cand if y.get('faltante')]: print('Aviso: %s no está en ocr/cola.json; no se procesa.' % x['sha256'][:12])
    cand = [x for x in cand if not x.get('faltante')]
    cand.sort(key=lambda x: (situacion(x, err) != 'parcial', x['prioridad'], npag(x)))
    print('Tesseract: %s · %s · hilos %d · límite %d páginas / %d min · %d documentos candidatos' % (
        ver.get('tesseract'), ver.get('poppler'), hilos, max_pag, max_min, len(cand)))
    mem = Memoria(); hechas = 0; informe = []
    for x in cand:
        restante_min = max_min - (time.monotonic() - inicio) / 60
        if hechas >= max_pag or restante_min < 2: break
        faltan_doc = npag(x) - len(resultado(x['sha256']).get('paginas', []))
        if hechas and faltan_doc > max_pag - hechas: continue      # no empezar un documento que no cabe: evita descargas repetidas
        try:
            r = documento(x, d, hilos, max_pag - hechas, inicio + max_min * 60 - 90, lex, ver, tessdata)
        except Exception as e:  # noqa: BLE001 - se registra y se sigue con el siguiente
            ent = err.setdefault(x['sha256'], {'intentos': 0})
            ent['intentos'] += 1; ent['ultimo_error'] = str(e)[:500]; ent['fecha'] = AHORA()
            ent['referencia_oficial'] = x.get('referencia_oficial'); ent['url'] = x.get('url')
            if 'sha256 distinto' in str(e): ent['bloqueado'] = True
            guardar(d / 'errores.json', err); print('ERROR %s: %s' % (x['sha256'][:12], e)); continue
        if x['sha256'] in err: err.pop(x['sha256']); guardar(d / 'errores.json', err)
        hechas += r['paginas_procesadas']; informe.append(r)
    m = mem.parar(); dur = time.monotonic() - inicio
    s, p = estado()
    ocr_s = sum(r['segundos'] for r in informe)
    fila = {'fecha': AHORA(), 'solicitud': sol.get('id'), 'ejecucion': ejecucion_url(), 'lote': os.environ.get('LEX_LOTE'),
            'hilos': hilos, 'cpu': os.cpu_count(), 'documentos': [r['sha256'] for r in informe],
            'documentos_completos': sum(r['completo'] for r in informe), 'paginas': hechas,
            'paginas_ocr': sum(r['paginas_ocr'] for r in informe), 'segundos_procesamiento': round(ocr_s, 1),
            'segundos_por_pagina': round(ocr_s / hechas, 2) if hechas else None,
            'segundos_descarga': round(sum(r['segundos_descarga'] for r in informe), 1),
            'segundos_script': round(dur, 1), 'segundos_desde_inicio_trabajo': desde_inicio_trabajo(),
            'bytes_descargados': sum(r['bytes_pdf'] for r in informe),
            'bytes_resultados': sum(r['bytes_resultado'] for r in informe), 'memoria': m, 'versiones': ver,
            'quedan_documentos': s['pendiente'] + s['parcial'], 'quedan_paginas': p['pendiente'] + p['parcial']}
    with open(d / 'ejecuciones.jsonl', 'a', encoding='utf-8') as f: f.write(json.dumps(fila, ensure_ascii=False) + '\n')
    salida('paginas', hechas); salida('pendientes', s['pendiente'] + s['parcial']); salida('errores', s['error'])
    md = ['### OCR del Registro Oficial', '', '| Documento | Páginas | s/página | Confianza media | Léxico | Advertencias |', '|---|---|---|---|---|---|']
    for r in informe:
        md.append('| %s | %d%s | %s | %s | %s | %d |' % (r['referencia'], r['paginas_procesadas'], '' if r['completo'] else ' (parcial)',
                  r['spp'], r['confianza'], r.get('lexico', '–'), r['advertencias']))
    md += ['', 'Memoria: pico del sistema %d MB (base %d MB); mayor proceso hijo %d MB.' % (
        m['sistema_pico_mb'], m['sistema_base_mb'], m['proceso_hijo_maximo_mb']),
        'Quedan %d documentos (%d páginas).' % (fila['quedan_documentos'], fila['quedan_paginas'])]
    resumen_actions('\n'.join(md)); print('\n'.join(md))


def ejecucion_url():
    if os.environ.get('GITHUB_RUN_ID'):
        return '%s/%s/actions/runs/%s' % (os.environ.get('GITHUB_SERVER_URL', 'https://github.com'),
                                          os.environ.get('GITHUB_REPOSITORY'), os.environ['GITHUB_RUN_ID'])
    return None


def desde_inicio_trabajo():
    """Segundos desde que empezó el trabajo de Actions (LEX_INICIO_TRABAJO, fijado en su primer paso)."""
    t = os.environ.get('LEX_INICIO_TRABAJO')
    try: return round(time.time() - int(t), 1) if t else None
    except ValueError: return None


def documento(x, d, hilos, max_pag, limite, lex, ver, tessdata):
    sha = x['sha256']; ruta = d / 'resultados' / (sha + '.json'); res = leer_json(ruta, {})
    hechas = {p['pagina'] for p in res.get('paginas', [])}
    with tempfile.TemporaryDirectory(prefix='lex-ocr-') as tmp:
        pdf = Path(tmp) / 'documento.pdf'
        t0 = time.monotonic()
        real, n = descargar(x['url'], pdf)
        tdesc = time.monotonic() - t0
        if real != sha:
            raise RuntimeError('sha256 distinto del registrado (%s): el portal sirve otro archivo; requiere revisión humana' % real)
        paginas, area = info_pdf(pdf)
        cob = cobertura_imagenes(pdf, area); capa = capa_de_texto(pdf)
        if not res:
            res = {'aviso': AVISO_OCR, 'nota': NOTA_OCR,
                   'fuente': {'referencia_oficial': x.get('referencia_oficial'), 'edicion': x.get('edicion'),
                              'url': x['url'], 'uuid': x.get('uuid'), 'sha256': sha, 'bytes': n, 'paginas_pdf': paginas,
                              'portal': 'Registro Oficial (archivo servido por esacc.corteconstitucional.gob.ec)'},
                   'citada_por': x.get('citas', []), 'motivos': x.get('motivos', []),
                   'revision': {'estado': 'pendiente', 'revisor': None, 'fecha': None, 'observaciones': []},
                   'procesamiento': {'estado': 'parcial', 'inicio': AHORA(),
                                     'parametros': {'dpi': DPI, 'oem': OEM, 'psm': PSM, 'idioma': IDIOMA, 'escala': 'grises',
                                                    'segunda_pasada_si_confianza_menor_que': SEGUNDA_SI,
                                                    'umbral_segunda_pasada': UMBRAL_BINARIO,
                                                    'umbral_dudosa': UMBRAL_DUDOSA, 'capa_minima': CAPA_MIN,
                                                    'imagen_minima': IMAGEN_MIN, 'modelo_alternativo': tessdata},
                                     'herramientas': ver, 'ejecuciones': []},
                   'paginas': []}
        objetivo = None
        if x.get('solo_paginas_sin_capa'):     # edición mixta: solo las páginas sin capa de texto
            objetivo = res['procesamiento'].get('paginas_objetivo')
            if objetivo is None:
                simple = capa_simple(pdf); umbral = int(x.get('umbral_capa') or CAPA_MIN)
                objetivo = [i for i in range(1, paginas + 1) if len((simple[i - 1] if i - 1 < len(simple) else '').strip()) < umbral]
                res['procesamiento']['paginas_objetivo'] = objetivo
                res['fuente']['modo'] = 'paginas_sin_capa'
                res['fuente']['nota_modo'] = ('Edición mixta: solo se reconocen las %d páginas cuya capa de texto tiene menos de %d '
                                              'caracteres; las demás se leen de la capa de texto del PDF oficial y no se guardan aquí.'
                                              % (len(objetivo), umbral))
        faltan = [i for i in (objetivo if objetivo is not None else range(1, paginas + 1)) if i not in hechas][:max_pag]
        nuevas = []; tr = to = 0.0
        def una(i):
            texto_capa = capa[i - 1] if i - 1 < len(capa) else ''
            ncapa = len(texto_capa.strip())
            if objetivo is None and not x.get('forzar_ocr') and ncapa >= CAPA_MIN and cob.get(i, 0) < IMAGEN_MIN:
                return {'pagina': i, 'metodo': 'capa_de_texto', 'caracteres_capa': ncapa,
                        'cobertura_imagen': round(cob.get(i, 0), 2), 'texto': texto_capa.rstrip(),
                        'advertencias': [], 'metricas': {}}, 0, 0
            texto, met, adv, pre, sr, so = ocr_pagina(pdf, i, tmp, lex, tessdata)
            pg = {'pagina': i, 'metodo': 'ocr', 'preproceso': pre, 'caracteres_capa': ncapa,
                  'cobertura_imagen': round(cob.get(i, 0), 2), 'metricas': met, 'texto': texto}
            avisos_pag = []
            if met['palabras'] < 20: avisos_pag.append('pagina_casi_vacia: puede ser una imagen, un sello o una página en blanco')
            elif met['confianza_media'] is not None and met['confianza_media'] < 75: avisos_pag.append('pagina_de_baja_calidad: confianza media inferior a 75')
            if avisos_pag: pg['avisos_pagina'] = avisos_pag
            pg['advertencias'] = adv[:MAX_ADVERTENCIAS]
            if len(adv) > MAX_ADVERTENCIAS: pg['advertencias_omitidas'] = len(adv) - MAX_ADVERTENCIAS
            return pg, sr, so
        t_ini = time.monotonic(); corte = False
        with ThreadPoolExecutor(max_workers=hilos) as ex:
            for k in range(0, len(faltan), hilos * 6):        # tramos: se guarda el avance tras cada tramo
                if time.monotonic() > limite: corte = True; break
                for pg, sr, so in ex.map(una, faltan[k:k + hilos * 6]):
                    nuevas.append(pg); tr += sr; to += so
                res['paginas'] = sorted(res['paginas'] + nuevas, key=lambda p: p['pagina']); nuevas = []
                cerrar(res, paginas); guardar(ruta, res)
        dur = time.monotonic() - t_ini
        hechas_ahora = len(res['paginas']) - len(hechas)
        res['procesamiento']['ejecuciones'].append({
            'fecha': AHORA(), 'ejecucion': ejecucion_url(), 'paginas': hechas_ahora, 'segundos': round(dur, 1),
            'segundos_descarga': round(tdesc, 1), 'segundos_render': round(tr, 1), 'segundos_ocr': round(to, 1),
            'hilos': hilos, 'interrumpida_por_tiempo': corte})
        cerrar(res, paginas); guardar(ruta, res)
    met = res.get('metricas', {})
    return {'sha256': sha, 'referencia': x.get('referencia_oficial'), 'paginas_procesadas': hechas_ahora,
            'paginas_ocr': sum(1 for p in res['paginas'] if p['metodo'] == 'ocr' and p['pagina'] not in hechas),
            'completo': res['procesamiento']['estado'] == 'completo', 'segundos': dur, 'segundos_descarga': tdesc,
            'spp': round(dur / hechas_ahora, 2) if hechas_ahora else '–', 'confianza': met.get('confianza_media'),
            'lexico': met.get('tasa_lexico'), 'advertencias': met.get('advertencias', 0), 'bytes_pdf': n,
            'bytes_resultado': ruta.stat().st_size}


def cerrar(res, paginas):
    """Métricas del documento y estado (completo cuando están todas las páginas)."""
    pg = res['paginas']; ocr = [p for p in pg if p['metodo'] == 'ocr']
    pal = sum(p['metricas'].get('palabras', 0) for p in ocr)
    conf = sum((p['metricas'].get('confianza_media') or 0) * p['metricas'].get('palabras', 0) for p in ocr)
    lexs = [(p['metricas']['tasa_lexico'], p['metricas']['palabras']) for p in ocr if 'tasa_lexico' in p['metricas']]
    tipos = Counter(a['tipo'] for p in pg for a in p.get('advertencias', []))
    res['metricas'] = {
        'paginas': len(pg), 'paginas_ocr': len(ocr), 'paginas_capa_de_texto': len(pg) - len(ocr), 'palabras_ocr': pal,
        'confianza_media': round(conf / pal, 1) if pal else None,
        'proporcion_baja_confianza': round(sum(p['metricas'].get('palabras_baja_confianza', 0) for p in ocr) / pal, 3) if pal else None,
        'tasa_lexico': round(sum(a * b for a, b in lexs) / max(1, sum(b for _, b in lexs)), 3) if lexs else None,
        'paginas_segunda_pasada': sum(1 for p in ocr if p.get('preproceso', 'ninguno') != 'ninguno'),
        'paginas_baja_calidad': [p['pagina'] for p in pg if any(x.startswith('pagina_de_baja') for x in p.get('avisos_pagina', []))],
        'paginas_casi_vacias': [p['pagina'] for p in pg if any(x.startswith('pagina_casi') for x in p.get('avisos_pagina', []))],
        'advertencias': sum(tipos.values()) + sum(p.get('advertencias_omitidas', 0) for p in pg),
        'advertencias_por_tipo': dict(sorted(tipos.items()))}
    objetivo = res['procesamiento'].get('paginas_objetivo')
    completo = set(objetivo) <= {p['pagina'] for p in pg} if objetivo is not None else len(pg) >= paginas
    res['procesamiento']['estado'] = 'completo' if completo else 'parcial'
    if completo: res['procesamiento']['fin'] = AHORA()


# ---------------------------------------------------------------- calibración (PDF con capa de texto fiable)
def calibrar(a):
    d = carpeta(); destino = d / 'calibracion' / (a.sha256 + '.json')
    ver = versiones()
    prev = leer_json(destino, {})
    if prev and prev.get('herramientas', {}).get('modelo') == ver.get('modelo') and not a.repetir:
        print('Calibración ya hecha con estas versiones: %s' % destino.relative_to(interno())); return
    lex = lexico()
    with tempfile.TemporaryDirectory(prefix='lex-cal-') as tmp:
        pdf = Path(tmp) / 'c.pdf'; real, n = descargar(a.url, pdf)
        if real != a.sha256: sys.exit('sha256 distinto del registrado: %s' % real)
        paginas, _ = info_pdf(pdf); capa = capa_de_texto(pdf)
        elegidas = sorted({max(1, round(1 + k * (paginas - 1) / max(1, a.paginas - 1))) for k in range(a.paginas)})
        filas = []; t0 = time.monotonic()
        for i in elegidas:
            ref = capa[i - 1] if i - 1 < len(capa) else ''
            texto, met, adv, pre, sr, so = ocr_pagina(pdf, i, tmp, lex)
            filas.append(dict(pagina=i, segundos=round(sr + so, 2), confianza_media=met['confianza_media'],
                              tasa_lexico=met.get('tasa_lexico'), advertencias=len(adv), preproceso=pre, **comparar(ref, texto)))
        dur = time.monotonic() - t0
    tot = lambda k: round(sum(f[k] for f in filas) / len(filas), 4)
    out = {'nota': 'Calibración: el OCR de páginas que tienen capa de texto digital se compara con esa capa (palabras y '
                   'cifras, sin tener en cuenta el orden). Mide el techo de calidad del motor; las páginas escaneadas '
                   'reales rinden menos.',
           'fecha': AHORA(), 'sha256': a.sha256, 'url': a.url, 'paginas_pdf': paginas, 'herramientas': ver,
           'parametros': {'dpi': DPI, 'oem': OEM, 'psm': PSM, 'idioma': IDIOMA, 'segunda_pasada_si_confianza_menor_que': SEGUNDA_SI,
                          'umbral_segunda_pasada': UMBRAL_BINARIO},
           'resultado': {'paginas': len(filas), 'segundos_por_pagina': round(dur / len(filas), 2),
                         'recuperacion_palabras': tot('recuperacion_palabras'), 'precision_palabras': tot('precision_palabras'),
                         'recuperacion_cifras': tot('recuperacion_cifras'), 'precision_cifras': tot('precision_cifras'),
                         'confianza_media': round(sum(f['confianza_media'] or 0 for f in filas) / len(filas), 1)},
           'paginas': filas}
    guardar(destino, out)
    print(json.dumps(out['resultado'], ensure_ascii=False))
    resumen_actions('### Calibración del OCR\n\n```\n%s\n```' % json.dumps(out['resultado'], ensure_ascii=False, indent=1))


def fichas(t):
    t = unicodedata.normalize('NFC', t)
    w = [x.strip('.,;:()[]«»"“”\'-¿?¡!').lower() for x in t.split()]
    return Counter(x for x in w if x)


def comparar(ref, ocr):
    a, b = fichas(ref), fichas(ocr)
    comun = sum((a & b).values())
    ca = Counter({k: v for k, v in a.items() if any(ch.isdigit() for ch in k)})
    cb = Counter({k: v for k, v in b.items() if any(ch.isdigit() for ch in k)})
    cc = sum((ca & cb).values())
    return {'palabras_referencia': sum(a.values()), 'palabras_ocr': sum(b.values()),
            'recuperacion_palabras': round(comun / max(1, sum(a.values())), 4),
            'precision_palabras': round(comun / max(1, sum(b.values())), 4),
            'cifras_referencia': sum(ca.values()),
            'recuperacion_cifras': round(cc / max(1, sum(ca.values())), 4),
            'precision_cifras': round(cc / max(1, sum(cb.values())), 4)}


# ---------------------------------------------------------------- estimación y cuota
def estimar(a):
    d = carpeta(); c = leer_json(d / 'cola.json', {'documentos': []}); err = leer_json(d / 'errores.json', {})
    filas = [json.loads(x) for x in (d / 'ejecuciones.jsonl').read_text(encoding='utf-8').splitlines() if x.strip()] \
        if (d / 'ejecuciones.jsonl').is_file() else []
    filas = [f for f in filas if f.get('paginas')]
    quedan = [x for x in c['documentos'] if situacion(x, err) in ('pendiente', 'parcial')]
    paginas = sum(npag(x) - len(resultado(x['sha256']).get('paginas', [])) for x in quedan)
    if not filas:
        print('Sin ejecuciones medidas todavía: haga primero la prueba piloto.'); return
    spp = sum(f['segundos_procesamiento'] + f.get('segundos_descarga', 0) for f in filas) / sum(f['paginas'] for f in filas)
    prep = [f['segundos_desde_inicio_trabajo'] - f['segundos_script'] for f in filas if f.get('segundos_desde_inicio_trabajo')]
    prep_min = (sum(prep) / len(prep) / 60) if prep else 1.5
    lote = a.paginas_lote
    lotes = max(1, -(-paginas // lote)) if paginas else 0
    minutos = paginas * spp / 60 + lotes * (prep_min + 0.5)
    bpp = sum(f['bytes_resultados'] for f in filas) / sum(f['paginas'] for f in filas)
    out = {'fecha': AHORA(), 'documentos_pendientes': len(quedan), 'paginas_pendientes': paginas,
           'segundos_por_pagina_medidos': round(spp, 2), 'minutos_preparacion_por_lote': round(prep_min, 1),
           'paginas_por_lote': lote, 'lotes': lotes, 'minutos_estimados': round(minutos),
           'minutos_facturables_estimados': round(minutos + lotes),   # GitHub redondea cada trabajo al minuto superior
           'bytes_resultados_estimados': round(paginas * bpp), 'coste_usd': 0,
           'nota': 'Minutos de GitHub Actions en el repositorio privado (Linux, multiplicador 1). La cuota gratuita de '
                   'GitHub Free es de 2000 min/mes, común a todos los repositorios privados de la cuenta; el OCR se '
                   'limita a LEX_OCR_MINUTOS al mes y se detiene antes de superar LEX_CUOTA_MINUTOS en total.'}
    guardar(d / 'estimacion.json', out)
    print(json.dumps(out, ensure_ascii=False, indent=1))


def api(ruta):
    repo = os.environ.get('GITHUB_REPOSITORY'); tok = os.environ.get('GH_TOKEN') or os.environ.get('GITHUB_TOKEN')
    req = urllib.request.Request('https://api.github.com/repos/%s%s' % (repo, ruta), headers={
        'Authorization': 'Bearer ' + tok, 'Accept': 'application/vnd.github+json', 'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as r: return json.load(r)


def cuota(a):
    """Minutos de GitHub Actions consumidos este mes por este repositorio (cada trabajo redondeado al minuto superior).
    Si no se pueden medir, se detiene (más vale no procesar que arriesgar la cuota gratuita)."""
    lim_total = int(os.environ.get('LEX_CUOTA_MINUTOS', '1500')); lim_ocr = int(os.environ.get('LEX_OCR_MINUTOS', '700'))
    if not os.environ.get('GITHUB_REPOSITORY'):
        print('Fuera de GitHub Actions: la cuota no se mide.'); salida('detener', 'true'); return
    ahora = datetime.now(timezone.utc); desde = ahora.strftime('%Y-%m-01')
    total = ocr = 0; pagina = 1; ejecuciones = 0
    try:
        while True:
            r = api('/actions/runs?created=%%3E%%3D%s&per_page=100&page=%d' % (desde, pagina))
            for run in r['workflow_runs']:
                ejecuciones += 1; m = 0
                try:
                    for job in api('/actions/runs/%d/jobs?filter=all&per_page=100' % run['id'])['jobs']:
                        if job.get('started_at') and job.get('conclusion') != 'skipped':
                            fin = datetime.fromisoformat(job['completed_at'].replace('Z', '+00:00')) if job.get('completed_at') else ahora
                            ini = datetime.fromisoformat(job['started_at'].replace('Z', '+00:00'))
                            m += max(1, -(-int((fin - ini).total_seconds()) // 60))
                except Exception:  # noqa: BLE001
                    m += 1
                total += m
                if (run.get('path') or '').endswith('/ocr.yml'): ocr += m
            if len(r['workflow_runs']) < 100: break
            pagina += 1
    except Exception as e:  # noqa: BLE001
        print('No se pudo medir la cuota (%s): el OCR no se ejecuta.' % e); salida('detener', 'true'); salida('motivo', 'sin_medicion'); return
    plan = a.plan
    motivo = 'total' if total + plan > lim_total else 'ocr' if ocr + plan > lim_ocr else ''
    out = {'mes': ahora.strftime('%Y-%m'), 'comprobado': AHORA(), 'ejecuciones': ejecuciones, 'minutos_repositorio': total,
           'minutos_ocr': ocr, 'plan_de_este_lote': plan, 'limite_total': lim_total, 'limite_ocr': lim_ocr,
           'detener': bool(motivo), 'motivo': motivo,
           'nota': 'Minutos de este repositorio privado. La cuota gratuita (2000 min/mes en GitHub Free) es común a '
                   'todos los repositorios privados de la cuenta; el consumo de otros repositorios no se ve desde aquí.'}
    guardar(carpeta() / 'cuota.json', out)
    print('Cuota: %d min este mes en el repositorio (OCR %d); lote previsto %d; límites %d / %d → %s' % (
        total, ocr, plan, lim_total, lim_ocr, 'DETENER (%s)' % motivo if motivo else 'seguir'))
    salida('detener', 'true' if motivo else 'false'); salida('motivo', motivo); salida('minutos', total); salida('minutos_ocr', ocr)


# ---------------------------------------------------------------- léxico, texto y revisión
def construir_lexico(a):
    base = interno(); cat = leer_json(base / 'oficiales' / 'catalogo.json', {'documentos': []})
    cuenta = Counter(); usados = 0
    for x in cat['documentos']:
        p = base / 'oficiales' / x['archivo']
        if not p.is_file(): continue
        if p.suffix == '.txt': t = p.read_text(encoding='utf-8', errors='replace')
        else:
            try: t = ejecutar(['pdftotext', str(p), '-'], timeout=600).stdout.decode('utf-8', 'replace')
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired): continue
        pags = max(1, t.count('\f'))
        if len(t) / pags < 1500: continue          # solo capas de texto completas (no escaneadas)
        usados += 1
        cuenta.update(w for w in (x.strip('.,;:()[]«»"“”\'-¿?¡!').lower() for x in unicodedata.normalize('NFC', t).split())
                      if len(w) >= 3 and w.isalpha())
    pal = sorted(w for w, n in cuenta.items() if n >= 2)
    (carpeta() / 'lexico.txt').write_text('\n'.join(pal) + '\n', encoding='utf-8')
    print('Léxico: %d palabras de %d documentos oficiales con capa de texto.' % (len(pal), usados))


def texto(a):
    r = resultado(a.sha256)
    if not r: sys.exit('No hay resultado OCR para %s' % a.sha256)
    print('%s\n%s\nFuente: %s\nURL: %s\nsha256: %s\nRevisión: %s\n' % (r['aviso'], r['nota'], r['fuente']['referencia_oficial'],
          r['fuente']['url'], r['fuente']['sha256'], r['revision']['estado']))
    for p in r['paginas']:
        if a.pagina and p['pagina'] != a.pagina: continue
        print('==== Página %d del PDF (%s) ====' % (p['pagina'], p['metodo']))
        for av in p.get('avisos_pagina', []): print('[!] ' + av)
        print(p['texto'])
        for av in p.get('advertencias', []):
            print('  [advertencia %s] línea %d: «%s» (confianza %s)%s' % (av['tipo'], av['linea'], av['palabra'], av['confianza'],
                  ' — ' + av['nota'] if av.get('nota') else ''))


def revisar(a):
    ruta = carpeta() / 'resultados' / (a.sha256 + '.json'); r = leer_json(ruta, {})
    if not r: sys.exit('No hay resultado OCR para %s' % a.sha256)
    if not a.revisor: sys.exit('Indique --revisor (la revisión es humana).')
    r['revision']['estado'] = a.estado; r['revision']['revisor'] = a.revisor; r['revision']['fecha'] = AHORA()
    if a.nota: r['revision']['observaciones'].append({'fecha': AHORA(), 'revisor': a.revisor, 'nota': a.nota})
    guardar(ruta, r); print('Revisión de %s: %s (%s)' % (a.sha256[:12], a.estado, a.revisor))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = ap.add_subparsers(dest='orden', required=True)
    p = s.add_parser('cola'); p.add_argument('--incluir'); p.add_argument('--motivo'); p.set_defaults(f=cola)
    p = s.add_parser('procesar'); p.add_argument('--solicitud'); p.add_argument('--max-paginas', type=int)
    p.add_argument('--max-minutos', type=float); p.add_argument('--documentos'); p.add_argument('--hilos', type=int); p.set_defaults(f=procesar)
    p = s.add_parser('calibrar'); p.add_argument('sha256'); p.add_argument('url'); p.add_argument('--paginas', type=int, default=8)
    p.add_argument('--repetir', action='store_true'); p.set_defaults(f=calibrar)
    p = s.add_parser('estimar'); p.add_argument('--paginas-lote', type=int, default=600); p.set_defaults(f=estimar)
    p = s.add_parser('cuota'); p.add_argument('--plan', type=int, default=45); p.set_defaults(f=cuota)
    p = s.add_parser('lexico'); p.set_defaults(f=construir_lexico)
    p = s.add_parser('texto'); p.add_argument('sha256'); p.add_argument('--pagina', type=int); p.set_defaults(f=texto)
    p = s.add_parser('revisar'); p.add_argument('sha256')
    p.add_argument('--estado', required=True, choices=['pendiente', 'en_revision', 'revisado', 'con_errores', 'descartado'])
    p.add_argument('--revisor'); p.add_argument('--nota'); p.set_defaults(f=revisar)
    p = s.add_parser('estado'); p.set_defaults(f=estado)
    a = ap.parse_args(); a.f(a)


if __name__ == '__main__':
    main()
