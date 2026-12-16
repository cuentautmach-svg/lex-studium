"""Paso 1 · Extrae el texto estrictamente normativo de un PDF de consulta (edición comercial o institucional).

Uso:  python3 scripts/compilacion/extraer.py <norma> <pdf_de_consulta> [--perfil P]
      norma: n3, n16, n17, n46… (id del catálogo) o t-<clave> para tratados (t-cdn).

Escribe SOLO en la carpeta privada (LEX_PRIVADO, fuera del repositorio):
      $LEX_PRIVADO/candidatos/<norma>.json

Qué hace
  · Reconoce el formato de la edición (perfil) por sus huellas y quita lo que no es norma:
      - pies y cabeceras de página, marcas de agua;
      - notas editoriales («Nota:»), concordancias, textos anteriores citados en notas;
      - anotaciones de reforma intercaladas («(Agregado por … R.O. …).-»).
  · Separa libros, títulos, capítulos, secciones, parágrafos, artículos y disposiciones.
  · De cada nota o anotación eliminada conserva solo HECHOS verificables (acción, edición del Registro
    Oficial, fecha, sentencia, ley) como «pistas» para el cotejo; nunca su redacción.
  · No corrige ni reescribe el texto normativo.
Perfiles: ediciones-legales, lexis, lexis-word, tratado-columnas (ver PERFILES).
"""
import re, sys, statistics
from collections import Counter
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import privado, pdf_de_consulta, sha256, escribir_json, referencias, acciones, ACCIONES, RX_ORDINAL, RX_ORDINAL_SUELTO, ordinal, fecha_romana, fecha_texto
import pdfplumber

PERFILES = {
    'ediciones-legales': dict(editor='Ediciones Legales', huella=lambda t: 'edicioneslegales.com.ec' in t),
    'lexis': dict(editor='Lexis (eSilec)', huella=lambda t: 'Tipo norma:' in t or 'LEXIS S.A.' in t),
    'lexis-word': dict(editor='Lexis (texto exportado)', huella=lambda t: 'FECHA DE PUBLICACIÓN:' in t and 'ÚLTIMA REFORMA:' in t),
    'tratado-columnas': dict(editor='UNICEF Ecuador (edición ilustrada)', huella=lambda t: 'UNICEF' in t and 'Convención' in t),
    # facsímil oficial del Registro Oficial a dos columnas: no se detecta solo; lo usa contrastar.py
    'ro-facsimil': dict(editor='Registro Oficial (facsímil)', huella=lambda t: False),
}
NIVEL = {'LIBRO': 1, 'TÍTULO': 2, 'TITULO': 2, 'CAPÍTULO': 3, 'CAPITULO': 3, 'SECCIÓN': 4, 'SECCION': 4, 'PARÁGRAFO': 5, 'PARAGRAFO': 5}
ZONA = [('GENERAL', 'dg'), ('TRANSITORI', 'dt'), ('REFORMATORI', 'dr'), ('DEROGATORI', 'dd'), ('FINAL', 'df')]
RX_H = re.compile(r'^(LIBRO|T[ÍI]TULO|CAP[ÍI]TULO|SECCI[ÓO]N|PAR[ÁA]GRAFO)\s+([A-ZÁÉÍÓÚÑa-záéíóúñ]+|[IVXLC]+|\d+)\s*\.?$', re.I)
RX_ZONA = re.compile(r'^DISPOSICI[ÓO]N(ES)?\s+(GENERAL(?:ES)?|TRANSITORIA(?:S)?|REFORMATORIA(?:S)?|DEROGATORIA(?:S)?|FINAL(?:ES)?)\b\s*(.*)$')
RX_ART = re.compile(r'^(?:Art\.|Art[íi]culo|ART[ÍI]CULO)\s*(\d+(?:\.\d+)*(?:-[A-Z](?=[\s.\-]))?(?:\s?(?:bis|ter|quater))?|\(?\.\.\.\)?)\s*(?:\.\s*-|-|:|\.(?=\s)|$)\s*')
RX_NUMERAL = re.compile(r'^(\d{1,3}(?:\.\d{1,3})*\.\s|\d{1,3}(?:\.\d{1,3})+\s|\d{1,3}\)\s|[a-zñ]\)\s|[a-zñ]\.\s|[ivxl]+\)\s|[ivxl]+\.\s|-\s|•\s)')
# «(Agregado por …)», «(Inciso sustituido por …)», «(Sección reenumerada por …)»: solo si cita el Registro Oficial o una sentencia
RX_ANOT = re.compile(r'\(\s?(?:[A-Za-zÁÉÍÓÚáéíóúñ.]+\s+){0,9}(?:' + ACCIONES + r')\b', re.I)
RX_ANOT_HECHO = re.compile(r'R\.\s?O\.|Registro\s+Oficial|Sentencia|Suplemento|Resoluci[óo]n|Res\.\s|Fe de erratas', re.I)
ITAL = re.compile(r'Italic|Oblique', re.I)
NEGR = re.compile(r'Bold|Black|Heavy', re.I)


