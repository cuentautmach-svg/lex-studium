"""Convierte un facsímil del Registro Oficial (Suplemento a dos columnas) en datos del lector.

Uso (fuera de línea; requiere pdfplumber en la computadora que convierte; el sitio no lo usa):
  python3 scripts/lector/convertir-ro.py n3 coip.pdf biblioteca/textos/n3.json
  python3 scripts/lector/convertir-ro.py n4 cogep.pdf biblioteca/textos/n4.json

Fuentes (facsímiles de la edición impresa del Registro Oficial, alojados en portales oficiales):
  n3 COIP  · Suplemento del Registro Oficial n.º 180, 10 de febrero de 2014
           https://www.asambleanacional.gob.ec/sites/default/files/private/asambleanacional/filesasambleanacionalnameuid-20/codigo_organico_integral_penal-registro-oficial.pdf
  n4 COGEP · Suplemento del Registro Oficial n.º 506, 22 de mayo de 2015
           https://www.funcionjudicial.gob.ec/pdf/CODIGO%20ORGANICO%20GENERAL%20DE%20PROCESOS.pdf

Es el texto original publicado: no incluye reformas posteriores. El script no corrige ni reescribe el texto.
Reconstruye el orden de lectura (columna izquierda y luego derecha), separa libros, títulos, capítulos,
secciones, parágrafos, artículos y disposiciones, toma el epígrafe en negrita de cada artículo, une los
renglones de un mismo párrafo y anota la página del PDF donde empieza cada artículo. Comprueba que la
numeración sea continua y, si falla, se detiene sin escribir nada.
"""
import json, re, sys, unicodedata
import pdfplumber

CFG = {
    'n3': dict(titulo='Código Orgánico Integral Penal (COIP)', inicio='LIBRO PRELIMINAR', inicio_pag=5,
               editor='Registro Oficial (facsímil alojado por la Asamblea Nacional)',
               documento='https://www.asambleanacional.gob.ec/sites/default/files/private/asambleanacional/filesasambleanacionalnameuid-20/codigo_organico_integral_penal-registro-oficial.pdf',
               publicacion='Suplemento del Registro Oficial n.º 180, 10 de febrero de 2014'),
    'n4': dict(titulo='Código Orgánico General de Procesos (COGEP)', inicio='LIBRO I', inicio_pag=5,
               editor='Registro Oficial (facsímil alojado por la Función Judicial)',
               documento='https://www.funcionjudicial.gob.ec/pdf/CODIGO%20ORGANICO%20GENERAL%20DE%20PROCESOS.pdf',
               publicacion='Suplemento del Registro Oficial n.º 506, 22 de mayo de 2015'),
}
ORD = ['PRIMERA', 'SEGUNDA', 'TERCERA', 'CUARTA', 'QUINTA', 'SEXTA', 'SÉPTIMA', 'OCTAVA', 'NOVENA', 'DÉCIMA',
       'UNDÉCIMA', 'DUODÉCIMA', 'DÉCIMA TERCERA', 'DÉCIMA CUARTA', 'DÉCIMA QUINTA', 'DÉCIMA SEXTA', 'DÉCIMA SÉPTIMA',
       'DÉCIMA OCTAVA', 'DÉCIMA NOVENA', 'VIGÉSIMA', 'VIGÉSIMA PRIMERA', 'VIGÉSIMA SEGUNDA', 'VIGÉSIMA TERCERA',
       'VIGÉSIMA CUARTA', 'VIGÉSIMA QUINTA', 'VIGÉSIMA SEXTA', 'VIGÉSIMA SÉPTIMA', 'VIGÉSIMA OCTAVA', 'VIGÉSIMA NOVENA',
       'TRIGÉSIMA', 'TRIGÉSIMA PRIMERA', 'TRIGÉSIMA SEGUNDA', 'TRIGÉSIMA TERCERA', 'TRIGÉSIMA CUARTA', 'TRIGÉSIMA QUINTA',
       'TRIGÉSIMA SEXTA', 'TRIGÉSIMA SÉPTIMA', 'TRIGÉSIMA OCTAVA', 'TRIGÉSIMA NOVENA', 'CUADRAGÉSIMA',
       'CUADRAGÉSIMA PRIMERA', 'CUADRAGÉSIMA SEGUNDA', 'CUADRAGÉSIMA TERCERA', 'CUADRAGÉSIMA CUARTA',
       'CUADRAGÉSIMA QUINTA', 'CUADRAGÉSIMA SEXTA', 'CUADRAGÉSIMA SÉPTIMA', 'CUADRAGÉSIMA OCTAVA',
       'CUADRAGÉSIMA NOVENA', 'QUINCUAGÉSIMA']
