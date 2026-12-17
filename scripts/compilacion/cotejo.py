"""Cotejo automático de párrafos con publicaciones oficiales (capa de texto de un PDF o resultado del OCR).

Lo usa aplicar.py y sirve para cualquier norma: localiza cada párrafo en el texto oficial y, si no está literalmente,
busca el tramo más parecido y clasifica cada diferencia. No decide nada jurídico: solo describe.

  Flujo(texto)            texto continuo de un documento oficial con su forma comparable (sin espacios, comillas
                          y guiones unificados) y el mapa entre ambas, para devolver el tramo oficial con sus espacios
  flujo_pdf(ruta, págs)   capa de texto en el orden del contenido (pdftotext -raw), sin cabeceras ni pies repetidos
                          (también los que solo cambian en el número de página) y con los cortes de palabra unidos
  flujo_ocr(res, págs)    lo mismo con las páginas de un resultado del OCR (ocr/resultados/<sha256>.json)
  localizar(p, F)         {'estado': literal | aproximado | no_hallado, 'similitud', 'oficial', 'diferencias'}
  clase(dif)              tipo de cada diferencia: mayusculas · tildes · i_l (confusión I/l/i del reconocimiento) ·
                          guion · puntuacion · letras (1-2 letras dentro de una palabra) · palabra_corta · texto

Una similitud alta no es una comprobación: las diferencias quedan en el informe para la revisión jurídica.
"""
import difflib, re, subprocess, unicodedata
from collections import Counter
from comun import _TIPO

ANCLA = 24
# cabecera o pie de página del Registro Oficial (también con los errores típicos del OCR: «N*», «Nº», «No.»)
CABECERA_RO = re.compile(r'^(\d{1,3}\s*[-–—]*\s*)?(\w+\s+)?(Suplemento\s*[-–—]*\s*)?Registro\s+Oficial\b.{0,40}N\W{0,2}\s*\d+.{0,60}'
                         r'(19|20)\d\d(\s*[-–—]*\s*\d{1,3})?$', re.I)


class Flujo:
    def __init__(self, texto, nombre=''):
        self.nombre = nombre
        self.T = unicodedata.normalize('NFC', texto)
        s, m = [], []
        for i, c in enumerate(self.T):
            if c.isspace(): continue
            for x in c.translate(_TIPO):
                s.append(x); m.append(i)
        self.S, self.m = ''.join(s), m

    def tramo(self, a, b):
        """Texto oficial, con sus espacios, que corresponde a S[a:b]."""
        if b <= a: return ''
        return re.sub(r'\s+', ' ', self.T[self.m[a]:self.m[b - 1] + 1]).strip()


def comparable(t):
    return ''.join(x for c in unicodedata.normalize('NFC', t) if not c.isspace() for x in c.translate(_TIPO))