# ---------- renglones ----------
def renglones(pdf, quitar_char):
    out, quitados = [], Counter()
    for pi, pg in enumerate(pdf.pages, 1):
        cs = []
        for c in pg.chars:
            motivo = quitar_char(c)
            if motivo: quitados[motivo] += 1
            else: cs.append(c)
        filas = []
        for c in sorted(cs, key=lambda c: (round(c['top'], 1), c['x0'])):
            if filas and abs(c['top'] - filas[-1][0]) <= 2.5: filas[-1][1].append(c)
            else: filas.append([c['top'], [c]])
        for _, f in filas:
            f.sort(key=lambda c: c['x0'])
            vis = [c for c in f if c['text'].strip()]
            if not vis: continue
            t, pref, en_pref, prev = '', '', True, None
            for c in f:
                ch = c['text']
                if prev is not None and ch.strip() and not t.endswith(' ') and c['x0'] - prev['x1'] > .18 * c['size']: t += ' '
                t += ch
                if ch.strip():
                    if en_pref and NEGR.search(c['fontname']): pref = t
                    elif en_pref: en_pref = False
                prev = c
            out.append(dict(p=pi, top=min(c['top'] for c in vis), x0=vis[0]['x0'], x1=vis[-1]['x1'],
                            t=re.sub(r'\s+', ' ', t).strip(), pref=re.sub(r'\s+', ' ', pref).strip(),
                            b=sum(1 for c in vis if NEGR.search(c['fontname'])) / len(vis),
                            it=sum(1 for c in vis if ITAL.search(c['fontname'])) / len(vis),
                            sz=statistics.median(c['size'] for c in vis),
                            color=str(vis[0].get('non_stroking_color'))))
    return out, quitados


def quitar_char_perfil(perfil):
    def f(c):
        if c['size'] > 30: return 'marca_agua'
        if perfil == 'ediciones-legales' and 'Arial' in c['fontname']: return 'pie_pagina'
        return None
    return f


# ---------- anotaciones intercaladas ----------
def cerrar(t, i):
    """Índice tras el «)» que cierra el «(» de t[i]. Un «a)» o «ii)» de literal citado dentro de la anotación
    («Art. 5 lit. a) de la Ley…») no la cierra mientras no haya aparecido la cita del Registro Oficial."""
    n = 0
    for j in range(i, len(t)):
        if t[j] == '(': n += 1
        elif t[j] == ')':
            if n == 1 and (re.search(r'\b(?:lits?|literal(?:es)?|nums?|numeral(?:es)?)\.?\s+(?:[a-zñ0-9]{1,3}\)?\s*(?:,|y)?\s*)*[a-zñ0-9]{1,3}$', t[i:j])
                           or (re.search(r'(?:^|[\s,(])(?:[a-zñ]|[ivx]{1,4})$', t[i:j]) and not RX_ANOT_HECHO.search(t[i:j]))):
                continue
            n -= 1
            if n == 0: return j + 1
    return None


def quitar_anotaciones(t):
    """Quita «(Agregado por … R.O. …)» y deja una marca \x00 para limpiar las uniones. Devuelve (texto, [contenidos])."""
    out, quitadas, i, sin_cerrar = [], [], 0, False
    while True:
        m = RX_ANOT.search(t, i)
        if not m: out.append(t[i:]); break
        j = cerrar(t, m.start())
        if j is None: out.append(t[i:]); sin_cerrar = True; break
        cont = t[m.start() + 1:j - 1]
        if not RX_ANOT_HECHO.search(cont):
            out.append(t[i:j]); i = j; continue
        out.append(t[i:m.start()] + '\x00'); quitadas.append(cont); i = j
    s = ''.join(out)
    if quitadas:
        s = re.sub(r'\.\s*-\s*(?:\x00\s*)+\.\s*-', '.-', s)                       # «Epígrafe.- (…).- Texto»
        s = re.sub(r'^\s*(?:\x00\s*)+(?:\.\s*-\s*|\.\s*$|:\s*)?', '', s)          # «(…).- Texto» al empezar
        s = re.sub(r'^(\d{1,3}(?:\.\d{1,3})*\.|\d{1,3}\)|[a-zñ]\)|[ivxl]+\))\s*(?:\x00\s*)+(?:\.\s*-\s*)?', r'\1 ', s)
        s = re.sub(r'([.:;])\s*(?:\x00\s*)+\.(?=\s|$)', r'\1', s)                  # «texto. (…).»
        s = re.sub(r'\s*(?:\x00\s*)+(?=[.,;:](?:\s|$))', '', s)                    # «texto (…).»
        s = re.sub(r'\s*(?:\x00\s*)+', ' ', s)
        s = re.sub(r'\s{2,}', ' ', s).strip()
    return s, quitadas, sin_cerrar


