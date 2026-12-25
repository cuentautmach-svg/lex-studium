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

Una similitud alta no es una comprobación: las diferencias quedan en el informe para la revisión editorial.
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
        self.T = _nfc(texto)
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


def _nfc(t):
    """NFC y sin tildes duplicadas: algunas capas de texto del RO traen «será́» (letra con tilde + tilde combinante)."""
    return _DOBLE.sub('', unicodedata.normalize('NFC', t))


_DOBLE = re.compile(r'(?<=[áéíóúÁÉÍÓÚñÑüÜ])[\u0300-\u036f]+')


def comparable(t):
    return ''.join(x for c in _nfc(t) if not c.isspace() for x in c.translate(_TIPO))


def _limpiar(paginas, todas=None, extremos=False, huecos=None):
    """Quita las líneas que se repiten en muchas páginas del documento (también si solo cambia un número) y une los
    cortes de palabra. «todas»: las páginas del documento entero, para reconocer cabeceras aunque se lean solo unas pocas.
    «extremos»: solo se quitan las repeticiones en las 3 primeras y 3 últimas líneas de cada página (leyes reformatorias,
    donde «Artículo N.- Sustitúyese el artículo X…» se repite en muchas páginas cambiando solo los números).
    «huecos»: por página, las líneas (sin espacios) seguidas de un espacio vertical en la maquetación; si se indica, el
    texto conserva un salto de línea donde termina un párrafo (ver _fin_parrafo) y solo ahí."""
    sig = lambda l: re.sub(r'\d+', '#', l)
    todas = todas or paginas
    # Cabecera o pie: línea que se repite en muchas páginas. No lo es la que solo tiene palabras en minúscula (con
    # puntuación final) y aparece sobre todo en medio de la página: es el final de una frase frecuente, como «años.»
    # (pdftotext -raw puede dejar los pies de página en medio, así que el lugar solo cuenta para esas líneas).
    n, b = Counter(), Counter()
    for pg in todas:
        ls = [sig(l.strip()) for l in pg.splitlines() if l.strip()]
        n.update(set(ls)); b.update(set(ls[:3] + ls[-3:]))
    umbral = max(3, len(todas) // 5)
    frase = lambda l: re.fullmatch(r'[a-záéíóúñü]+(?: [a-záéíóúñü]+)*[.,;:]?', l)
    # tampoco lo es el comienzo de una instrucción de reforma («Artículo 49.- Sustitúyese el artículo 222 por el siguiente»):
    # se repite cambiando solo los números y, si cae en el borde de la página, quitarla borraría la instrucción
    instr = lambda l: re.match(r'[“"]?(?:Art[ií]culo|Art\.)\s*#\s*\.?\s*[-–—]*\s*(?:Sustit|Reempl|Agr[eé]g|A[nñ]ád|Incorp|Ins[eé]rt|Der[oó]g|'
                               r'Supr[ií]m|Elim[ií]n|Ref[oó]rm|Modif|Real[ií]c|Efect|En\s+el\s+art|En\s+los\s+art)', l)
    rep = {l for l, k in n.items() if k >= umbral and len(l) > 3 and not (frase(l) and 2 * b[l] < k) and not instr(l)} if len(todas) >= 3 else set()
    out = []
    for k, pg in enumerate(paginas):
        ls = [l for l in pg.splitlines() if l.strip()]
        hk = huecos[k] if huecos else set()
        for i, l in enumerate(ls):
            x = l.replace('\uf020', ' ').strip()     # espacio de la fuente Symbol (PDF firmados): no debe ocultar el punto final
            borde = not extremos or i < 3 or i >= len(ls) - 3
            if not x or (borde and sig(x) in rep) or re.fullmatch(r'\d{1,3}|P[áa]gina \d+ de \d+', x) or CABECERA_RO.search(x): continue
            x = re.sub(r'\s*\bP[áa]gina\s+\d{1,3}\s+de\s+\d{1,3}\b\s*', ' ', x).strip()   # pie «Página 22 de 47» pegado a la línea
            if not x: continue
            out.append([x, _en_huecos(re.sub(r'[\s\uf020]', '', l), hk)])
    if huecos is None:
        t = '\n'.join(x for x, _ in out).replace('\uf020', ' ')      # espacio de la fuente Symbol en algunos PDF firmados
        t = re.sub(r'([a-záéíóúñü])-\n([a-záéíóúñü])', r'\1\2', t)
        return re.sub(r'\s+', ' ', t)
    t = ''
    for j, (x, h) in enumerate(out):
        x = re.sub(r'\s+', ' ', x.replace('\uf020', ' '))
        if j and t:
            if re.search(r'[a-záéíóúñü]-$', t) and re.match(r'[a-záéíóúñü]', x): t = t[:-1]
            else: t += '\n' if (out[j - 1][1] and _fin_parrafo(out[j - 1][0], x)) else ' '
        t += x
    return t


def _en_huecos(clave, hk):
    """La línea está entre las seguidas de espacio; admite hasta tres letras de más en la maquetación (la marca de agua de
    algunas ediciones duplica letras: «de lla pena.» por «de la pena.»), siempre que la línea termine igual."""
    if clave in hk or '\x01' + clave in hk: return True
    # línea corta medida por geometría cuya capa trae letras de la marca de agua al comienzo («ert de cinco a siete años.»
    # por «con pena privativa de libertad de cinco a siete años.»): basta que termine igual (hasta 15 caracteres), si
    # ninguna línea llena de la página termina igual
    for k in hk:
        if not k or k[0] != '\x01' or len(k) < 9: continue
        fin = k[1:][-15:]
        if clave.endswith(fin) and not any(q and q[0] == '\x00' and q.endswith(fin) for q in hk): return True
    hk = {k for k in hk if not k or k[0] not in '\x00\x01'}
    def sub(a, b):
        it = iter(b); return all(c in it for c in a)
    return len(clave) >= 15 and any(0 < len(k) - len(clave) <= 3 and k[-2:] == clave[-2:] and sub(clave, k) for k in hk)


# Fin de párrafo: la línea va seguida de un espacio vertical y, además, termina en puntuación de cierre o la siguiente
# empieza un artículo, una división o un numeral. El hueco solo no basta (el OCR separa a veces líneas de un mismo párrafo).
_CIERRE = re.compile(r'[\.:;][”"»’\)]?\s*$|[”"»]\s*[\.;]?\s*$')
_INICIO = re.compile(r'^(?:[“"«]\s*)?(?:Art[ií]culo|Art\.|CAP[IÍ]TULO|SECCI[OÓ]N|T[IÍ]TULO|LIBRO|PAR[AÁ]GRAFO|Par[aá]grafo|Disposici[oó]n|DISPOSICI[OÓ]N|\d{1,3}\s*[\.\)]\s|[a-z]\)\s)')


def _fin_parrafo(linea, siguiente):
    return bool(_CIERRE.search(linea) or _INICIO.match(siguiente))


def _sin_marca(pag, voc=None):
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
    if len(L) - k < 6: return pag
    # las primeras líneas de lo quitado pueden ser el final legítimo de la columna («será / sancionada con pena privativa de
    # libertad de seis meses a / dos años.»): se conservan mientras continúen la frase anterior (sin punto final), empiecen
    # en minúscula y solo tengan palabras completas que el documento usa en otros lugares
    if voc is not None:
        while k < len(L):
            prev, x = L[k - 1].strip() if k else '', L[k].strip()
            ws = re.findall(r'[A-Za-zÁÉÍÓÚáéíóúÑñÜü]+', x)
            cierra = re.search(r'[.:;,]["”]?$|["”]$', x)
            if not prev or re.search(r'[.:;]["”]?$', prev) or not re.match(r'[a-záéíóúñü]', x) or not ws \
                    or any(voc[w.lower()] < (2 if cierra else 3) for w in ws) or (len(x) < 8 and not cierra): break
            k += 1
    return '\n'.join(L[:k]) + '\n'


def flujo_pdf(ruta, paginas=None, extremos=False, marca=False, parrafos=False):
    t = subprocess.run(['pdftotext', '-enc', 'UTF-8', '-raw', str(ruta), '-'], capture_output=True, text=True, encoding='utf-8',
                       errors='replace', check=True).stdout
    todas = t.split('\f')
    if marca:
        voc = Counter(w.lower() for w in re.findall(r'[A-Za-zÁÉÍÓÚáéíóúÑñÜü]+', t))
        todas = [_sin_marca(x, voc) for x in todas]
    sel = todas[paginas[0] - 1:paginas[-1]] if paginas else todas
    huecos = None
    if parrafos:
        # maquetación de la página entera y de cada mitad: en las ediciones a dos columnas, -layout pone las dos columnas en la
        # misma línea y el espacio entre párrafos de una columna solo se ve leyendo esa columna por separado
        def lay(*recorte):
            x = subprocess.run(['pdftotext', '-enc', 'UTF-8', '-layout', *recorte, str(ruta), '-'], capture_output=True, text=True,
                               encoding='utf-8', errors='replace', check=True).stdout.split('\f')
            return x[paginas[0] - 1:paginas[-1]] if paginas else x
        m = re.search(r'Page size:\s+([\d.]+) x ([\d.]+)', subprocess.run(['pdfinfo', str(ruta)], capture_output=True, text=True,
                      errors='replace').stdout)
        capas = [lay()]
        if m:
            w, h = int(float(m.group(1))) + 1, int(float(m.group(2))) + 1
            capas += [lay('-x', '0', '-y', '0', '-W', str(w // 2), '-H', str(h)), lay('-x', str(w // 2), '-y', '0', '-W', str(w - w // 2), '-H', str(h))]
        huecos = [set().union(*(_huecos(c[k], columna=n > 0) for n, c in enumerate(capas) if k < len(c))) for k in range(len(capas[0]))]
        # geometría: líneas que no llegan al margen justificado de su columna (fin de párrafo aunque la maquetación no deje
        # línea en blanco: marca de agua, cambio de página o de columna)
        cortas = _lineas_cortas(ruta, paginas)
        huecos = [h | (cortas[k] if k < len(cortas) else set()) for k, h in enumerate(huecos)]
        huecos += [set()] * max(0, len(sel) - len(huecos))
    return Flujo(_limpiar(sel, todas, extremos, huecos), str(ruta))


def _lineas_cortas(ruta, paginas=None):
    """Por página, las líneas (sin espacios) de un texto justificado que terminan antes del margen derecho de su columna.
    En un texto justificado solo la última línea de un párrafo queda corta, así que, con puntuación de cierre (ver
    _fin_parrafo), marca un fin de párrafo aunque no haya espacio vertical. Margen de referencia: percentil 10 del borde
    derecho de las líneas llenas (al menos cinco palabras) de la misma columna; tolerancia 0,5 pt."""
    import html as _html
    a = ['pdftotext', '-enc', 'UTF-8', '-bbox-layout'] + (['-f', str(paginas[0]), '-l', str(paginas[-1])] if paginas else []) + [str(ruta), '-']
    x = subprocess.run(a, capture_output=True, text=True, encoding='utf-8', errors='replace').stdout
    out = []
    for pg in re.findall(r'<page [^>]*>(.*?)</page>', x, re.S):
        ls = []
        for m in re.finditer(r'<line xMin="([\d.]+)" yMin="[\d.]+" xMax="([\d.]+)" yMax="[\d.]+">(.*?)</line>', pg, re.S):
            ws = [_html.unescape(w) for w in re.findall(r'<word [^>]*>(.*?)</word>', m.group(3))]
            if ws: ls.append((float(m.group(1)), float(m.group(2)), ws))
        cortas = set()
        for x0, x1, ws in ls:
            col = [l for l in ls if abs(l[0] - x0) < 25 and len(l[2]) >= 5]
            if len(col) < 4: continue
            der = max(l[1] for l in col)
            llenas = sorted(l[1] for l in col if l[1] > der - 12)
            if len(llenas) < 3: continue
            ref = llenas[int(len(llenas) * 0.1)]
            k = re.sub(r'[\s\uf020]', '', ''.join(ws))
            if x1 < ref - 0.5: cortas.add('\x01' + k)                       # corta: fin de párrafo posible
            elif x1 >= ref - 0.5: cortas.add('\x00' + k)                    # llena: para descartar coincidencias ambiguas
        out.append(cortas)
    return out


def _ruido(x):
    """Fragmento que la marca de agua de algunas ediciones deja en la maquetación de una columna: pocas letras, muy sangradas
    y en minúscula («va de libertad, en», «égimen sse re»). Los encabezados centrados van en mayúscula y no lo son."""
    t = x.strip()
    return 0 < len(t) <= 20 and len(x) - len(x.lstrip()) >= 15 and sum(c.isupper() for c in t) <= len(t) // 3


def _huecos(pagina, maquetada=True, columna=False):
    """Líneas (sin espacios) seguidas de una línea en blanco: en la maquetación, el espacio entre párrafos. La última línea
    de la página siempre va seguida de espacio (antes del pie): solo cuenta si es corta (no llega al margen derecho), lo que
    en un texto justificado indica que el párrafo terminó; sin maquetación (OCR) no cuenta."""
    L = pagina.split('\n'); out = set()
    if columna: L = [x for x in L if not _ruido(x)]     # en una columna recortada, sin los fragmentos de la marca de agua
    llenas = [i for i, x in enumerate(L) if x.strip()]
    if not llenas: return out
    margen = max(len(L[i].rstrip()) for i in llenas)
    cuerpo = [i for i in llenas if not re.fullmatch(r'\s*(\d{1,3}|P[áa]gina \d+ de \d+)\s*', L[i]) and not CABECERA_RO.search(L[i].strip())]
    ultima = cuerpo[-1] if cuerpo else -1
    for i in range(len(L) - 1):
        if not (L[i].strip() and not L[i + 1].strip()): continue
        if i == ultima and not (maquetada and len(L[i].rstrip()) < 0.8 * margen): continue
        out.add(re.sub(r'[\s\uf020]', '', L[i]))
    return out


def flujo_ocr(resultado, paginas=None, extremos=False, parrafos=False):
    todas = [p.get('texto') or '' for p in resultado['paginas']]
    pags = [p.get('texto') or '' for p in resultado['paginas'] if not paginas or paginas[0] <= p['pagina'] <= paginas[-1]]
    return Flujo(_limpiar(pags, todas, extremos, [_huecos(x, False) for x in pags] if parrafos else None), resultado.get('fuente', {}).get('archivo', 'ocr'))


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
