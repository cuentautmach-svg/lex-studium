"""Paso 3b · Coteja los párrafos reformados o agregados con el texto oficial de las reformas registradas.

Uso:  python3 scripts/compilacion/reformas.py <norma>
Lee   lex-studium-interno/datos/registro.json: fuentes de tipo «reforma» en estado «disponible», con url, sha256, numero
      y fecha (el documento se descarga una vez a oficiales/<norma>-<id>.pdf y debe conservar el sha256 registrado)
      trabajo/candidatos/<norma>.json y trabajo/contraste/<norma>.json
Escribe trabajo/reformas/<norma>.json, por cada parte reformada o agregada:
      parrafos   'o' está en el original · 'f' está literalmente en el texto oficial de una reforma · 'x' no se halló
      coincide   true solo si TODOS los párrafos nuevos se hallaron juntos (en la misma zona de un mismo documento) y
                 además hay texto oficial de CADA reforma que la fuente de consulta cita para esa parte
      fuentes    reformas donde se hallaron; motivo si no coincide
      instrucciones  artículos de la ley reformatoria que nombran esta parte, con su texto oficial y cuántos fragmentos
                 citados («…») aparecen en el texto de consulta: ayuda para la revisión; nunca se aplican solos
También señala las partes que coinciden con el original aunque una reforma oficial las nombra.
Una coincidencia literal no es una comprobación: compilar.py la marca «reformado_coincide» / «coinciden_fuentes» y la
revisión editorial decide. No se usa el texto original para resolver nada.
"""
import re, subprocess, sys, unicodedata
from collections import Counter
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import privado, cache, datos, sha256, norm, leer_json, escribir_json
from contrastar import flujo_facsimil, texto_parte

VENTANA = 20000          # caracteres normalizados alrededor del párrafo más largo
ACCION = {'agregado', 'sustituido', 'reformado', 'derogado', 'renumerado', 'reenumerado', 'suprimido', 'eliminado',
          'incorporado', 'modificado', 'reemplazado', 'insertado', 'enmendado'}


def obtener(norma, f):
    destino = cache() / (f.get('archivo') or ('%s-%s.pdf' % (norma, f['id'])))   # «archivo»: PDF ya guardado (p. ej. ro_pdf.py)
    destino.parent.mkdir(parents=True, exist_ok=True)
    if not destino.exists():
        r = subprocess.run(['curl', '-sSfL', '--max-time', '180', '-o', str(destino), f['url']], capture_output=True, text=True, encoding='utf-8', errors='replace')
        if r.returncode != 0 or not destino.exists(): sys.exit('No se pudo descargar %s: %s' % (f['url'], r.stderr.strip()[:200]))
    h = sha256(destino)
    if f.get('sha256') and h != f['sha256']:
        sys.exit('%s: el documento descargado no conserva el sha256 registrado (%s ≠ %s); revisar antes de cotejar.' % (f['id'], h, f['sha256']))
    return destino, h


def flujo_texto(ruta):
    return norm(texto_legible(ruta))