def pista(origen, textos, alcance=None):
    txt = ' '.join(textos)
    p = {'origen': origen, 'acciones': acciones(txt), 'refs': referencias(txt)}
    if alcance is not None: p['alcance'] = alcance
    return p


# ---------- metadatos declarados por la edición de consulta ----------
def corte_declarado(texto):
    c = {}
    m = re.search(r'[ÚU]ltima\s+Reforma:\s*(.+)', texto, re.I)
    if m:
        v = m.group(1).strip()
        mm = re.search(r'(\d{1,2}-[IVX]{1,4}-\d{4})', v)
        c['ultima_reforma'] = fecha_romana(mm.group(1)) if mm else (v[:10] if re.match(r'\d{4}-\d{2}-\d{2}', v) else None)
        mm = re.search(r'(?:Registro\s+Oficial|R\.O\.)\s*(?:No\.?\s*)?(\d+)', v)
        if mm: c['ultima_reforma_registro'] = mm.group(1)
        mm = re.match(r'(Primer|Segundo|Tercer|Cuarto|Quinto|Sexto|S[ée]ptimo|Octavo)?\s*(Suplemento|Edici[óo]n Especial)?', v)
        if mm and mm.group(0).strip(): c['ultima_reforma_edicion'] = mm.group(0).strip()
    m = re.search(r'Fecha de [úu]ltima modificaci[óo]n:\s*(\d{4}-\d{2}-\d{2})', texto)
    if m: c['ultima_reforma'] = m.group(1)
    m = re.search(r'(?:FECHA DE PUBLICACI[ÓO]N|Fecha de publicaci[óo]n):\s*(\d{4}-\d{2}-\d{2})', texto)
    if m: c['publicacion'] = m.group(1)
    m = re.search(r'Normativa:\s*(\w+)', texto) or re.search(r'Estado:\s*(\w+)', texto)
    if m: c['estado_declarado'] = m.group(1)
    return c


