"""Utilidades comunes del sistema de compilaciones de Lex Studium (scripts/compilacion).

Tres lugares, siempre separados (ver docs/manual/):
  · repositorio público  lex-studium           el sitio y estas herramientas; solo recibe versiones APROBADAS
  · repositorio privado  lex-studium-interno   LEX_INTERNO (por defecto, la carpeta hermana ../lex-studium-interno):
                                               borradores, cotejos, fuentes oficiales, decisiones y vigilancia
  · carpeta de consulta  LEX_CONSULTA          (por defecto ~/lex-studium-consulta) los PDF comerciales: NUNCA en un repositorio
Ningún script acepta una carpeta privada dentro del repositorio público ni un PDF de consulta dentro de un repositorio.
"""
import hashlib, json, os, re, sys, unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]


def _dentro(p, base):
    try:
        Path(p).resolve().relative_to(Path(base).resolve()); return True
    except ValueError:
        return False


def interno():
    """Copia de trabajo del repositorio privado lex-studium-interno (nunca dentro del repositorio público)."""
    p = Path(os.environ.get('LEX_INTERNO') or (RAIZ.parent / 'lex-studium-interno')).expanduser().resolve()
    if _dentro(p, RAIZ): sys.exit('LEX_INTERNO=%s está dentro del repositorio público %s' % (p, RAIZ))
    p.mkdir(parents=True, exist_ok=True)
    return p


def _sub(nombre):
    d = interno() / nombre; d.mkdir(parents=True, exist_ok=True); return d


def privado():
    """Extracciones, cotejos y verificaciones de trabajo (lex-studium-interno/trabajo)."""
    return _sub('trabajo')


def cache():
    """Documentos oficiales descargados, con su sha256 (lex-studium-interno/oficiales)."""
    return _sub('oficiales')


def borradores():
    """Compilaciones en preparación o en revisión (lex-studium-interno/borradores)."""
    return _sub('borradores')


def datos(nombre):
    """registro.json (normas y fuentes oficiales) y decisiones.json (revisión editorial) en lex-studium-interno/datos."""
    return _sub('datos') / nombre


def consulta():
    """Carpeta de los PDF comerciales de consulta: fuera de los dos repositorios."""
    p = Path(os.environ.get('LEX_CONSULTA') or '~/lex-studium-consulta').expanduser().resolve()
    if _dentro(p, RAIZ) or _dentro(p, interno()): sys.exit('LEX_CONSULTA no puede estar dentro de un repositorio')
    p.mkdir(parents=True, exist_ok=True)
    return p


def pdf_de_consulta(ruta):
    """Comprueba que un PDF de consulta no esté dentro de un repositorio (para no publicarlo por accidente)."""
    if _dentro(ruta, RAIZ) or _dentro(ruta, interno()):
        sys.exit('El PDF de consulta %s está dentro de un repositorio: muévelo a LEX_CONSULTA (%s)' % (ruta, consulta()))
    return Path(ruta)


def sha256(ruta):
    h = hashlib.sha256()
    with open(ruta, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def leer_json(ruta, defecto=None):
    try:
        return json.load(open(ruta, encoding='utf-8'))
    except FileNotFoundError:
        if defecto is not None: return defecto
        raise


def escribir_json(ruta, datos, compacto=False):
    ruta = Path(ruta); ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, 'w', encoding='utf-8') as f:
        if compacto: json.dump(datos, f, ensure_ascii=False, separators=(',', ':'))
        else: json.dump(datos, f, ensure_ascii=False, indent=1)
        f.write('\n')


# ---------- normalización para cotejo literal ----------
# Solo se igualan diferencias tipográficas que no cambian el texto: espacios y saltos, forma de comillas,
# apóstrofos y guiones, ligaduras y guiones blandos. Letras, tildes, signos y cifras deben coincidir.
_TIPO = str.maketrans({'“': '"', '”': '"', '«': '"', '»': '"', '„': '"', '‟': '"', '″': '"',
                       '‘': "'", '’': "'", '‚': "'", '´': "'", '`': "'", '′': "'",
                       '–': '-', '—': '-', '‐': '-', '‑': '-', '−': '-', '­': None,
                       'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬀ': 'ff', 'ﬃ': 'ffi', 'ﬄ': 'ffl'})


def norm(t):
    t = unicodedata.normalize('NFC', t).translate(_TIPO)
    return re.sub(r'\s+', '', t)


