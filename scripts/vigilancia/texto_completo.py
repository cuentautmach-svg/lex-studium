"""Vigilancia por texto completo del Registro Oficial (complemento de vigilar-diario.mjs).

La vigilancia diaria lee solo el sumario de cada edición. Las leyes «reformatorias a varios cuerpos legales» y las leyes
sectoriales reforman otras normas en su articulado o en sus disposiciones reformatorias, y su título no las nombra (caso
comprobado: 6S-405 y 8S-407 de noviembre de 2026 reformaron el COIP sin mencionarlo en el sumario).

Esta herramienta toma las ediciones ya registradas por la vigilancia diaria (vigilancia/historial/*.jsonl), localiza su
PDF oficial con ro_pdf.py (la misma consulta pública que usan las páginas del Registro Oficial), extrae el texto con
pdftotext y busca, página por página, los nombres de las normas del catálogo junto a un verbo de reforma
(«Sustitúyase el artículo 92 del Código Orgánico Integral Penal…»).

Guarda solo metadatos e indicios en vigilancia/texto-completo/AAAA-MM.jsonl: edición, sha256 del PDF, páginas con
coincidencias y un extracto breve. El PDF no se guarda. Un indicio no es una reforma comprobada: cada uno se revisa
contra el texto oficial antes de cualquier cambio (decisión humana). Cero indicios no prueba que no haya reformas:
las ediciones sin capa de texto se marcan «requiere_ocr».

Uso (LEX_INTERNO apunta al repositorio privado):
  python3 -I scripts/vigilancia/texto_completo.py [--desde AAAA-MM-DD] [--max N] [--minutos M] [--publico RUTA]
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile, time, unicodedata, urllib.request
from datetime import datetime, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
# herramientas públicas (ro_pdf.py, comun.py): las de este mismo árbol o, si se ejecuta una copia desde el repositorio
# privado, las del clon indicado en LEX_HERRAMIENTAS
PUBLICO = Path(os.environ['LEX_HERRAMIENTAS']) if os.environ.get('LEX_HERRAMIENTAS') else AQUI.parent.parent
sys.path.insert(0, str(PUBLICO / 'scripts' / 'compilacion'))
import ro_pdf  # noqa: E402

# imperativos de las instrucciones de reforma («Sustitúyase», «Agréguense», «Refórmase», «Deróganse»…) y la declaratoria
# de inconstitucionalidad de la Corte; formas narrativas («se reformó», «modificando») no cuentan
VERBOS = re.compile(r'\b(?:(?:SUSTITUY|AGREG|ANAD|REFORM|ELIMIN|SUPRIM|DEROG|INCORPOR|INCLUY|INTERCAL|REEMPLAC|MODIFIQU|ENMIEND)'
                    r'(?:ASE|ESE|ANSE|ENSE)|DECLAR\w* (?:LA )?INCONSTITUCIONALIDAD)\b')
DESPUES = re.compile(r'\b(?:(?:EFECTU|REALIC|INTRODUZC|SUSTITUY|AGREG|REFORM|ELIMIN|SUPRIM|DEROG|INCORPOR)(?:ASE|ESE|ANSE|ENSE)|LAS SIGUIENTES REFORMAS)\b')
ENCABEZADO = re.compile(r'(?:REFORMA[S]?|REFORMATORIA[S]?|MODIFICACIONES)\s+(?:AL|DEL|A LA|DE LA|A EL)\s*$|(?:^|[”".:]\s*)AL\s*$')
INFINITIVO = re.compile(r'\b(?:ANADIR|AGREGAR|SUSTITUIR|SUPRIMIR|ELIMINAR|DEROGAR|INCORPORAR|REFORMAR|INCLUIR|INTERCALAR|REEMPLAZAR)\b')
CORTE = re.compile(r'(?:ART(?:ICULO|\.)\s*[\dIVXL.]+\s*\.?-|DISPOSICION\s+\w+\s*\.?-|\.-)')   # encabezado entre el verbo y la norma
SIN_TEXTO = 300            # caracteres por página por debajo de los cuales se considera escaneada
MAX_BYTES = 400 << 20       # no se descargan PDF de más de 400 MB
VENTANA = 220               # caracteres antes del nombre de la norma en los que se busca el verbo
INTENTOS = 3


def N(s):
    s = unicodedata.normalize('NFD', s or '')
    s = ''.join(' ' if unicodedata.category(c) in ('Co', 'Cf', 'Cc') else c for c in s if unicodedata.category(c) != 'Mn').upper()   # símbolos privados de las fuentes del PDF
    return re.sub(r'\s+', ' ', s).strip()


def ahora(): return datetime.now(timezone.utc).isoformat(timespec='seconds')


def leer_jsonl(ruta):
    out = []
    if ruta.exists():
        for l in ruta.read_text(encoding='utf-8').splitlines():
            l = l.strip()
            if l:
                try: out.append(json.loads(l))
                except ValueError: pass
    return out


def normas(publico):
    """Patrones de búsqueda: los de biblioteca/verificacion.json (los mismos que usa la vigilancia diaria)."""
    v = json.loads((publico / 'biblioteca/verificacion.json').read_text(encoding='utf-8'))
    out = []
    for n in v.get('normas', []):
        pats = [N(p) for p in (n.get('patrones') or []) if len(N(p)) >= 4]
        # variante sin «ORGÁNICO»/«ORGÁNICA», frecuente en las instrucciones («Código Integral Penal»)
        pats += [q for q in (re.sub(r' ORGANIC[OA] ', ' ', ' %s ' % p).strip() for p in pats) if q not in pats and len(q.split()) >= 3]
        if not pats: continue
        # cada espacio admite saltos de línea o guiones de partición: «CODIGO ORGANICO INTEGRAL\nPENAL»
        out.append(dict(id=n['id'], titulo=n.get('titulo', ''), re=[re.compile(r'\b' + r'[\s\-/]*'.join(map(re.escape, p.split(' '))) + r'\b') for p in pats]))
    return out


def texto_pdf(ruta):
    r = subprocess.run(['pdftotext', '-enc', 'UTF-8', str(ruta), '-'], capture_output=True)
    if r.returncode != 0: raise RuntimeError('pdftotext falló (%d)' % r.returncode)
    return r.stdout.decode('utf-8', 'replace').split('\f')


def analizar(paginas, NOR):
    """Indicios por norma: páginas donde su nombre aparece precedido de un verbo de reforma."""
    hall = {}
    for k, pg in enumerate(paginas, 1):
        t = N(pg)
        if not t: continue
        for n in NOR:
            for rx in n['re']:
                for m in rx.finditer(t):
                    antes = t[max(0, m.start() - VENTANA):m.start()]
                    despues = t[m.end():m.end() + 250]
                    v = ([x for x in VERBOS.finditer(antes) if not CORTE.search(antes[x.end():])]
                         or DESPUES.search(despues[:120])                                   # «En el Código … efectúense las siguientes reformas»
                         or (ENCABEZADO.search(antes[-40:]) and (VERBOS.search(despues) or INFINITIVO.search(despues))))  # «Reformas al Código …»
                    h = hall.setdefault(n['id'], dict(norma=n['id'], titulo=n['titulo'], paginas_reforma=[], paginas_mencion=[], extracto=''))
                    if v:
                        if k not in h['paginas_reforma']: h['paginas_reforma'].append(k)
                        if not h['extracto']: h['extracto'] = t[max(0, m.start() - 160):m.end() + 60][:240]
                    elif k not in h['paginas_mencion']: h['paginas_mencion'].append(k)
    out = []
    for h in hall.values():
        h['clase'] = 'indicio_reforma' if h['paginas_reforma'] else 'mencion'
        h['paginas_mencion'] = h['paginas_mencion'][:30]
        out.append(h)
    return sorted(out, key=lambda h: (h['clase'] != 'indicio_reforma', h['norma']))


def descargar(url, destino):
    req = urllib.request.Request(url, headers={'User-Agent': ro_pdf.UA})
    h = hashlib.sha256(); n = 0
    with urllib.request.urlopen(req, timeout=180) as r, open(destino, 'wb') as f:
        while True:
            b = r.read(1 << 20)
            if not b: break
            n += len(b)
            if n > MAX_BYTES: raise RuntimeError('PDF de más de %d MB' % (MAX_BYTES >> 20))
            h.update(b); f.write(b)
    with open(destino, 'rb') as f:
        if f.read(4) != b'%PDF': raise RuntimeError('la descarga no es un PDF')
    return h.hexdigest(), n


def paginas_ocr(interno, sha):
    """Texto por página del OCR terminado de una edición (ocr/resultados/<sha256>.json), o None."""
    if not sha: return None
    f = interno / 'ocr' / 'resultados' / (sha + '.json')
    if not f.exists(): return None
    r = json.loads(f.read_text(encoding='utf-8'))
    if (r.get('procesamiento') or {}).get('estado') != 'completo': return None
    return [p.get('texto') or '' for p in sorted(r.get('paginas') or [], key=lambda p: p.get('pagina', 0))]


MOTIVO_OCR = ('Vigilancia por texto completo: edición nueva escaneada. El OCR permite buscar reformas que el sumario no '
              'menciona. Prioridad 3: solo se procesa si ocr/solicitud.json lo autoriza (prioridad_maxima 3 o sha256 listado).')


def encolar_ocr(interno, recs):
    """Añade a ocr/cola.json las ediciones escaneadas (prioridad 3). No procesa nada ni cambia la solicitud."""
    ruta = interno / 'ocr' / 'cola.json'
    if not ruta.exists(): return 0
    c = json.loads(ruta.read_text(encoding='utf-8')); ya = {x['sha256'] for x in c.get('documentos', [])}; n = 0
    for r in recs:
        if r.get('estado') != 'requiere_ocr' or not r.get('sha256_pdf') or r['sha256_pdf'] in ya: continue
        c['documentos'].append(dict(sha256=r['sha256_pdf'], url=r['pdf_url'], uuid=None, origen='vigilancia',
                                    edicion=dict(titulo=r.get('titulo'), numero=r.get('numero'), fecha=r.get('fecha'), paginas=str(r.get('paginas') or '')),
                                    referencia_oficial='%s, %s' % (r.get('titulo') or 'Registro Oficial', r.get('fecha')),
                                    en_catalogo=False, prioridad=3, motivos=[MOTIVO_OCR], citas=[]))
        ya.add(r['sha256_pdf']); n += 1
    if n:
        c['documentos_total'] = len(c['documentos'])
        c['paginas_total'] = sum(int(str((x.get('edicion') or {}).get('paginas') or 0).split()[0] or 0) for x in c['documentos'])
        ruta.write_text(json.dumps(c, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return n


def tipo_ro(tipo):
    t = (tipo or '').upper().replace('.', '')
    return 'EC' if t == 'EC' else (t or 'RO')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--desde', default='2026-11-01')
    ap.add_argument('--max', type=int, default=15)
    ap.add_argument('--minutos', type=float, default=10)
    ap.add_argument('--publico', default=str(PUBLICO))
    a = ap.parse_args()
    interno = Path(os.environ.get('LEX_INTERNO') or PUBLICO.parent / 'lex-studium-interno')
    VIG = interno / 'vigilancia'; SAL = VIG / 'texto-completo'; SAL.mkdir(parents=True, exist_ok=True)
    cuota = VIG / 'cuota.json'
    if cuota.exists() and json.loads(cuota.read_text(encoding='utf-8')).get('detener'):
        print('Cuota de GitHub Actions cerca del límite: no se lee ninguna edición.'); return 0
    NOR = normas(Path(a.publico))
    hechos = {}
    for f in sorted(SAL.glob('*.jsonl')):
        for r in leer_jsonl(f): hechos[r['url']] = r
    pend = []
    for f in sorted((VIG / 'historial').glob('*.jsonl')):
        for e in leer_jsonl(f):
            if (e.get('fecha') or '') < a.desde or not e.get('numero'): continue
            r = hechos.get(e['url'])
            if r and r['estado'] == 'requiere_ocr' and paginas_ocr(interno, r.get('sha256_pdf')): pend.append((e, r)); continue
            if r and (r['estado'] in ('leido', 'leido_ocr', 'requiere_ocr') or r.get('intentos', 0) >= INTENTOS): continue
            pend.append((e, r))
    pend.sort(key=lambda x: x[0]['fecha'])
    print('Ediciones pendientes: %d (se leen hasta %d)' % (len(pend), a.max))
    t0 = time.time(); nuevos = []
    for e, previo in pend[:a.max]:
        if time.time() - t0 > a.minutos * 60: print('Tiempo agotado: el resto queda para la próxima ejecución.'); break
        reg = dict(url=e['url'], tipo=e.get('tipo', ''), numero=e['numero'], fecha=e['fecha'], titulo=e.get('titulo', ''),
                   intentos=(previo or {}).get('intentos', 0) + 1, procesado=ahora())
        try:
            ocr = paginas_ocr(interno, (previo or {}).get('sha256_pdf')) if (previo or {}).get('estado') == 'requiere_ocr' else None
            if ocr:                                # edición escaneada cuyo OCR ya terminó: se analiza el texto reconocido
                reg.update({k: previo[k] for k in ('pdf_url', 'sha256_pdf', 'bytes', 'paginas', 'paginas_sin_texto') if k in previo})
                reg.update(estado='leido_ocr', fuente_texto='ocr (no verificado)', hallazgos=analizar(ocr, NOR))
            else:
                cand = ro_pdf.buscar(tipo_ro(e.get('tipo')), e['numero'], e['fecha'])
                if len(cand) != 1:
                    reg.update(estado='no_localizado', detalle='%d PDF candidatos en el listado oficial' % len(cand))
                else:
                    c = cand[0]
                    with tempfile.TemporaryDirectory() as td:
                        pdf = Path(td) / 'e.pdf'
                        sha, nb = descargar(c['url'], pdf)
                        pags = texto_pdf(pdf)
                    pags = pags[:-1] if pags and not pags[-1].strip() else pags
                    chars = [len(p.strip()) for p in pags]
                    escaneadas = [k for k, n in enumerate(chars, 1) if n < SIN_TEXTO]
                    reg.update(pdf_url=c['url'], sha256_pdf=sha, bytes=nb, paginas=len(pags), paginas_sin_texto=len(escaneadas),
                               hallazgos=analizar(pags, NOR))
                    reg['estado'] = 'requiere_ocr' if len(escaneadas) > len(pags) / 2 else 'leido'
                    ocr = paginas_ocr(interno, sha) if reg['estado'] == 'requiere_ocr' else None
                    if ocr: reg.update(estado='leido_ocr', fuente_texto='ocr (no verificado)', hallazgos=analizar(ocr, NOR))
        except Exception as x:  # noqa: BLE001 — un fallo de una edición no detiene las demás; se reintenta
            reg.update(estado='error', detalle=str(x)[:300])
        nuevos.append(reg)
        with open(SAL / ('%s.jsonl' % reg['fecha'][:7]), 'a', encoding='utf-8') as f:   # se guarda al momento: una interrupción no pierde lo leído
            f.write(json.dumps(reg, ensure_ascii=False) + '\n')
        ind = [h['norma'] for h in reg.get('hallazgos', []) if h['clase'] == 'indicio_reforma']
        print('%s %s n.º %s: %s%s' % (reg['fecha'], reg['tipo'] or 'RO', reg['numero'], reg['estado'], (' · indicios: ' + ', '.join(ind)) if ind else ''))
    n = encolar_ocr(interno, nuevos)
    if n: print('Ediciones escaneadas añadidas a la cola de OCR (prioridad 3, sin procesar): %d' % n)
    informe(SAL, a.desde)
    indicios = sum(1 for r in nuevos for h in r.get('hallazgos', []) if h['clase'] == 'indicio_reforma')
    errores = sum(1 for r in nuevos if r['estado'] in ('error', 'no_localizado'))
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as f:
            f.write('leidas=%d\nindicios=%d\nerrores=%d\nocr=%d\n' % (len(nuevos), indicios, errores, n))
    print('Leídas %d · indicios de reforma %d · errores o sin localizar %d' % (len(nuevos), indicios, errores))
    return 0


def informe(SAL, desde):
    """Resumen legible del último estado de cada edición (el más reciente gana)."""
    ult = {}
    for f in sorted(SAL.glob('*.jsonl')):
        for r in leer_jsonl(f): ult[r['url']] = r
    rs = sorted(ult.values(), key=lambda r: r['fecha'], reverse=True)
    cuenta = {}
    for r in rs: cuenta[r['estado']] = cuenta.get(r['estado'], 0) + 1
    L = ['# Vigilancia por texto completo · indicios de reforma', '',
         'Actualizado: %s. Ediciones desde %s: %s.' % (ahora(), desde, ', '.join('%s %d' % kv for kv in sorted(cuenta.items()))), '',
         '**Un indicio no es una reforma comprobada.** Cada uno se coteja con el texto oficial antes de cualquier cambio. '
         'Cero indicios no prueba que no haya reformas (ver «requiere_ocr», «error» y «no_localizado»).', '',
         '| Fecha | Edición | Norma del catálogo | Páginas | Extracto |', '|---|---|---|---|---|']
    for r in rs:
        for h in r.get('hallazgos', []):
            if h['clase'] != 'indicio_reforma': continue
            L.append('| %s | %s n.º %s | %s | %s | %s |' % (r['fecha'], r['tipo'] or 'RO', r['numero'], h['titulo'] or h['norma'],
                     ', '.join(map(str, h['paginas_reforma'][:12])), h['extracto'][:160].replace('|', '/')))
    otros = [r for r in rs if r['estado'] != 'leido']
    if otros:
        L += ['', '## Ediciones no leídas por completo', '', '| Fecha | Edición | Estado | Detalle |', '|---|---|---|---|']
        L += ['| %s | %s n.º %s | %s | %s |' % (r['fecha'], r['tipo'] or 'RO', r['numero'], r['estado'],
              (r.get('detalle') or '%s de %s páginas sin texto' % (r.get('paginas_sin_texto'), r.get('paginas'))).replace('|', '/')) for r in otros]
    (SAL / 'informe.md').write_text('\n'.join(L) + '\n', encoding='utf-8')


if __name__ == '__main__':
    sys.exit(main())