# ---------- análisis de una ley (perfiles de una columna) ----------
def analizar_ley(L, perfil):
    if perfil == 'ediciones-legales':
        es_art = lambda l, m: l['pref'].startswith(('Art', 'Artículo')) and l['b'] > .05
        es_nota = lambda l: l['it'] > .6
    elif perfil == 'lexis':
        es_art = lambda l, m: l['pref'].startswith('Art')
        es_nota = lambda l: l['it'] > .6
    elif perfil == 'ro-facsimil':                  # facsímil oficial: «Artículo N.-» en negrita
        es_art = lambda l, m: l['pref'].startswith('Art')
        es_nota = lambda l: False
    else:  # lexis-word: «Art. N» solo en su renglón, en color
        es_art = lambda l, m: (l['t'] == m.group(0).strip() and l['color'] not in ('(0.0,)', '(0,)', '(0.0, 0.0, 0.0)')) or bool(l['pref'].startswith('Art'))
        es_nota = lambda l: l['it'] > .6

    def art_de(l):
        m = RX_ART.match(l['t'])
        return m if m and es_art(l, m) else None

    # inicio: primer encabezado o artículo tras «expide»; fin: «Dado y suscrito» o la lista de fuentes de la edición
    i_art1 = next((i for i, l in enumerate(L) if (m := art_de(l)) and m.group(1) == '1'), None)
    if i_art1 is None: sys.exit('No encuentro el artículo 1.')
    i_exp = max((i for i, l in enumerate(L[:i_art1]) if re.search(r'\bexpide\b', l['t'], re.I)), default=-1)
    i0 = next(i for i in range(i_exp + 1, i_art1 + 1) if RX_H.match(L[i]['t']) or i == i_art1)
    i1 = next((i for i in range(i0, len(L)) if re.match(r'(Dado y suscrito|Dado en|FUENTES DE LA PRESENTE EDICI)', L[i]['t'])), len(L))
    previo = '\n'.join(l['t'] for l in L[:i0])
    fuentes_edicion = [l['t'] for l in L[i1:]]
    L = L[i0:i1]

    margen = {}
    for col in {l.get('col', 0) for l in L}:
        xs1 = sorted(l['x1'] for l in L if l['it'] < .5 and l.get('col', 0) == col)
        if xs1: margen[col] = xs1[int(len(xs1) * .9)]
    corto = lambda l: margen.get(l.get('col', 0), l['x1']) - l['x1'] > (9 if perfil == 'ro-facsimil' else 14)

    partes, n_h, zona, zonas_vistas = [], 0, 'cuerpo', Counter()
    zona_base, zona_id = [None], [None]          # zona_base: dg/dt/dr/dd/df · zona_id: dg, o dt2… si el bloque se repite

    def zona_nueva(base):
        nonlocal zona
        zonas_vistas[base] += 1
        zona_base[0] = base; zona_id[0] = base if zonas_vistas[base] == 1 else '%s%d' % (base, zonas_vistas[base])
        zona = zona_id[0]
    actual, falta_nombre, prev, modo, cita_num = None, None, None, 'texto', None
    elim = Counter(); huerfanos = []; notas_buf = []; colgante = []

    def cerrar_nota():
        nonlocal notas_buf
        if notas_buf:
            destino = actual if actual is not None else (partes[-1] if partes else None)
            if destino is not None: destino.setdefault('pistas', []).append(pista('nota', notas_buf))
        notas_buf = []

    def encabezado(nivel, rotulo, pag):
        nonlocal n_h
        n_h += 1; h = {'tipo': 'h', 'id': 'h-%d' % n_h, 'nivel': nivel, 'rotulo': rotulo, 'nombre': '', 'pag': pag}
        partes.append(h); return h

    def rot(t):
        w = t.split(); return ' '.join([w[0].capitalize()] + [x if re.fullmatch(r'[IVXLC]+', x) else x.lower() for x in w[1:]])

    def nuevo_art(ident, num, zona_, pag, texto):
        a = {'tipo': 'art', 'id': ident, 'num': num, 'p': [texto] if texto else [], 'zona': zona_, 'pag': pag}
        partes.append(a); return a

    for l in L:
        t = l['t']
        if es_nota(l):                                        # notas en cursiva (Ediciones Legales) y concordancias (Lexis)
            elim['notas' if modo != 'conc' else 'concordancias'] += 1
            if modo != 'conc': notas_buf.append(t)
            continue
        m_art = art_de(l)
        m_h = RX_H.match(t)
        m_z = RX_ZONA.match(t) if t == t.upper() or perfil == 'lexis-word' else None
        m_o = (RX_ORDINAL_SUELTO if perfil == 'lexis-word' else RX_ORDINAL).match(t) if zona != 'cuerpo' else None
        estructural = bool(m_art or m_z or (m_h and zona == 'cuerpo') or m_o)
        if t.startswith('Nota:') or t == 'Nota':
            cerrar_nota(); modo = 'nota'; elim['notas'] += 1
            notas_buf.append(t[5:].strip())
            continue
        if t.startswith('CONCORDANCIAS'):
            cerrar_nota(); modo = 'conc'; elim['concordancias'] += 1; continue
        if modo in ('nota', 'conc', 'cita'):
            if modo == 'nota' and re.search(r'era el siguiente', ' '.join(notas_buf)):
                modo = 'cita'; cita_num = actual['num'] if actual else None
            fin = estructural
            if modo == 'cita' and m_art and m_art.group(1) == cita_num: fin = False
            if not fin:
                if modo == 'conc': elim['concordancias'] += 1
                else: elim['notas'] += 1; notas_buf.append(t)
                continue
            cerrar_nota(); modo = 'texto'
        # anotaciones de encabezados («(Sección reenumerada por …)»), aunque ocupen varios renglones
        if (falta_nombre is not None or actual is None) and (colgante or (RX_ANOT.match(t) and not estructural)):
            colgante.append(t); txt = ' '.join(colgante)
            if cerrar(txt, 0) is None and len(colgante) < 6: prev = l; continue
            limpio, q, _ = quitar_anotaciones(txt); colgante = []
            destino = falta_nombre if falta_nombre is not None else (partes[-1] if partes else None)
            if q and destino is not None: destino.setdefault('pistas', []).append(pista('anotacion', q)); elim['anotaciones'] += len(q)
            if limpio: huerfanos.append({'pag': l['p'], 'texto': limpio[:80]})
            prev = l; continue
        # nombre de un encabezado (el nombre de un capítulo puede ser «DISPOSICIONES GENERALES»)
        if falta_nombre is not None:
            mayus = t == t.upper() and re.search(r'[A-ZÁÉÍÓÚÑ]{3}', t)
            if not falta_nombre['_lineas'] and m_z and not m_z.group(3): estructural = bool(m_art or m_o)
            if not estructural and not (perfil == 'ediciones-legales' and l['b'] < .9 and not mayus) and len(falta_nombre['_lineas']) < 3 \
                    and not (falta_nombre['_lineas'] and perfil != 'ediciones-legales' and t != t.upper()):
                limpio, q, _ = quitar_anotaciones(t)
                if q: falta_nombre.setdefault('pistas', []).append(pista('anotacion', q)); elim['anotaciones'] += len(q)
                if limpio: falta_nombre['_lineas'].append(limpio)
                prev = l; continue
            falta_nombre['nombre'] = ' '.join(falta_nombre.pop('_lineas')); falta_nombre = None
        if m_h and zona == 'cuerpo' and not m_art:
            falta_nombre = encabezado(NIVEL[m_h.group(1).upper()], rot(t), l['p']); falta_nombre['_lineas'] = []
            actual = None; prev = l; continue
        if m_z:
            base = next(c for k, c in ZONA if k in m_z.group(2))
            resto = m_z.group(3).strip()
            if m_z.group(1):                                     # «DISPOSICIONES GENERALES» (cabecera de bloque)
                zona_nueva(base)
                h = encabezado(1, rot('DISPOSICIONES ' + m_z.group(2)), l['p']); actual = None
                if resto:
                    limpio, q, _ = quitar_anotaciones(resto)
                    if q: h.setdefault('pistas', []).append(pista('anotacion', q)); elim['anotaciones'] += len(q)
                    if limpio: huerfanos.append({'pag': l['p'], 'texto': limpio[:80]})
                prev = l; continue
            # «DISPOSICIÓN FINAL» sola, o «DISPOSICIÓN GENERAL PRIMERA Texto…» / «DISPOSICIÓN TRANSITORIA ÚNICA Texto…»
            mo = RX_ORDINAL_SUELTO.match(resto) if resto else None
            n = ordinal(mo.group(1)) if mo else 0
            texto = resto[mo.end():].strip() if mo else resto
            reusar = actual is not None and actual.get('_vacia') and not actual['p'] and zona_base[0] == base
            if reusar: partes.remove(actual)
            elif zona_base[0] != base or not resto or n == 0:
                zona_nueva(base)
                plural = m_z.group(2) + ('ES' if base in ('dg', 'df') else 'S')
                encabezado(1, rot('DISPOSICIÓN ' + m_z.group(2)) if (not resto or n == 0) else rot('DISPOSICIONES ' + plural), l['p'])
            if n == 0:
                actual = nuevo_art(zona_id[0], None, base, l['p'], texto)
                actual['num'] = actual['et'] = rot('DISPOSICIÓN ' + m_z.group(2) + (' ' + mo.group(1) if mo else ''))
                if not resto: actual['_vacia'] = True
            else:
                actual = nuevo_art('%s-%d' % (zona_id[0], n), mo.group(1).upper(), base, l['p'], texto)
                if zona_id[0] != base: actual['et'] = '%s %s' % (rot('DISPOSICIÓN ' + m_z.group(2)), mo.group(1).lower())
            prev = l; continue
        if m_art and zona == 'cuerpo':
            num = m_art.group(1)
            if '...' in num:
                base_n = next((p['num'] for p in reversed(partes) if p['tipo'] == 'art' and '...' not in p['num']), '0')
                k = sum(1 for p in partes if p['tipo'] == 'art' and p['id'].startswith('art-%s-inn' % base_n)) + 1
                ident, num = 'art-%s-inn%d' % (base_n, k), 'innumerado'
            else:
                num = num.replace(' ', '')
                ident = 'art-' + num.replace('.', '-').lower()
            if any(p['id'] == ident for p in partes):
                k = 2
                while any(p['id'] == '%s-dup%d' % (ident, k) for p in partes): k += 1
                ident = '%s-dup%d' % (ident, k)
            resto = t[m_art.end():].strip()
            if resto.startswith('Nota:'):                 # artículo que la edición solo muestra con sus notas
                actual = nuevo_art(ident, num, 'cuerpo', l['p'], '')
                modo = 'nota'; notas_buf = [resto[5:].strip()]; elim['notas'] += 1
            else:
                actual = nuevo_art(ident, num, 'cuerpo', l['p'], resto)
            prev = l; continue
        if m_o:
            n = ordinal(m_o.group(1))
            if n and any(x['id'] == '%s-%d' % (zona_id[0], n) for x in partes):
                zona_nueva(zona_base[0])                    # la numeración vuelve a empezar: otro bloque (p. ej. de una ley reformatoria)
            ident = '%s-%d' % (zona_id[0], n) if n else zona_id[0]
            actual = nuevo_art(ident, m_o.group(1).strip().upper(), zona_base[0], l['p'], t[m_o.end():].strip())
            if zona_id[0] != zona_base[0] or not n:
                actual['et'] = '%s %s' % ({'dg': 'Disposición general', 'dt': 'Disposición transitoria', 'dr': 'Disposición reformatoria',
                                           'dd': 'Disposición derogatoria', 'df': 'Disposición final'}[zona_base[0]], m_o.group(1).strip().lower())
            prev = l; continue
        if actual is None:
            limpio, q, _ = quitar_anotaciones(t)
            if q and partes:
                partes[-1].setdefault('pistas', []).append(pista('anotacion', q)); elim['anotaciones'] += len(q)
            if limpio: huerfanos.append({'pag': l['p'], 'texto': limpio[:80]})
            prev = l; continue
        p = actual['p']
        nuevo = (not p) or prev is None or corto(prev) or bool(RX_NUMERAL.match(t)) or \
            (prev['p'] == l['p'] and l['top'] - prev['top'] > 2.2 * l['sz'])
        if nuevo: p.append(t)
        elif p[-1].endswith('-') and re.search(r'[a-záéíóúñ]-$', p[-1]) and t[:1].islower(): p[-1] += t
        else: p[-1] += ' ' + t
        prev = l
    cerrar_nota()
    for p in partes: p.pop('_vacia', None)
    if falta_nombre is not None: falta_nombre['nombre'] = ' '.join(falta_nombre.pop('_lineas'))
    return partes, elim, huerfanos, previo, fuentes_edicion