def texto_legible(ruta):
    """Capa de texto en orden de lectura (pdftotext), sin las líneas que se repiten en muchas páginas (cabeceras y pies),
    sin números de página y con los cortes de palabra unidos. Las páginas escaneadas sin texto no aportan nada."""
    t = subprocess.run(['pdftotext', '-enc', 'UTF-8', str(ruta), '-'], capture_output=True, text=True, encoding='utf-8', errors='replace', check=True).stdout
    paginas = t.split('\f')
    lineas = [l.strip() for pg in paginas for l in set(pg.splitlines()) if l.strip()]
    rep = {l for l, n in Counter(lineas).items() if n >= max(4, len(paginas) // 5)}
    limpio = []
    for pg in paginas:
        for l in pg.splitlines():
            x = l.strip()
            if not x or x in rep or re.fullmatch(r'\d{1,3}|P[áa]gina \d+ de \d+', x): continue
            limpio.append(x)
    texto = '\n'.join(limpio)
    texto = re.sub(r'([a-záéíóúñü])-\n([a-záéíóúñü])', r'\1\2', texto)
    return re.sub(r'\s+', ' ', texto)


RX_ART = re.compile(r'Art[íi]culo\s+(\d+)\s*\.?\s*[-–—]')
RX_DISP = re.compile(r'(DISPOSICI[ÓO]N(?:ES)?\s+(?:GENERAL|TRANSITORIA|REFORMATORIA|DEROGATORIA|FINAL)(?:ES)?\b)')
RX_OBJ = re.compile(r'art[íi]culos?\s+((?:\d+(?:\.\d+)?(?:\s*(?:,|y)\s*)?)+)(?!\s*(?:,\s*)?(?:numeral\s+\d+\s+)?(?:de\s+la\s+Constituci|del\s+C[óo]digo|de\s+la\s+Ley))', re.I)
RX_CITA = re.compile(r'[“"]([^”"]{3,}?)[”"]')


def instrucciones(texto):
    """Artículos de la ley reformatoria (en orden 1, 2, 3…) con los artículos que dicen reformar y los fragmentos citados."""
    marcas, sig = [], 1
    for m in RX_ART.finditer(texto):
        if int(m.group(1)) == sig: marcas.append((m.start(), 'Artículo %d' % sig)); sig += 1
    fin = len(texto)
    d = RX_DISP.search(texto, marcas[-1][0]) if marcas else None
    if d: fin = d.start()
    out = []
    for i, (a, nombre) in enumerate(marcas):
        b = marcas[i + 1][0] if i + 1 < len(marcas) else fin
        seg = texto[a:b].strip()
        cuerpo = seg[len(nombre):]
        previo = cuerpo.split('"')[0].split('“')[0]
        objetivos = []
        for m in RX_OBJ.finditer(previo):
            objetivos += re.findall(r'\d+(?:\.\d+)?', m.group(1))
        out.append({'articulo': nombre, 'objetivos': sorted(set(objetivos), key=lambda x: [int(y) for y in x.split('.')]),
                    'innumerado': bool(re.search(r'innumerad|(?:a continuaci[óo]n|despu[ée]s|luego) del art[íi]culo', previo, re.I)),
                    'citas': [c.strip() for c in RX_CITA.findall(cuerpo)], 'texto': seg[:2500]})
    return out


ORDINAL_DISP = re.compile(r'\b(?:PRIMER[AO]|SEGUND[AO]|TERCER[AO]?|CUART[AO]|QUINT[AO]|SEXT[AO]|S[ÉE]PTIM[AO]|OCTAV[AO]|NOVEN[AO]|'
                          r'D[ÉE]CIM[AO](?:\s+\w+)?|UND[ÉE]CIM[AO]|DUOD[ÉE]CIM[AO]|VIG[ÉE]SIM[AO](?:\s+\w+)?|Art[íi]culo\s+\d+)\s*\.?\s*[-–—]')


def rx_nombre(titulo):
    """Expresión que reconoce el nombre de la norma en un texto oficial: sin distinguir mayúsculas ni tildes, con
    artículos opcionales («Gestión de Identidad» por «Gestión de la Identidad»)."""
    base = re.sub(r'\s*\(.*?\)\s*$', '', titulo)
    tr = {'a': '[aá]', 'e': '[eé]', 'i': '[ií]', 'o': '[oó]', 'u': '[uúü]', 'n': '[nñ]'}
    out = []
    for w in base.split():
        llano = unicodedata.normalize('NFD', w).encode('ascii', 'ignore').decode().lower()
        x = ''.join(tr.get(c, re.escape(c)) for c in llano)
        out.append(r'(?:%s\s+)?' % x if llano in ('la', 'el', 'los', 'las') else x + r'\s+')
    patron = ''.join(out)
    return re.compile(patron[:-len(r'\s+')], re.I)                # sin el último separador


def instrucciones_norma(texto, rx):
    """Instrucciones oficiales que alcanzan a ESTA norma. Si la edición contiene una ley reformatoria de la norma, se
    leen sus artículos desde el título; si no, solo los pasajes (disposiciones) que la nombran. Así no se atribuyen a
    la norma los artículos de otras leyes publicadas en la misma edición."""
    for m in rx.finditer(texto):
        previo = texto[max(0, m.start() - 40):m.start()]
        if re.search(r'REFORMATORIA\s+(?:DE\s+LA|A\s+LA|DEL|AL)\s+$', previo + ' ', re.I) or \
           re.search(r'REFORMATORIA\s+(?:DEL|AL)\s*$', previo, re.I):     # «…Reformatoria del Código Orgánico…»
            return instrucciones(texto[max(0, m.start() - 40):]), 'ley_reformatoria'
    out = []
    verbo = re.compile(r'(sustit[uú]y|agr[eé]gu|ref[oó]rm[eé]|der[oó]gu|suprim|elim[ií]n|incorp[oó]r[eé]|ins[eé]rt|a[ñn][aá]d|'
                       r'reempl[aá]c|incl[uú]y|interpr[eé]t|dispondr[aá])', re.I)
    propio = re.compile(r'art[íi]culos?\s+((?:\d+(?:\.\d+)?(?:\s*(?:,|y)\s*)?)+)\s*(?:,?\s*(?:numeral|inciso|literal|p[áa]rrafo)[^.;:]{0,80}?)?'
                        r'\s*de\s+(?:la\s+)?(?:' + rx.pattern + ')', re.I)
    def fuera_de_comillas(a, b):
        t = texto[a:b]
        return t.count('“') == t.count('”') and t.count('"') % 2 == 0

    for k, m in enumerate(rx.finditer(texto), 1):
        sig = next((x for x in ORDINAL_DISP.finditer(texto, m.end(), min(len(texto), m.end() + 40000)) if fuera_de_comillas(m.end(), x.start())), None)
        fin = sig.start() if sig else min(len(texto), m.end() + 6000)
        ini = max(texto.rfind('.', 0, max(0, m.start() - 1)) + 1, m.start() - 300)
        seg = texto[ini:fin].strip()
        corte = min([x for x in (seg.find('"'), seg.find('“')) if x >= 0] or [len(seg)])
        previo = seg[:corte]
        if not verbo.search(previo): continue                 # citas y razonamientos: no son instrucciones de reforma
        objetivos = [n for mo in propio.finditer(previo) for n in re.findall(r'\d+(?:\.\d+)?', mo.group(1))]
        despues = previo[previo.lower().find(m.group(0).lower()) + len(m.group(0)):]
        if re.match(r'\s*[,:]?\s*(?:ref[oó]rm\w*\s+)?(?:las|los)?\s*siguientes', despues, re.I):
            # «Refórmense en la Ley …, las siguientes disposiciones: 1.- El Artículo 25 dirá: “…” 2.- …»: la lista, sin el texto citado
            lista = re.sub(r'“[^”]*”|"[^"]*"', ' ', seg[seg.lower().find(m.group(0).lower()) + len(m.group(0)):])
            for mo in RX_OBJ.finditer(lista): objetivos += re.findall(r'\d+(?:\.\d+)?', mo.group(1))
        if not objetivos: continue
        out.append({'articulo': 'Pasaje %d que nombra la norma' % k, 'objetivos': sorted(set(objetivos), key=lambda x: [int(y) for y in x.split('.')]),
                    'innumerado': bool(re.search(r'innumerad|(?:a continuaci[óo]n|despu[ée]s|luego) del art[íi]culo', previo, re.I)),
                    'citas': [c.strip() for c in RX_CITA.findall(seg)], 'texto': seg[:2500]})
    return out, 'pasajes'


EPI = re.compile(r'^(.{2,200}?)[.:\-]+(?=[A-ZÁÉÍÓÚÑ¿"])')


def piezas(x):
    """Un párrafo, o su epígrafe y su cuerpo por separado (la puntuación que los une cambia entre ediciones: «Objeto.-»)."""
    m = EPI.match(x)
    return [[x]] + ([[m.group(1), x[m.end():]]] if m and len(x) - m.end() >= 2 else [])


def buscar_juntos(pars, S):
    """Índices de los párrafos hallados literalmente en S, todos dentro de una misma ventana; None si no hay ancla."""
    utiles = [(i, x) for i, x in enumerate(pars) if len(x) >= 2]
    if not utiles: return set()
    i0, ancla = max(utiles, key=lambda t: len(t[1]))
    if len(ancla) < 30: return None                       # sin un párrafo largo no hay ancla fiable
    mejor = set()
    pz = max(piezas(ancla), key=lambda v: min(map(len, v)) if len(v) > 1 else len(v[0]))
    ancla = max(pz, key=len) if S.find(ancla) < 0 else ancla
    pos = S.find(ancla)
    while pos >= 0:
        a, b = max(0, pos - VENTANA), pos + len(ancla) + VENTANA
        zona = S[a:b]
        hall = {i for i, x in utiles if any(all(y in zona for y in pz) for pz in piezas(x))}
        if len(hall) > len(mejor): mejor = hall
        pos = S.find(ancla, pos + 1)
    return mejor


def principal(norma):
    reg = leer_json(datos('registro.json'))['normas'].get(norma) or sys.exit('La norma %s no está en registro.json' % norma)
    cand = leer_json(privado() / 'candidatos' / ('%s.json' % norma))
    con = leer_json(privado() / 'contraste' / ('%s.json' % norma))
    if con['consulta_sha256'] != cand['consulta']['sha256']: sys.exit('El contraste no corresponde a la extracción: ejecuta contrastar.py.')
    reformas = [f for f in reg['fuentes'] if f['tipo'] == 'reforma']
    disponibles, instr, f_modo = {}, {}, {}
    rx = rx_nombre(reg['titulo'])
    usadas = []
    for f in reformas:
        if f['estado'] != 'disponible': continue
        if not (f.get('numero') and f.get('fecha')): sys.exit('%s: registra «numero» y «fecha» de la edición' % f['id'])
        ruta, h = obtener(norma, f)
        leg = texto_legible(ruta)
        disponibles[(f['numero'], f['fecha'])] = (f['id'], norm(leg) + '\x00' + flujo_facsimil(ruta))
        instr[f['id']], modo = instrucciones_norma(leg, rx)
        f_modo[f['id']] = modo
        usadas.append({'id': f['id'], 'url': f['url'], 'sha256': h, 'instrucciones': modo})
    if not disponibles: sys.exit('%s no tiene ninguna reforma con texto oficial disponible en registro.json.' % norma)

    heredadas, pila = {}, []
    for p in cand['partes']:
        if p['tipo'] == 'h':
            while pila and pila[-1][0] >= p['nivel']: pila.pop()
            pila.append((p['nivel'], p.get('pistas', [])))
        else: heredadas[p['id']] = [x for _, ps in pila for x in ps]

    # instrucciones oficiales de reforma que nombran cada artículo (ayuda para la revisión editorial; no se aplican)
    ids = [p['id'] for p in cand['partes'] if p['tipo'] == 'art']
    por_parte = {}
    for fid, lista in instr.items():
        for ins in lista:
            for n in ins['objetivos']:
                base = 'art-' + n.replace('.', '-')
                destino = [base] + ([i for i in ids if i.startswith(base + '-')] if ins['innumerado'] else [])
                for pid in destino:
                    if pid in ids: por_parte.setdefault(pid, []).append((fid, ins))
    textos = {p['id']: norm(''.join(texto_parte(p))) for p in cand['partes'] if p['tipo'] == 'art'}

    def ayuda(pid):
        out = []
        for fid, ins in por_parte.get(pid, []):
            citas = [c for c in ins['citas'] if len(norm(c)) >= 3]
            out.append({'reforma': fid, 'articulo': ins['articulo'], 'texto': ins['texto'],
                        'citas': len(citas), 'citas_presentes': sum(1 for c in citas if norm(c) in textos.get(pid, ''))})
        return out

    res, cuenta = {}, {'coincide': 0, 'no_coincide': 0, 'original_con_reforma_oficial': 0}
    for p in cand['partes']:
        if p['tipo'] != 'art': continue
        c = con['partes'].get(p['id'])
        if c and c['estado'] == 'conforme_original' and por_parte.get(p['id']):
            res[p['id']] = {'parrafos': ['o'] * len(texto_parte(p)), 'coincide': False, 'fuentes': [], 'instrucciones': ayuda(p['id']),
                            'motivo': 'una reforma oficial nombra esta parte, pero su texto coincide con el original: comprobar si la reforma se aplicó'}
            cuenta['original_con_reforma_oficial'] += 1
            continue
        if not c or c['estado'] not in ('reformado_pendiente', 'nuevo_pendiente'): continue
        pars = [norm(x) for x in texto_parte(p)]
        est = list(c.get('parrafos') or ['r'] * len(pars))
        if len(est) != len(pars): est = ['r'] * len(pars)
        nuevos = [i for i, e in enumerate(est) if e != 'o']
        citadas = {(r['numero'], r['fecha']) for pi in p.get('pistas', []) + heredadas.get(p['id'], [])
                   if set(pi['acciones']) & ACCION or not pi['acciones'] for r in pi['refs'] if r['tipo'] == 'registro_oficial'}
        faltan = sorted(citadas - set(disponibles))
        out = ['o' if e == 'o' else 'x' for e in est]
        fuentes = []
        for (num, fecha), (fid, S) in disponibles.items():
            sub = [pars[i] for i in nuevos]
            h = buscar_juntos(sub, S)
            if h is None:                                   # p. ej. solo párrafos cortos: no se da por hallado
                continue
            if h:
                fuentes.append(fid)
                for k in h: out[nuevos[k]] = 'f'
        sin = [i for i in nuevos if out[i] != 'f' and len(pars[i]) >= 2]
        coincide = bool(nuevos) and not sin and not faltan and len(set(fuentes)) >= 1
        motivo = '' if coincide else '; '.join(x for x in [
            'párrafos no hallados en el texto oficial de las reformas: %s' % [i + 1 for i in sin] if sin else '',
            'falta el texto oficial de: %s' % ', '.join('RO %s (%s)' % x for x in faltan) if faltan else ''] if x)
        res[p['id']] = {'parrafos': out, 'coincide': coincide, 'fuentes': sorted(set(fuentes)), **({'motivo': motivo} if motivo else {}),
                        **({'instrucciones': ayuda(p['id'])} if por_parte.get(p['id']) else {})}
        cuenta['coincide' if coincide else 'no_coincide'] += 1
    escribir_json(privado() / 'reformas' / ('%s.json' % norma),
                  {'norma': norma, 'consulta_sha256': cand['consulta']['sha256'], 'fuentes_usadas': usadas, 'resumen': cuenta, 'partes': res})
    for pid in por_parte:                       # p. ej. partes en conflicto con el original: la reforma puede explicarlo
        if pid not in res:
            res[pid] = {'coincide': False, 'fuentes': [], 'instrucciones': ayuda(pid),
                        'motivo': 'una reforma oficial nombra esta parte (estado del cotejo con el original: %s)' % (con['partes'].get(pid) or {}).get('estado')}
            cuenta['otras_con_reforma_oficial'] = cuenta.get('otras_con_reforma_oficial', 0) + 1
    sin_destino = [ins['articulo'] for lista in instr.values() for ins in lista if not ins['objetivos']]
    print('%s · reformas cotejadas con %d textos oficiales · coinciden %d · no coinciden %d · originales que una reforma nombra %d'
          % (norma, len(usadas), cuenta['coincide'], cuenta['no_coincide'], cuenta['original_con_reforma_oficial']))
    print('  instrucciones oficiales localizadas: %d; sin artículo identificado: %s' % (sum(map(len, instr.values())), sin_destino or 'ninguna'))


if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    principal(sys.argv[1])