def _limpiar(paginas, todas=None, extremos=False):
    """Quita las líneas que se repiten en muchas páginas del documento (también si solo cambia un número) y une los
    cortes de palabra. «todas»: las páginas del documento entero, para reconocer cabeceras aunque se lean solo unas pocas.
    «extremos»: solo se quitan las repeticiones en las 3 primeras y 3 últimas líneas de cada página (leyes reformatorias,
    donde «Artículo N.- Sustitúyese el artículo X…» se repite en muchas páginas cambiando solo los números)."""
    sig = lambda l: re.sub(r'\d+', '#', l)
    todas = todas or paginas
    lineas = [sig(l.strip()) for pg in todas for l in set(pg.splitlines()) if l.strip()]
    umbral = max(3, len(todas) // 5)
    rep = {l for l, n in Counter(lineas).items() if n >= umbral and len(l) > 3} if len(todas) >= 3 else set()
    out = []
    for pg in paginas:
        ls = [l for l in pg.splitlines() if l.strip()]
        for i, l in enumerate(ls):
            x = l.strip()
            borde = not extremos or i < 3 or i >= len(ls) - 3
            if not x or (borde and sig(x) in rep) or re.fullmatch(r'\d{1,3}|P[áa]gina \d+ de \d+', x) or CABECERA_RO.search(x): continue
            out.append(x)
    t = '\n'.join(out).replace('\uf020', ' ')      # espacio de la fuente Symbol en algunos PDF firmados
    t = re.sub(r'([a-záéíóúñü])-\n([a-záéíóúñü])', r'\1\2', t)
    return re.sub(r'\s+', ' ', t)


def _sin_marca(pag):
    """Quita la marca de agua que pdftotext -raw deja al final de la página como una serie de líneas de pocas letras
    («em», «gún de», «la inha»…). Solo actúa si hay al menos seis líneas cortas seguidas al final."""
    L = pag.rstrip('\n').split('\n')
    k = len(L)
    resto = lambda k: re.sub(r'\s+', ' ', ' '.join(L[:k - 1]))
    # líneas cortas, o fragmentos que repiten texto de la misma página (la marca superpone una copia parcial)
    def basura(k):
        x = re.sub(r'\s+', ' ', L[k - 1].strip()); r = resto(k)
        return len(x) <= 12 or x in r or (len(x) <= 25 and all(w in r for w in x.split()))
    while k > 0 and basura(k): k -= 1
    return '\n'.join(L[:k]) + '\n' if len(L) - k >= 6 else pag


def flujo_pdf(ruta, paginas=None, extremos=False, marca=False):
    t = subprocess.run(['pdftotext', '-enc', 'UTF-8', '-raw', str(ruta), '-'], capture_output=True, text=True, encoding='utf-8',
                       errors='replace', check=True).stdout
    todas = t.split('\f')
    if marca: todas = [_sin_marca(x) for x in todas]
    sel = todas[paginas[0] - 1:paginas[-1]] if paginas else todas
    return Flujo(_limpiar(sel, todas, extremos), str(ruta))


def flujo_ocr(resultado, paginas=None, extremos=False):
    todas = [p.get('texto') or '' for p in resultado['paginas']]
    pags = [p.get('texto') or '' for p in resultado['paginas'] if not paginas or paginas[0] <= p['pagina'] <= paginas[-1]]
    return Flujo(_limpiar(pags, todas, extremos), resultado.get('fuente', {}).get('archivo', 'ocr'))


def _anclas(n, S):
    """Posiciones (en el párrafo y en S) de fragmentos que aparecen una sola vez en S."""
    out = []
    for k in range(0, max(1, len(n) - ANCLA + 1), ANCLA // 2):
        c = n[k:k + ANCLA]
        j = S.find(c)
        if j >= 0 and S.find(c, j + 1) < 0: out.append((k, j))
    return out


def localizar(parrafo, F, minimo=0.9):
    n = comparable(parrafo)
    if not n: return {'estado': 'vacio'}
    j = F.S.find(n)
    if j >= 0:
        return {'estado': 'literal', 'similitud': 1.0, 'oficial': F.tramo(j, j + len(n)), 'pos': j}
    an = _anclas(n, F.S)
    if not an: return {'estado': 'no_hallado', 'similitud': 0.0}
    desp = Counter(j - k for k, j in an).most_common(1)[0][0]
    buenas = [(k, j) for k, j in an if abs((j - k) - desp) <= max(40, len(n) // 4)]
    k0, j0 = buenas[0]; k1, j1 = buenas[-1]
    a = max(0, j0 - k0); b = min(len(F.S), j1 + (len(n) - k1))
    # ajusta los extremos con un margen pequeño, para no arrastrar encabezados vecinos
    best = (0.0, a, b)
    for da in range(-6, 7):
        for db in range(-6, 7):
            x, y = a + da, b + db
            if x < 0 or y > len(F.S) or y <= x: continue
            if da and db and abs(da) + abs(db) > 6: continue
            r = difflib.SequenceMatcher(None, n, F.S[x:y], autojunk=False).ratio()
            if r > best[0]: best = (r, x, y)
    r, a, b = best
    if r < minimo: return {'estado': 'no_hallado', 'similitud': round(r, 4)}
    of = F.tramo(a, b)
    return {'estado': 'aproximado', 'similitud': round(r, 4), 'oficial': of, 'pos': a, 'diferencias': diferencias(parrafo, of)}


def _sin_tilde(t):
    return ''.join(c for c in unicodedata.normalize('NFD', t) if unicodedata.category(c) != 'Mn')


def diferencias(base, oficial):
    """Diferencias palabra a palabra entre el texto de base y el oficial, con su clase y el contexto."""
    wa, wb = base.split(), oficial.split()
    out = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, wa, wb, autojunk=False).get_opcodes():
        if op == 'equal': continue
        x, y = ' '.join(wa[i1:i2]), ' '.join(wb[j1:j2])
        if comparable(x) == comparable(y): continue                 # solo cambia el espaciado
        out.append({'base': x, 'oficial': y, 'clase': clase(x, y), 'contexto': ' '.join(wa[max(0, i1 - 4):i2 + 4])})
    return out


def clase(x, y):
    a, b = comparable(x), comparable(y)
    if a.lower() == b.lower(): return 'mayusculas'
    if _sin_tilde(a).lower() == _sin_tilde(b).lower(): return 'tildes'
    il = str.maketrans({'I': 'l', 'i': 'l', '1': 'l', 'í': 'l'})
    if _sin_tilde(a).translate(il).lower() == _sin_tilde(b).translate(il).lower(): return 'i_l'
    if a.replace('-', '') == b.replace('-', ''): return 'guion'
    p = lambda t: re.sub(r'[.,;:]', '', t)
    if p(a) == p(b): return 'puntuacion'
    if p(_sin_tilde(a)).lower() == p(_sin_tilde(b)).lower(): return 'puntuacion'
    la, lb = p(_sin_tilde(a)).lower(), p(_sin_tilde(b)).lower()
    sm = difflib.SequenceMatcher(None, la, lb, autojunk=False)
    cambio = sum(max(i2 - i1, j2 - j1) for t, i1, i2, j1, j2 in sm.get_opcodes() if t != 'equal')
    if len(x.split()) == len(y.split()) and cambio <= 2: return 'letras'
    if not x.strip() or not y.strip():
        w = (x or y).split()
        if len(w) == 1 and len(w[0].strip('.,;:')) <= 3: return 'palabra_corta'
    return 'texto'


# clases que solo pueden venir de la transcripción (no cambian palabras): se informan, no se deciden
TIPOGRAFICAS = {'mayusculas', 'tildes', 'i_l', 'guion', 'puntuacion'}


def solo_comillas(d):
    """La diferencia es solo la comilla con la que la publicación abre o cierra el texto citado."""
    q = lambda t: re.sub(r'["“”«»]', '', t)
    return q(d['base']) == q(d['oficial'])