def depurar(partes, elim):
    """Quita anotaciones intercaladas, separa el epígrafe y marca derogaciones según la edición de consulta."""
    avisos = []
    for a in partes:
        if a['tipo'] != 'art': continue
        unidos = []                                   # una anotación partida en dos «párrafos» se une antes de quitarla
        for par in a['p']:
            if unidos and any(cerrar(unidos[-1], m.start()) is None for m in RX_ANOT.finditer(unidos[-1])): unidos[-1] += ' ' + par
            else: unidos.append(par)
        a['p'] = unidos
        nuevos, marcas = [], []
        for i, par in enumerate(a['p']):
            limpio, q, sin_cerrar = quitar_anotaciones(par)
            if sin_cerrar: avisos.append('%s: paréntesis de anotación sin cerrar' % a['id'])
            if q:
                elim['anotaciones'] += len(q)
                a.setdefault('pistas', []).append(pista('anotacion', q, alcance=len(nuevos)))
            if not limpio.strip(' .-'):
                if q and any('derogad' in x.lower() for x in q):
                    if nuevos: marcas.append({'p': len(nuevos) - 1, 'tipo': 'derogado_despues'})
                    elif i == 0: a['derogado'] = True
                continue
            if q and re.fullmatch(r'(\d{1,3}(?:\.\d{1,3})*\.|[a-zñ]\)|[ivxl]+\))', limpio.strip()) and any('derogad' in x.lower() for x in q):
                marcas.append({'p': len(nuevos), 'tipo': 'derogado'})
            nuevos.append(limpio)
        a['p'] = nuevos
        if marcas: a['marcas'] = marcas
        if a['zona'] == 'cuerpo' and a['p']:
            m = re.match(r'^([A-ZÁÉÍÓÚÑ¿][^.]{1,220}?)\s*\.\s*-\s*(.*)$', a['p'][0], re.S)
            if m and m.group(2):
                a['tit'] = m.group(1).strip(); a['p'][0] = m.group(2).strip()
            elif m and not m.group(2) and len(a['p']) > 1:
                a['tit'] = m.group(1).strip(); a['p'] = a['p'][1:]
        if not a['p'] and any('derogado' in x['acciones'] for x in a.get('pistas', [])): a['derogado'] = True
        if not a['p'] and not a.get('derogado'): avisos.append('%s: sin texto' % a['id'])
    return avisos