VARIANTES = {'DECIMA': 'DÉCIMA', 'DÉCIMOTERCERA': 'DÉCIMA TERCERA', 'DECIMOTERCERA': 'DÉCIMA TERCERA',
             'DÉCIMA PRIMERA': 'UNDÉCIMA', 'DÉCIMA SEGUNDA': 'DUODÉCIMA'}
ZONAS = {'DISPOSICIONES GENERALES': 'dg', 'DISPOSICIÓN GENERAL': 'dg', 'DISPOSICIONES TRANSITORIAS': 'dt',
         'DISPOSICIÓN TRANSITORIA': 'dt', 'DISPOSICIONES REFORMATORIAS': 'dr', 'DISPOSICIÓN REFORMATORIA': 'dr',
         'DISPOSICIONES DEROGATORIAS': 'dd', 'DISPOSICIÓN DEROGATORIA': 'dd', 'DISPOSICIONES FINALES': 'df',
         'DISPOSICIÓN FINAL': 'df'}
NIVEL = {'LIBRO': 1, 'TÍTULO': 2, 'CAPÍTULO': 3, 'SECCIÓN': 4, 'PARÁGRAFO': 5}
LIG = {'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬀ': 'ff', 'ﬃ': 'ffi', 'ﬄ': 'ffl'}
negrita = lambda c: bool(re.search(r'Bold|Black|Heavy', c.get('fontname', '')))


def renglones(pdf):
    """Renglones de cada columna en orden de lectura, con posición, negrita y prefijo en negrita."""
    out = []
    for pi, pg in enumerate(pdf.pages, 1):
        mitad = pg.width / 2
        cols = {0: [], 1: []}
        for c in pg.chars:
            cols[0 if (c['x0'] + c['x1']) / 2 < mitad else 1].append(c)
        for col in (0, 1):
            filas = []
            for c in sorted(cols[col], key=lambda c: c['bottom']):
                if filas and c['bottom'] - filas[-1][0] <= 3.5: filas[-1][1].append(c)
                else: filas.append([c['bottom'], [c]])
            for _, f in filas:
                f.sort(key=lambda c: c['x0'])
                t, pref, en_pref, prev = '', '', True, None
                for c in f:
                    ch = c['text']
                    if prev is not None and ch != ' ' and not t.endswith(' ') and c['x0'] - prev['x1'] > 1.6: t += ' '
                    if prev is not None and prev['text'] in LIG and ch == ' ': prev = c; continue   # espacio espurio tras ligadura
                    t += ch
                    if ch.strip():
                        if en_pref and negrita(c): pref = t
                        elif en_pref: en_pref = False
                    prev = c
                t = re.sub(r'\s+', ' ', ''.join(LIG.get(x, x) for x in t)).strip()
                pref = re.sub(r'\s+', ' ', ''.join(LIG.get(x, x) for x in pref)).strip()
                vis = [c for c in f if c['text'].strip()]
                if not vis: continue
                nb = sum(1 for c in vis if negrita(c))
                out.append(dict(p=pi, col=col, top=min(c['top'] for c in vis), x0=vis[0]['x0'], x1=vis[-1]['x1'], t=t,
                                b=nb / len(vis), pref=pref, sz=max(c['size'] for c in vis)))
    return out


