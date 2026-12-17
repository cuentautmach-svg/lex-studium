"""Detecta, en el texto de las leyes publicadas, reformas a una norma que el sumario del Registro Oficial no nombra.

Uso:  python3 -I scripts/compilacion/detectar_reformas.py <norma> "<nombre de la norma>" [--desde AAAA-MM-DD] [--hasta AAAA-MM-DD]

Lee   lex-studium-interno/vigilancia/sumarios-ro-*.jsonl   (sumarios oficiales ya descargados por la vigilancia)
Elige las ediciones cuyo sumario publica una ley de la Asamblea Nacional, localiza su PDF oficial (ro_pdf.buscar),
lo descarga en una carpeta temporal y busca el nombre de la norma junto a un verbo de reforma (sustitúyese, agrégase,
derógase, refórmase, suprímese, incorpórase…). Solo las ediciones con coincidencias se guardan en oficiales/ (bajar).
Escribe lex-studium-interno/trabajo/deteccion/<norma>.json con cada edición revisada y su resultado.

Una coincidencia no prueba la reforma: indica dónde leer. El cotejo y la decisión siguen siendo otros pasos.
Un PDF escaneado sin capa de texto queda como «sin_texto» (OCR pendiente): nunca se da por revisado.
"""
import argparse, glob, json, os, re, subprocess, sys, tempfile, time, unicodedata
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import comun, ro_pdf  # noqa: E402

MES = {m[:3].lower(): i + 1 for i, m in enumerate(['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
                                                   'septiembre', 'octubre', 'noviembre', 'diciembre'])}
ORD = {'segundo': 2, 'tercer': 3, 'cuarto': 4, 'quinto': 5, 'sexto': 6, 'septimo': 7, 'octavo': 8, 'noveno': 9, 'decimo': 10}
VERBO = re.compile(r'(sustit[uú]y|agr[eé]g|der[oó]g|ref[oó]rm|suprim|supr[ií]m|incorp[oó]r|a[nñ]ad|elim[ií]n|insert)', re.I)


def llano(s):
    return ' '.join(unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower().split())


def edicion(titulo, fecha_txt):
    t = llano(titulo)
    n = re.search(r'no\.?\s*(\d+)', t)
    if not n: return None
    if 'constitucional' in t: tipo = 'EC'
    elif 'especial' in t: tipo = 'E'
    elif 'juridica' in t: tipo = 'EJ'
    elif 'suplemento' in t:
        o = next((v for k, v in ORD.items() if t.startswith(k)), 1)
        tipo = 'S' if o == 1 else '%dS' % o
    else: tipo = 'RO'
    d = re.match(r'(\d{1,2})\s+(\w{3})\w*\s+(\d{4})', llano(fecha_txt))
    if not d or d.group(2) not in MES: return None
    return tipo, n.group(1), '%s-%02d-%02d' % (d.group(3), MES[d.group(2)], int(d.group(1)))


def candidatas(desde, hasta):
    out, vistos = [], set()
    for f in sorted(glob.glob(str(comun.interno() / 'vigilancia' / 'sumarios-ro-*.jsonl'))):
        for l in open(f, encoding='utf-8'):
            d = json.loads(l); u = llano(d.get('sumario'))
            e = edicion(d.get('title', ''), d.get('date', ''))
            if not e or not (desde <= e[2] <= hasta) or e in vistos: continue
            # una ley: el sumario empieza con su título («ley orgánica…», «código orgánico…») o la anuncia en «ley:» / «leyes:»
            if re.match(r'(ley|codigo)\b', u) or re.search(r'(^|/ )(leyes?|codigos?)\s*:', u) or \
                    (re.search(r'funcion legislativa|asamblea nacional', u) and re.search(r'\bley organica\b|\bley reformatoria\b', u)):
                vistos.add(e); out.append(dict(tipo=e[0], numero=e[1], fecha=e[2], titulo=d['title'], url_sumario=d['url']))
    return out


def ocr_rapido(ruta, pags):
    """OCR de baja resolución (150 ppp), solo para detectar menciones en páginas escaneadas; no sirve para cotejar."""
    out = []
    with tempfile.TemporaryDirectory() as d:
        def una(n):
            png = '%s/p%d' % (d, n)
            subprocess.run(['pdftoppm', '-f', str(n), '-l', str(n), '-r', '150', '-gray', '-png', '-singlefile', str(ruta), png],
                           capture_output=True)
            return subprocess.run(['tesseract', png + '.png', '-', '-l', 'spa', '--psm', '3'], capture_output=True, text=True,
                                  errors='replace', env={**os.environ, 'OMP_THREAD_LIMIT': '1'}).stdout
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(os.cpu_count() or 2) as ex: out = list(ex.map(una, pags))
    return '\f'.join(out)