def comprobar_numeracion(partes):
    nums = [p['num'] for p in partes if p['tipo'] == 'art' and p['zona'] == 'cuerpo' and re.fullmatch(r'\d+(\.\d+)*', p['num'])]
    enteros = sorted({int(n.split('.')[0]) for n in nums})
    faltan = [n for n in range(1, (enteros[-1] if enteros else 0) + 1) if n not in set(enteros)]
    vistos, dup, orden = set(), [], []
    ult = (0,)
    for n in nums:
        k = tuple(int(x) for x in n.split('.'))
        if n in vistos: dup.append(n)
        vistos.add(n)
        if k < ult: orden.append(n)
        ult = max(ult, k)
    return {'articulos': len(nums), 'ultimo': enteros[-1] if enteros else None, 'faltan': faltan, 'duplicados': dup, 'fuera_de_orden': orden}


# ---------- tratados a dos columnas (edición ilustrada) ----------
def analizar_tratado(pdf):
    """Edición a dos columnas: el número de cada artículo va solo, en cuerpo grande, centrado sobre su columna."""
    tam = Counter()
    for pg in pdf.pages:
        for c in pg.chars:
            if c['text'].strip(): tam[(c['fontname'].split('+')[-1], round(c['size'], 1))] += 1
    cuerpo_f, cuerpo_s = tam.most_common(1)[0][0]
    familia = lambda c: c['fontname'].split('+')[-1].split('-')[0]
    familia_cuerpo = cuerpo_f.split('-')[0]
    L = []
    for pi, pg in enumerate(pdf.pages, 1):
        # columnas: se separan por los corredores sin texto del cuerpo (la rejilla cambia de una página a otra)
        cub = bytearray(int(pg.width) + 2)
        for c in pg.chars:
            if c['text'].strip() and abs(c['size'] - cuerpo_s) < .6:
                for x in range(int(c['x0']), int(c['x1']) + 1): cub[min(x, len(cub) - 1)] = 1
        usados = [x for x in range(len(cub)) if cub[x]]
        cortes = []
        if usados:
            ini = None
            for x in range(usados[0], usados[-1] + 1):
                if not cub[x] and ini is None: ini = x
                elif cub[x] and ini is not None:
                    if x - ini >= 9: cortes.append((ini + x) / 2)
                    ini = None
        bordes = [-1] + cortes + [pg.width + 1]
        for col in range(len(bordes) - 1):
            cs = [c for c in pg.chars if bordes[col] <= (c['x0'] + c['x1']) / 2 < bordes[col + 1]]
            filas = []          # misma línea base: el «1.» en cuerpo mayor va con su texto; los títulos enormes, aparte
            for grupo in ([c for c in cs if c['size'] <= 3 * cuerpo_s], [c for c in cs if c['size'] > 3 * cuerpo_s]):
                propias = []
                for c in sorted(grupo, key=lambda c: (round(c['bottom'], 1), c['x0'])):
                    if propias and abs(c['bottom'] - propias[-1][0]) <= 2.5: propias[-1][1].append(c)
                    else: propias.append([c['bottom'], [c]])
                filas += propias
            filas.sort(key=lambda f: f[0])
            for _, f in filas:
                f.sort(key=lambda c: c['x0'])
                vis = [c for c in f if c['text'].strip()]
                if not vis: continue
                t, prev = '', None
                for c in f:
                    if prev is not None and c['text'].strip() and not t.endswith(' ') and c['x0'] - prev['x1'] > .18 * min(c['size'], prev['size']): t += ' '
                    t += c['text']; prev = c
                cuerpo = sum(1 for c in vis if abs(c['size'] - cuerpo_s) < .6 and familia(c) == familia_cuerpo) / len(vis)
                L.append(dict(p=pi, col=col, top=min(c['top'] for c in vis), x0=vis[0]['x0'], x1=vis[-1]['x1'],
                              t=re.sub(r'\s+', ' ', t).strip(), sz=statistics.median(c['size'] for c in vis), cuerpo=cuerpo,
                              b=sum(1 for c in vis if NEGR.search(c['fontname'])) / len(vis), alto=pg.height, ancho=pg.width,
                              base=statistics.median(c['bottom'] for c in vis if abs(c['size'] - cuerpo_s) < .6) if cuerpo else f[0]['bottom']))
    return L, (cuerpo_f, cuerpo_s)