def principal(clave, pdf_path, destino):
    cfg = CFG[clave]
    with pdfplumber.open(pdf_path) as pdf:
        L = renglones(pdf)
    L = [l for l in L if not (l['sz'] > 10 and l['top'] < 90)]        # cabecera de cada página
    # límites de columna: renglones de texto corriente
    lim = {}
    for col in (0, 1):
        xs0 = sorted(l['x0'] for l in L if l['col'] == col and abs(l['sz'] - 9) < .6)
        xs1 = sorted(l['x1'] for l in L if l['col'] == col and abs(l['sz'] - 9) < .6)
        lim[col] = (xs0[len(xs0) // 10], xs1[len(xs1) * 9 // 10])
    centrado = lambda l: l['x0'] - lim[l['col']][0] > 3 and abs((l['x0'] - lim[l['col']][0]) - (lim[l['col']][1] - l['x1'])) < 8
    corto = lambda l: lim[l['col']][1] - l['x1'] > 9
    i0 = next(i for i, l in enumerate(L) if l['p'] >= cfg['inicio_pag'] and l['t'] == cfg['inicio'] and l['b'] > .9)
    i1 = next(i for i, l in enumerate(L) if i > i0 and l['t'].startswith('Dado y suscrito'))
    L = L[i0:i1]

    partes, n_h, zona, actual, falta_nombre, prev = [], 0, 'cuerpo', None, None, None
    stats = {'guiones': 0}

    def encabezado(nivel, rotulo, pag):
        nonlocal n_h, actual
        n_h += 1; actual = {'tipo': 'h', 'id': 'h-%d' % n_h, 'nivel': nivel, 'rotulo': rotulo, 'nombre': '', 'pag': pag}
        partes.append(actual); return actual

    def rotulo(t):
        w = t.split(); return ' '.join([w[0].capitalize()] + [x if re.fullmatch(r'[IVXLC]+', x) else x.lower() for x in w[1:]])

    for l in L:
        t = l['t']
        kw = t.split(' ')[0].upper()
        es_tit = l['b'] > .9 and centrado(l)
        # nombre de un encabezado (uno o varios renglones centrados en negrita)
        if falta_nombre is not None:
            if l['b'] > .9 and kw not in NIVEL and not t.startswith('Artículo') and not re.match(r'^[A-ZÁÉÍÓÚ ]+\s*(?:\.\s*-|:)', t):
                falta_nombre['nombre'] = (falta_nombre['nombre'] + ' ' + t).strip(); prev = l; continue
            falta_nombre = None
        if es_tit and kw in NIVEL and zona == 'cuerpo' and re.fullmatch(r'\S+\s+\S+', t):
            falta_nombre = encabezado(NIVEL[kw], rotulo(t), l['p']); prev = l; continue
        if es_tit and t.upper() in ZONAS and (zona != 'cuerpo' or not actual or actual['tipo'] == 'art'):
            zona = ZONAS[t.upper()]; encabezado(1, rotulo(t), l['p'])
            if t.upper().startswith('DISPOSICIÓN '):          # disposición única: el texto sigue sin ordinal
                actual = {'tipo': 'art', 'id': zona, 'num': rotulo(t), 'et': rotulo(t), 'p': [], 'zona': zona, 'pag': l['p']}
                partes.append(actual)
            prev = l; continue
        m = re.match(r'^Artículo\s+(\d+)\s*\.\s*-\s*', t) if zona == 'cuerpo' and l['pref'].startswith('Artículo') else None
        if m:
            epi = l['pref'][m.end():].strip() if len(l['pref']) > m.end() else ''
            resto = t[len(l['pref']):].strip() if l['pref'] else t[m.end():]
            actual = {'tipo': 'art', 'id': 'art-' + m.group(1), 'num': m.group(1), 'tit': epi, 'p': [resto] if resto else [],
                      'zona': 'cuerpo', 'pag': l['p']}
            partes.append(actual); prev = l; continue
        if actual is not None and actual['tipo'] == 'art' and actual['zona'] == 'cuerpo' and not actual['p'] and l['pref'] and l['pref'] == t[:len(l['pref'])]:
            actual['tit'] = (actual['tit'] + ' ' + l['pref']).strip()      # epígrafe en dos renglones
            resto = t[len(l['pref']):].strip()
            if resto: actual['p'].append(resto)
            prev = l; continue
        d = None
        if zona != 'cuerpo' and l['pref']:
            mm = re.match(r'^([A-ZÁÉÍÓÚ]+(?:\s[A-ZÁÉÍÓÚ]+)?)\s*(?:\.\s*-?|:)\s*', t)
            if mm:
                w = VARIANTES.get(mm.group(1), mm.group(1))
                w = re.sub(r'^(DÉCIM|DECIM|VIGÉSIM|TRIGÉSIM|CUADRAGÉSIM)O ', lambda x: x.group(1).replace('DECIM', 'DÉCIM') + 'A ', w)
                w = VARIANTES.get(w, w)
                if w in ORD: d = (w, t[mm.end():].strip(), mm.group(1))
        if d:
            n = ORD.index(d[0]) + 1
            actual = {'tipo': 'art', 'id': '%s-%d' % (zona, n), 'num': d[2], 'p': [d[1]] if d[1] else [], 'zona': zona, 'pag': l['p']}
            partes.append(actual); prev = l; continue
        if actual is None or actual['tipo'] != 'art':
            prev = l; continue
        p = actual['p']
        nuevo = (not p) or prev is None or corto(prev) or (prev['p'] == l['p'] and prev['col'] == l['col'] and l['top'] - prev['top'] > 16) \
            or re.match(r'^(\d{1,3}\.\s|\d{1,3}\.\d+\.?\s|[a-zñ]\)\s|[ivx]+\)\s)', t) or (es_tit and zona != 'cuerpo')
        if not nuevo and re.search(r'[a-záéíóúñ]-$', p[-1]) and t[:1].islower():
            p[-1] = p[-1][:-1] + t; stats['guiones'] += 1
        elif not nuevo: p[-1] += ' ' + t
        else: p.append(t)
        prev = l

    # comprobaciones
    arts = [p for p in partes if p['tipo'] == 'art']
    nums = [int(p['num']) for p in arts if p['zona'] == 'cuerpo']
    if nums != list(range(1, len(nums) + 1)):
        sys.exit('Numeración de artículos discontinua: %s' % [(a, b) for a, b in zip(nums, nums[1:]) if b != a + 1][:12])
    por_zona = {}
    for p in arts:
        if p['zona'] != 'cuerpo' and '-' in p['id']: por_zona.setdefault(p['zona'], []).append(int(p['id'].split('-')[1]))
    for z, ns in por_zona.items():
        if ns != list(range(1, len(ns) + 1)): sys.exit('Numeración discontinua en %s: %s' % (z, ns))
    vacios = [p['id'] for p in arts if not p['p']]
    sin_nombre = [p['rotulo'] for p in partes if p['tipo'] == 'h' and not p['nombre'] and p['rotulo'].upper() not in ZONAS]
    if vacios or sin_nombre: sys.exit('Artículos vacíos %s; encabezados sin nombre %s' % (vacios[:10], sin_nombre[:10]))
    for p in arts: p['p'] = [re.sub(r'\s+', ' ', x).strip() for x in p['p'] if x.strip()]
    for p in arts:   # separador entre el epígrafe en negrita y el texto («Ámbito.», «Finalidad.-», «Proceso oral por audiencias» + «. La…»)
        if p.get('tit') is not None:
            p['tit'] = re.sub(r'[\s.:\-–]+$', '', p['tit'])
            if p['p']: p['p'][0] = re.sub(r'^[.:\-–]+\s*', '', p['p'][0])
        if not p['p'] or not p['p'][0]: sys.exit('Artículo sin texto tras el epígrafe: %s' % p['id'])

    out = {'id': clave, 'titulo': cfg['titulo'], 'version': 1,
           'fuente': {'editor': cfg['editor'], 'documento': cfg['documento'], 'publicacion': cfg['publicacion'],
                      'corte': 'Texto original publicado; no incluye reformas posteriores',
                      'tipo': 'facsimil', 'original': 'biblioteca/originales/%s.pdf' % clave,
                      'aviso': 'Es el texto original publicado en el Registro Oficial. No incorpora las reformas posteriores ni las sentencias de la Corte Constitucional que lo modificaron: no lo cites como texto vigente sin contrastarlo.'},
           'partes': partes, 'notas_pie': {}, 'notas_anexo': {}}
    json.dump(out, open(destino, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('%s: artículos %d; %s; encabezados %d; palabras unidas por guion %d' % (
        clave, len(nums), ', '.join('%s %d' % (z, len(v)) for z, v in por_zona.items()), n_h, stats['guiones']))


if __name__ == '__main__':
    principal(sys.argv[1], sys.argv[2], sys.argv[3])