def revisar_pdf(ruta, nombre, ocr=False):
    t = subprocess.run(['pdftotext', '-enc', 'UTF-8', str(ruta), '-'], capture_output=True, text=True, errors='replace').stdout
    pags = t.split('\f')
    vacias = [i + 1 for i, x in enumerate(pags) if len(re.sub(r'\s', '', x)) < 200 and i < len(pags) - 1]
    if vacias and ocr: t += '\f' + ocr_rapido(ruta, vacias)
    if len(re.sub(r'\s', '', t)) < 500: return dict(resultado='sin_texto', paginas_sin_texto=len(vacias))
    L = llano(t); clave = llano(nombre)
    pos = [m.start() for m in re.finditer(re.escape(clave), L)]
    reformas = [L[max(0, p - 250):p + 120] for p in pos if VERBO.search(L[max(0, p - 250):p + 120])]
    if not pos:
        # páginas escaneadas sin OCR: no se puede afirmar que no la nombre
        if vacias and not ocr: return dict(resultado='texto_parcial', paginas_sin_texto=len(vacias))
        return dict(resultado='no_la_nombra', ocr_revisado=bool(ocr), **({'ocr_paginas': len(vacias)} if vacias and ocr else {}))
    return dict(resultado='reforma_posible' if reformas else 'la_nombra', menciones=len(pos), con_verbo=len(reformas),
                muestra=[re.sub(r'\s+', ' ', x)[:300] for x in reformas[:3]])


def main(a):
    dest = comun.interno() / 'trabajo' / 'deteccion' / ('%s.json' % a.norma)
    prev = comun.leer_json(dest, {'ediciones': []})
    # con --ocr se rehacen las ediciones sin coincidencia que aún no pasaron por el OCR rápido
    def hecha(e):
        if e.get('resultado') in (None, 'error'): return False
        if a.ocr and e['resultado'] in ('no_la_nombra', 'texto_parcial', 'sin_texto'):
            return all('ocr_paginas' in p or not p.get('paginas_sin_texto') and p['resultado'] == 'no_la_nombra' and 'ocr_revisado' in p
                       for p in e.get('pdfs', [])) and bool(e.get('pdfs'))
        return True
    hechas = {(e['tipo'], e['numero'], e['fecha']) for e in prev['ediciones'] if hecha(e)}
    eds = [e for e in prev['ediciones'] if (e['tipo'], e['numero'], e['fecha']) in hechas]
    tmp = Path(tempfile.mkdtemp(prefix='lex-det-'))
    for c in candidatas(a.desde, a.hasta):
        k = (c['tipo'], c['numero'], c['fecha'])
        if k in hechas: continue
        try:
            cand = ro_pdf.buscar(*k)
            if not cand: c.update(resultado='pdf_no_localizado'); eds.append(c); continue
            res = []
            for e in cand:                        # el listado puede repetir el título: se revisan todas las candidatas
                b = ro_pdf._http(e['url'], binario=True)
                p = tmp / 'x.pdf'; p.write_bytes(b)
                r = revisar_pdf(p, a.nombre, a.ocr); r.update(url=e['url'], paginas=e.get('paginas'), sha256=comun.sha256(p)); res.append(r)
                cat = {d.get('sha256') for d in comun.leer_json(comun.cache() / 'catalogo.json')['documentos']}
                if r['resultado'] in ('reforma_posible', 'sin_texto') and r['sha256'] not in cat:
                    # se guarda en oficiales/ (con su sha256 en catalogo.json); el nombre lleva el uuid si hay varias candidatas
                    arch = 'ro/%s-%s-%s%s.pdf' % (k[2], k[0], k[1], '-' + e['uuid'][3:11] if len(cand) > 1 else '')
                    ro_pdf.bajar(*k, norma=a.norma, descripcion='%s: posible reforma de %s (detectar_reformas.py)' % (c['titulo'], a.nombre),
                                 archivo=arch, edicion=e)
                    r['archivo'] = arch
                time.sleep(ro_pdf.PAUSA)
            orden = ['reforma_posible', 'sin_texto', 'texto_parcial', 'la_nombra', 'no_la_nombra']
            c['resultado'] = min((r['resultado'] for r in res), key=orden.index); c['pdfs'] = res
        except SystemExit as ex: c.update(resultado='error', error=str(ex)[:300])
        except Exception as ex: c.update(resultado='error', error=repr(ex)[:300])
        eds.append(c)
        print('%s %s n.º %s: %s' % (c['fecha'], c['tipo'], c['numero'], c['resultado']), flush=True)
        comun.escribir_json(dest, dict(norma=a.norma, nombre=a.nombre, desde=a.desde, hasta=a.hasta,
                                       nota='Coincidencia = dónde leer, no prueba de reforma. «sin_texto»: OCR pendiente.', ediciones=eds))
    from collections import Counter
    print(Counter(e['resultado'] for e in eds))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('norma'); ap.add_argument('nombre')
    ap.add_argument('--desde', default='2021-01-01'); ap.add_argument('--hasta', default='2099-12-31')
    ap.add_argument('--ocr', action='store_true', help='OCR rápido de las páginas escaneadas (solo para detectar)')
    main(ap.parse_args())