def canal(pg):
    """Abscisa del canal entre las dos columnas de una página: la franja central más ancha sin letras.
    Algunas ediciones (p. ej. 2009-2010) tienen la columna izquierda más ancha que la mitad de la página."""
    w = pg.width; ocup = [0] * (int(w) + 2)
    for c in pg.chars:
        if c['text'].strip() and c['top'] > 90:
            for x in range(max(0, int(c['x0'])), min(len(ocup) - 1, int(c['x1'])) + 1): ocup[x] += 1   # letras fuera de la página
    lo, hi = int(w * .4), int(w * .6)
    m0 = min(ocup[lo:hi + 1]); tramos, ini = [], None
    for x in range(lo, hi + 2):
        if x <= hi and ocup[x] == m0:
            if ini is None: ini = x
        elif ini is not None: tramos.append((ini, x - 1)); ini = None
    a, b = max(tramos, key=lambda t: (t[1] - t[0], -abs((t[0] + t[1]) / 2 - w / 2)))
    return (a + b + 1) / 2


def renglones_ro(pdf):
    """Renglones de un facsímil a dos columnas (lector de scripts/lector/convertir-ro.py, con el canal medido en cada página)."""
    import importlib.util
    spec = importlib.util.spec_from_file_location('convertir_ro', Path(__file__).resolve().parents[1] / 'lector' / 'convertir-ro.py')
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

    class Pag:
        def __init__(s, pg): s.chars, s.width = pg.chars, 2 * canal(pg)
    class Doc:
        pages = [Pag(pg) for pg in pdf.pages]
    return m.renglones(Doc)