# ---------- ordinales de las disposiciones ----------
ORD = ['PRIMERA', 'SEGUNDA', 'TERCERA', 'CUARTA', 'QUINTA', 'SEXTA', 'SÉPTIMA', 'OCTAVA', 'NOVENA', 'DÉCIMA',
       'UNDÉCIMA', 'DUODÉCIMA', 'DÉCIMA TERCERA', 'DÉCIMA CUARTA', 'DÉCIMA QUINTA', 'DÉCIMA SEXTA', 'DÉCIMA SÉPTIMA',
       'DÉCIMA OCTAVA', 'DÉCIMA NOVENA', 'VIGÉSIMA', 'VIGÉSIMA PRIMERA', 'VIGÉSIMA SEGUNDA', 'VIGÉSIMA TERCERA',
       'VIGÉSIMA CUARTA', 'VIGÉSIMA QUINTA', 'VIGÉSIMA SEXTA', 'VIGÉSIMA SÉPTIMA', 'VIGÉSIMA OCTAVA', 'VIGÉSIMA NOVENA',
       'TRIGÉSIMA', 'TRIGÉSIMA PRIMERA', 'TRIGÉSIMA SEGUNDA', 'TRIGÉSIMA TERCERA', 'TRIGÉSIMA CUARTA', 'TRIGÉSIMA QUINTA',
       'TRIGÉSIMA SEXTA', 'TRIGÉSIMA SÉPTIMA', 'TRIGÉSIMA OCTAVA', 'TRIGÉSIMA NOVENA', 'CUADRAGÉSIMA',
       'CUADRAGÉSIMA PRIMERA', 'CUADRAGÉSIMA SEGUNDA', 'CUADRAGÉSIMA TERCERA', 'CUADRAGÉSIMA CUARTA',
       'CUADRAGÉSIMA QUINTA', 'CUADRAGÉSIMA SEXTA', 'CUADRAGÉSIMA SÉPTIMA', 'CUADRAGÉSIMA OCTAVA',
       'CUADRAGÉSIMA NOVENA', 'QUINCUAGÉSIMA']


def ordinal(palabra):
    """'DECIMA TERCERA', 'Décimo tercera', 'DÉCIMOTERCERA'… → número de orden (1…50), 'ÚNICA' → 0, otro → None."""
    w = re.sub(r'\s+', ' ', palabra.upper()).strip()
    w = w.replace('DECIM', 'DÉCIM').replace('VIGESIM', 'VIGÉSIM').replace('TRIGESIM', 'TRIGÉSIM') \
         .replace('CUADRAGESIM', 'CUADRAGÉSIM').replace('SEPTIMA', 'SÉPTIMA').replace('UNICA', 'ÚNICA') \
         .replace('UNDECIMA', 'UNDÉCIMA').replace('DUODECIMA', 'DUODÉCIMA').replace('QUINCUAGESIM', 'QUINCUAGÉSIM')
    w = re.sub(r'^(DÉCIM|VIGÉSIM|TRIGÉSIM|CUADRAGÉSIM)O\s?', r'\1A ', w)
    w = re.sub(r'^(DÉCIMA|VIGÉSIMA|TRIGÉSIMA|CUADRAGÉSIMA)(?=[A-Z])', r'\1 ', w)
    w = {'DÉCIMA PRIMERA': 'UNDÉCIMA', 'DÉCIMA SEGUNDA': 'DUODÉCIMA'}.get(w, w)
    if w == 'ÚNICA': return 0
    return ORD.index(w) + 1 if w in ORD else None


PAL_ORDINAL = (r'(?:D[ÉE]CIM[OA]|VIG[ÉE]SIM[OA]|TRIG[ÉE]SIM[OA]|CUADRAG[ÉE]SIM[OA])\s?'
               r'(?:PRIMERA|SEGUNDA|TERCERA|CUARTA|QUINTA|SEXTA|S[ÉE]PTIMA|OCTAVA|NOVENA)'
               r'|PRIMERA|SEGUNDA|TERCERA|CUARTA|QUINTA|SEXTA|S[ÉE]PTIMA|OCTAVA|NOVENA|D[ÉE]CIMA|UND[ÉE]CIMA'
               r'|DUOD[ÉE]CIMA|VIG[ÉE]SIMA|TRIG[ÉE]SIMA|CUADRAG[ÉE]SIMA|QUINCUAG[ÉE]SIMA|[ÚU]NICA')
RX_ORDINAL = re.compile(r'^(' + PAL_ORDINAL + r')\s*(?:\.\s*-|-|:|\.)\s*', re.I)          # «PRIMERA.- Texto»
RX_ORDINAL_SUELTO = re.compile(r'^(' + PAL_ORDINAL + r')\b\s*(?:\.\s*-|-|:|\.)?\s*', re.I)  # «PRIMERA Texto»


# ---------- fechas y referencias del Registro Oficial ----------
MESES = {m: i for i, m in enumerate(['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
                                     'septiembre', 'octubre', 'noviembre', 'diciembre'], 1)}
MESES['setiembre'] = 9
ROMANOS = {'I': 1, 'II': 2, 'III': 3, 'IV': 4, 'V': 5, 'VI': 6, 'VII': 7, 'VIII': 8, 'IX': 9, 'X': 10, 'XI': 11, 'XII': 12}