def renglones_facsimil(pdf):
    """Renglones del facsímil oficial en orden de lectura, sin cabeceras de página."""
    L = [dict(l, it=0.0, color='') for l in renglones_ro(pdf) if not (l['sz'] > 10 and l['top'] < 90)]
    return L, Counter()


def extraer(ruta, perfil=None):
    """(perfil, partes, eliminados, huerfanos, texto previo, fuentes de la edición, avisos, páginas)."""
    with pdfplumber.open(ruta) as pdf:
        muestra = '\n'.join((pg.extract_text() or '') for pg in pdf.pages[:3])
        perfil = perfil or next((k for k, v in PERFILES.items() if v['huella'](muestra)), None)
        if not perfil: sys.exit('No reconozco el formato de la edición; indica --perfil (%s).' % ', '.join(PERFILES))
        if perfil == 'tratado-columnas':
            from tratado import analizar
            res = analizar(pdf, analizar_tratado)
            partes, elim, huerfanos, previo, fuentes_ed = res['partes'], Counter(res['eliminados']), res['huerfanos'], muestra, []
            avisos = res['avisos']
        else:
            L, quitados = renglones_facsimil(pdf) if perfil == 'ro-facsimil' else renglones(pdf, quitar_char_perfil(perfil))
            partes, elim, huerfanos, previo, fuentes_ed = analizar_ley(L, perfil)
            elim.update(quitados)
            avisos = depurar(partes, elim)
        npag = len(pdf.pages)
    return perfil, partes, elim, huerfanos, previo, fuentes_ed, avisos, npag


def principal(norma, ruta, perfil=None):
    pdf_de_consulta(ruta)                                  # nunca un PDF comercial dentro de un repositorio
    if not re.fullmatch(r'n\d{1,3}|t-[a-z0-9]{2,12}', norma): sys.exit('Id de norma no válido: %s' % norma)
    perfil, partes, elim, huerfanos, previo, fuentes_ed, avisos, npag = extraer(ruta, perfil)
    numeracion = comprobar_numeracion(partes)
    pistas_ed = [pista('fuentes_de_la_edicion', [t]) for t in fuentes_ed if re.search(r'R\.\s?O\.|Registro Oficial', t)]
    cand = {'norma': norma, 'perfil': perfil,
            'consulta': {'editor': PERFILES[perfil]['editor'], 'sha256': sha256(ruta), 'paginas': npag,
                         'archivo': Path(ruta).name, 'corte_declarado': corte_declarado(previo)},
            'partes': partes, 'eliminados': dict(elim), 'huerfanos': huerfanos, 'avisos': avisos,
            'numeracion': numeracion, 'pistas_edicion': [p for p in pistas_ed if p['refs']]}
    destino = privado() / 'candidatos' / ('%s.json' % norma)
    escribir_json(destino, cand)
    arts = [p for p in partes if p['tipo'] == 'art']
    print('%s · perfil %s · %d páginas' % (norma, perfil, npag))
    print('  artículos %d (cuerpo %d, disposiciones %d) · encabezados %d · derogados según la edición %d' % (
        len(arts), sum(1 for a in arts if a['zona'] == 'cuerpo'), sum(1 for a in arts if a['zona'] != 'cuerpo'),
        sum(1 for p in partes if p['tipo'] == 'h'), sum(1 for a in arts if a.get('derogado'))))
    print('  eliminado: %s' % ', '.join('%s %d' % kv for kv in sorted(elim.items())))
    print('  numeración: último %s · faltan %s · duplicados %s · fuera de orden %s' % (
        numeracion['ultimo'], numeracion['faltan'][:15], numeracion['duplicados'][:10], numeracion['fuera_de_orden'][:10]))
    if huerfanos: print('  renglones sin artículo: %d (p. ej. %s)' % (len(huerfanos), huerfanos[:3]))
    if avisos: print('  avisos: %d (p. ej. %s)' % (len(avisos), avisos[:5]))
    print('  corte declarado por la edición de consulta: %s' % cand['consulta']['corte_declarado'])
    print('  → %s (privado)' % destino)


if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    per = next((sys.argv[i + 1] for i, x in enumerate(sys.argv) if x == '--perfil'), None)
    if len(a) != 2: sys.exit(__doc__)
    principal(a[0], a[1], per)