def fecha_romana(t):
    """'22-VIII-2022' → '2022-08-22'."""
    m = re.fullmatch(r'(\d{1,2})-([IVX]{1,4})-(\d{4})', t.strip())
    if not m or m.group(2) not in ROMANOS: return None
    return '%s-%02d-%02d' % (m.group(3), ROMANOS[m.group(2)], int(m.group(1)))


def fecha_texto(t):
    """'13 de Marzo del 2024' → '2024-03-13'."""
    m = re.search(r'(\d{1,2})\s+de\s+([A-Za-zÁÉÍÓÚáéíóú]+)\s+(?:de|del)\s+(\d{4})', t)
    if not m or m.group(2).lower() not in MESES: return None
    return '%s-%02d-%02d' % (m.group(3), MESES[m.group(2).lower()], int(m.group(1)))


_RO_ABREV = re.compile(r'R\.\s?O\.\s*(E\.\s?C\.\s*|E\.\s*|S\.\s*)?(\d{1,4})(?:\s*-\s*(\d?\s*[A-Z]{1,2}))?\s*,\s*(\d{1,2}-[IVX]{1,4}-\d{4})')
_RO_LARGO = re.compile(r'Registro\s+Oficial\s+((?:Primer|Segundo|Tercer|Cuarto|Quinto|Sexto|S[ée]ptimo|Octavo)?\s*'
                       r'(?:Suplemento|Edici[óo]n\s+(?:Especial|Constitucional|Jur[íi]dica))?)\s*(?:No\.?|N[º°o]\.?)?\s*(\d{1,4})\s*'
                       r'(?:,\s*)?(?:de|del)\s+(\d{1,2}\s+de\s+[A-Za-zÁÉÍÓÚáéíóú]+\s+(?:de|del)\s+\d{4})', re.I)
_INSTR = [
    ('sentencia', re.compile(r'Sentencia\s+(?:No\.?\s*|N[°º]\.?\s*)?(\d{1,4}-\d{2}-[A-Z]{2,4}(?:-CC)?(?:/\d{2})?)')),
    ('resolucion', re.compile(r'(?:Res\.|Resoluci[óo]n)\s+(?:No\.?\s*)?([A-Z0-9][A-Z0-9.\-]*-\d{4}|\d{1,4}-\d{4}|\d{1,4})')),
    ('ley', re.compile(r'(Ley\s+(?:Org[áa]nica\s+)?(?:Reformatoria\s+)?(?:s/n|No\.\s*\d+|[A-ZÁÉÍÓÚ][\wÁÉÍÓÚáéíóúñ ,]{3,140}?)(?=,\s*R\.O\.|,?\s*publicad|\s*\(|$))')),
    ('decreto', re.compile(r'(Decreto(?:\s+Ley|\s+Ejecutivo)?\s+(?:No\.\s*)?\d+)')),
]
ACCIONES = r'Agregad[oa]s?|Reformad[oa]s?|Sustituid[oa]s?|Derogad[oa]s?|Renumerad[oa]s?|Reenumerad[oa]s?|Suprimid[oa]s?|Eliminad[oa]s?|' \
           r'Incorporad[oa]s?|Modificad[oa]s?|Interpretad[oa]s?|Declarad[oa]s?|Reemplazad[oa]s?|Insertad[oa]s?|' \
           r'Enmendad[oa]s?|Corregid[oa]s?|Fe\s+de\s+erratas|Aclarad[oa]s?|Inconstitucional'


def referencias(texto):
    """Hechos verificables citados en una nota o anotación: ediciones del Registro Oficial, sentencias,
    resoluciones, leyes y decretos. Devuelve datos estructurados; nunca el texto de la nota."""
    refs = []
    for m in _RO_ABREV.finditer(texto):
        tipo = (m.group(1) or '').replace(' ', '').strip('.')
        sup = re.sub(r'\s', '', m.group(3) or '')
        refs.append({'tipo': 'registro_oficial', 'numero': m.group(2),
                     'edicion': 'E.C.' if tipo == 'E.C' else (sup or ('S' if tipo == 'S' else ('E' if tipo == 'E' else ''))),
                     'fecha': fecha_romana(m.group(4))})
    for m in _RO_LARGO.finditer(texto):
        refs.append({'tipo': 'registro_oficial', 'numero': m.group(2), 'edicion': re.sub(r'\s+', ' ', m.group(1)).strip(),
                     'fecha': fecha_texto(m.group(3))})
    for clase, rx in _INSTR:
        for m in rx.finditer(texto):
            v = re.sub(r'\s+', ' ', m.group(1)).strip(' ,')
            if clase == 'ley' and len(v) > 150: continue
            refs.append({'tipo': clase, 'id': v})
    vistos, out = set(), []
    for r in refs:
        k = json.dumps(r, sort_keys=True)
        if k not in vistos: vistos.add(k); out.append(r)
    return out


def acciones(texto):
    return sorted({re.sub(r'(as|os|a)$', 'o', w.split()[0].lower()) for w in re.findall(ACCIONES, texto, re.I)})
