"""Paso 2c · Localiza el PDF oficial de cada edición que la fuente de consulta cita como reforma de una norma.

Uso:  python3 -I scripts/compilacion/localizar_reformas.py <norma> [--bajar] [--solo-tipos S,2S,EC]
      python3 -I scripts/compilacion/localizar_reformas.py <norma> --registrar
      python3 -I scripts/compilacion/localizar_reformas.py <norma> --ocr
Lee   lex-studium-interno/trabajo/ro/<norma>.json (verificar-ro.mjs: referencias con tipo, número y fecha)
Escribe en cada referencia:
  ediciones   las ediciones del listado oficial con ese número y fecha en el mismo listado (todas las de esa
              fecha: las citas de las ediciones comerciales a veces dicen «Suplemento» por «Cuarto Suplemento»),
              con «menciona»: si su texto oficial nombra la norma
  pdf         la única edición cuyo texto oficial nombra la norma; «localizacion»: exacta (coincide también el
              ordinal citado) · por_contenido (otro ordinal de la misma fecha y número: la cita es imprecisa)
              · varias / sin_mencion (revisión humana)
  candidatas  si no hay ninguna edición con ese número y fecha: ediciones del mismo mes con ese número o de esa
              fecha y tipo; son PISTAS para la revisión humana, nunca una corrección de la cita. Con --bajar se prueban
              las plausibles (mismo número a 1-3 días, o misma fecha con una cifra distinta): si UNA sola nombra la
              norma (y la sentencia citada junto a ella, si la hay) queda como «candidata_probable», sin registrarla
Con --bajar descarga esas ediciones a oficiales/ro/ (sha256 en oficiales/catalogo.json) y comprueba si nombran la
norma. Solo se borra una edición cuando otra de la misma fecha y número es la elegida y ninguna otra norma la usa;
queda anotada en catalogo.json → descartados (url, sha256, motivo). Si no hay elección, se conservan todas.
Con --registrar anota en datos/registro.json, como fuentes de tipo «reforma» disponibles, las ediciones elegidas
(localización exacta o por contenido) que aún no estén registradas; las dudosas (varias, sin mención, sin edición)
quedan en trabajo/ro/<norma>.json para la revisión humana.
Con --ocr revisa las ediciones ESCANEADAS con el texto reconocido por OCR (ocr/resultados/<sha256>.json, ver
scripts/ocr/ocr_ro.py) y anota en cada referencia «ocr»: páginas exactas que nombran la norma, señales y, si una sola
edición la nombra (o una tiene una frase de reforma más fuerte que las demás), «localizada_por_ocr». No cambia la
localización por capa de texto, no registra fuentes y no da nada por cotejado: el OCR solo indica dónde mirar.
Localizar el documento no comprueba la reforma: el cotejo literal lo hace reformas.py y la decisión es humana.
"""
import re, shutil, subprocess, sys, unicodedata
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import comun, ro_pdf  # noqa: E402


TIPOS = {'': 'RO', 'E.C.': 'EC', 'E': 'E'}


def tipo_ro(t):
    t = (t or '').strip()
    return TIPOS.get(t, t.replace('.', ''))


def llano(t):
    t = unicodedata.normalize('NFD', t).encode('ascii', 'ignore').decode().upper()
    t = re.sub(r'-\s*\n\s*', '', t)
    return re.sub(r'[^A-Z0-9]+', ' ', t)


def texto_pdf(ruta):
    if str(ruta).endswith('.txt'): return open(ruta, encoding='utf-8', errors='replace').read()
    if shutil.which('pdftotext'):
        r = subprocess.run(['pdftotext', '-q', str(ruta), '-'], capture_output=True)
        return r.stdout.decode('utf-8', 'replace')
    import pdfplumber
    with pdfplumber.open(ruta) as pdf:
        return '\n'.join(pg.extract_text() or '' for pg in pdf.pages)


def codigo(e):
    """RO, S, 2S…, E, EC a partir del título de la tarjeta del listado."""
    t = ro_pdf.llano(e['titulo'])
    if 'suplemento' in t:
        n = ro_pdf.ordinal(e['titulo']); return 'S' if n == 1 else '%dS' % n
    if 'constitucional' in t: return 'EC'
    if 'especial' in t: return 'E'
    if 'juridica' in t: return 'EJ'
    return 'RO'


VERBOS = r'(SUSTITUYASE|SUSTITUYESE|AGREGUESE|AGREGASE|REFORMESE|DEROGUESE|SUPRIMASE|ELIMINESE|INCORPORESE|INSERTESE|ANADASE|REEMPLACESE|INTERPRETESE)'


def senales(texto, nombre):
    """Cuántas veces el texto oficial nombra la norma, si se titula reformatoria de ella y cuántas menciones tienen
    cerca un verbo de reforma («Sustitúyase», «Agréguese»…). Solo orientan la localización; no prueban la reforma."""
    t = llano(texto)
    occ = [m.start() for m in re.finditer(nombre, t)]
    return dict(menciones=len(occ), reformatoria=len(re.findall(r'(REFORMATORIA|REFORMAS?) (DE LA|A LA|DEL|AL) ' + nombre, t)),
                verbos_cerca=sum(1 for o in occ if re.search(VERBOS, t[max(0, o - 600):o + 600])))


def obtener(e, norma, titulo, repetida=False):
    """Descarga la edición a oficiales/ro/ (si no está) y devuelve su ruta relativa. Si el listado da el mismo título,
    número y fecha a varios documentos, el nombre lleva el comienzo de su uuid."""
    archivo = 'ro/%s-%s-%s%s.pdf' % (e['fecha'], codigo(e), e['numero'], ('-' + e['uuid'].split('/')[-1][:8]) if repetida else '')
    docs = {x['archivo'] for x in comun.leer_json(comun.cache() / 'catalogo.json')['documentos']}
    txt = archivo[:-4] + '.txt'                      # PDF demasiado grande: solo su texto (ro_pdf.GRANDE)
    if txt in docs and (comun.cache() / txt).exists(): return txt
    if archivo not in docs or not (comun.cache() / archivo).exists():
        return ro_pdf.bajar(codigo(e), e['numero'], e['fecha'], norma, '%s n.º %s (%s) del Registro Oficial: PDF oficial del listado del Registro '
                     'Oficial; la fuente de consulta cita esta fecha y número para %s' % (e['titulo'], e['numero'], e['fecha'], titulo), archivo, e)[0]
    return archivo


def huella(arch):
    """sha256 del PDF oficial. Si solo se guardó su texto (PDF de más de ro_pdf.GRANDE), el del PDF anotado en el
    catálogo (sha256_pdf), no el del .txt: es el que identifica el documento del portal (OCR, vigilancia)."""
    if str(arch).endswith('.txt'):
        doc = next((x for x in comun.leer_json(comun.cache() / 'catalogo.json')['documentos'] if x['archivo'] == arch), {})
        if doc.get('sha256_pdf'): return doc['sha256_pdf']
    return comun.sha256(comun.cache() / arch)


def anotar(archivo, norma, usada, motivo=None, senales=None):
    """Lleva en el catálogo qué normas usan cada edición; borra (y anota en «descartados») la que ninguna usa."""
    ruta = comun.cache() / 'catalogo.json'; cat = comun.leer_json(ruta)
    doc = next(x for x in cat['documentos'] if x['archivo'] == archivo)
    usan = set(doc.get('normas') or []); revisadas = set(doc.get('revisada_para') or []) | {norma}
    doc.setdefault('senales', {})
    if senales: doc['senales'][norma] = senales
    if usada: usan.add(norma)
    else: usan.discard(norma)
    doc['normas'], doc['revisada_para'] = sorted(usan), sorted(revisadas)
    if not usan and doc.get('norma') in revisadas:          # ninguna norma la usa y quien la bajó ya la revisó
        (comun.cache() / archivo).unlink(missing_ok=True)
        cat['documentos'] = [x for x in cat['documentos'] if x['archivo'] != archivo]
        cat['descartados'] = [x for x in cat.get('descartados', []) if x.get('url') != doc.get('url')]
        cat['descartados'].append({k: doc.get(k) for k in ('archivo', 'url', 'uuid', 'sha256', 'edicion') + (
            ('sha256_pdf', 'bytes_pdf') if doc.get('sha256_pdf') else ())} | {
            'revisada_para': sorted(revisadas), 'comprobado_el': date.today().isoformat(), 'senales': doc.get('senales', {}),
            'motivo': motivo or 'Otra edición de la misma fecha y número es la que nombra la norma citada; esta se descargó para comprobarlo y se borró.'})
    comun.escribir_json(ruta, cat)


def sentencias_de(norma, r):
    """Números de sentencias o resoluciones que la fuente de consulta cita junto con esta edición."""
    cand = comun.leer_json(comun.privado() / 'candidatos' / ('%s.json' % norma), {'partes': []})
    ids = set()
    for p in cand['partes']:
        for pi in p.get('pistas', []):
            if any(x.get('numero') == r['numero'] and x.get('fecha') == r['fecha'] for x in pi['refs']):
                ids |= {x['id'] for x in pi['refs'] if x['tipo'] in ('sentencia', 'resolucion') and x.get('id')}
    return sorted(ids)


def proxima(e, r):
    """Candidata plausible de una cita sin edición: mismo número con 1-3 días de diferencia, o misma fecha con una
    sola cifra distinta en el número (errores de transcripción frecuentes en las ediciones comerciales)."""
    from datetime import date as D
    dias = abs((D.fromisoformat(e['fecha']) - D.fromisoformat(r['fecha'])).days)
    a, b = str(e['numero']), str(int(r['numero']))
    una_cifra = len(a) == len(b) and sum(x != y for x, y in zip(a, b)) == 1
    return (e['numero'] == int(r['numero']) and 0 < dias <= 3) or (dias == 0 and una_cifra)


def probar_candidatas(r, cand, norma, nombre, titulo, sentencias):
    """Descarga las candidatas plausibles y marca «candidata_probable» si UNA sola nombra la norma (y la sentencia
    citada, si la hay). Nunca corrige la cita ni registra la fuente: lo confirma la revisión humana."""
    vistas = []
    for e in [e for e in cand if proxima(e, r)][:6]:
        arch = obtener(e, norma, titulo, sum(1 for x in cand if codigo(x) == codigo(e) and x['fecha'] == e['fecha'] and x['numero'] == e['numero']) > 1)
        txt = texto_pdf(comun.cache() / arch)
        t = re.sub(r'\s+', ' ', txt)
        sen = senales(txt, nombre)
        sen['sentencias_halladas'] = [s for s in sentencias if re.search(re.escape(s).replace(r'\-', r'\s*[-‐–]\s*'), t, re.I)]
        sen['caracteres_por_pagina'] = len(txt) // max(1, int(e['paginas'] or 1)); sen['escaneada'] = sen['caracteres_por_pagina'] < 600
        vistas.append(dict({k: e[k] for k in ('titulo', 'numero', 'fecha', 'paginas', 'url', 'uuid')}, archivo=arch, sha256=huella(arch), **sen))
    buenas = [v for v in vistas if v['menciones'] and (not sentencias or v['sentencias_halladas'])]
    elegida = buenas[0] if len(buenas) == 1 else None
    for v in vistas:
        senal = {k: v[k] for k in ('menciones', 'reformatoria', 'verbos_cerca', 'caracteres_por_pagina', 'escaneada')}
        anotar(v['archivo'], norma, usada=v is elegida, senales=senal,
               motivo='Candidata de una cita sin edición exacta; no nombra la norma (o la sentencia citada) y se borró.')
        if not (comun.cache() / v['archivo']).exists(): v['archivo'] = None
    r['candidatas_probadas'] = vistas
    if elegida:
        r['localizacion'], r['probable'] = 'candidata_probable', elegida
        r['criterio'] = 'numero_y_fecha_proximos' if elegida['numero'] == int(r['numero']) else 'una_cifra_distinta_misma_fecha'


def principal(norma, bajar=False, solo=None):
    ruta = comun.privado() / 'ro' / ('%s.json' % norma)
    d = comun.leer_json(ruta)
    reg = comun.leer_json(comun.datos('registro.json'))['normas'].get(norma, {})
    titulo = reg.get('titulo', norma)
    nombre = llano(re.sub(r'\s*\(.*?\)\s*$', '', titulo)).strip()
    for r in d['referencias']:
        t = tipo_ro(r.get('tipo'))
        if solo and t not in solo: continue
        if not (r.get('numero') and r.get('fecha')): continue
        for k in ('candidatas', 'pdf', 'ediciones', 'localizacion', 'criterio', 'tipo_hallado', 'candidatas_probadas', 'probable'): r.pop(k, None)
        lst, nord = ro_pdf.tipo_listado(t)
        a, m, _ = r['fecha'].split('-')
        igual = lambda e: e['numero'] == int(r['numero']) and e['fecha'] == r['fecha']  # noqa: E731
        mismas = [e for e in ro_pdf.mes(t, a, int(m)) if igual(e)]
        otras = [e for l2 in ('RO', 'S', 'E', 'EC') if l2 != lst for e in ro_pdf.mes(l2, a, int(m)) if igual(e)]
        ficha = lambda e: {k: e[k] for k in ('titulo', 'numero', 'fecha', 'paginas', 'url', 'uuid')}  # noqa: E731
        if not bajar:
            r['ediciones'] = [ficha(e) for e in mismas + otras]
        elif mismas or otras:
            vistas = []
            desc = {x['url']: x for x in comun.leer_json(comun.cache() / 'catalogo.json').get('descartados', [])}
            for grupo in (mismas, otras):
                for e in grupo:
                    previo = desc.get(e['url'], {}).get('senales', {}).get(norma)
                    if previo:                       # ya comprobada para esta norma y borrada: no se vuelve a descargar
                        vistas.append(dict(ficha(e), archivo=None, sha256=desc[e['url']].get('sha256_pdf') or desc[e['url']]['sha256'],
                                           otro_listado=grupo is otras, **previo)); continue
                    arch = obtener(e, norma, titulo, sum(1 for x in mismas + otras if codigo(x) == codigo(e)) > 1)
                    txt = texto_pdf(comun.cache() / arch)
                    cpp = len(txt) // max(1, int(e['paginas'] or 1))
                    vistas.append(dict(ficha(e), archivo=arch, sha256=huella(arch), otro_listado=grupo is otras,
                                       caracteres_por_pagina=cpp, escaneada=cpp < 600, **senales(txt, nombre)))
                if any(v['menciones'] for v in vistas): break      # solo se mira en otros listados si hace falta
            con = [v for v in vistas if v['menciones']]
            fuerza = lambda v: (v['reformatoria'], v['verbos_cerca'])  # noqa: E731
            elegida = None
            if len(con) == 1: elegida, r['criterio'] = con[0], 'unica_que_nombra_la_norma'
            elif con:
                orden = sorted(con, key=fuerza, reverse=True)
                if fuerza(orden[0]) > (0, 0) and fuerza(orden[0]) > fuerza(orden[1]):
                    elegida, r['criterio'] = orden[0], 'frase_de_reforma'
            if elegida:
                r['pdf'] = elegida
                c = codigo(elegida); r['tipo_hallado'] = {'RO': '', 'EC': 'E.C.'}.get(c, c)   # para compilar.py
                exacta = not elegida['otro_listado'] and (lst != 'S' or ro_pdf.ordinal(elegida['titulo']) == nord)
                r['localizacion'] = 'exacta' if exacta else 'por_contenido'
            else:
                r['localizacion'] = 'varias' if con else 'sin_mencion_en_texto'
            # se conserva la elegida; sin elección, las que nombran la norma. Si ninguna la nombra no se guarda ninguna:
            # quedan su url y su sha256 (las escaneadas sin capa de texto necesitan OCR para comprobarlo)
            esc = sum(1 for v in vistas if v['escaneada'])
            motivo = None if any(v['menciones'] for v in vistas) else (
                'Ninguna edición con esa fecha y número nombra la norma en su capa de texto%s; se descargaron para comprobarlo y se '
                'borraron (se conservan url y sha256 para repetir la comprobación).' % (
                    ' (%d de %d son escaneadas sin texto: requieren OCR)' % (esc, len(vistas)) if esc else ''))
            for v in vistas:
                if v['archivo'] is None: continue
                sen = {k: v[k] for k in ('menciones', 'reformatoria', 'verbos_cerca', 'caracteres_por_pagina', 'escaneada')}
                anotar(v['archivo'], norma, usada=v is elegida or (elegida is None and v['menciones'] > 0), motivo=motivo, senales=sen)
                if not (comun.cache() / v['archivo']).exists(): v['archivo'] = None
            r['ediciones'] = vistas
        if not (mismas or otras):
            cand = []
            for l2 in ('RO', 'S', 'E', 'EC'):
                for e in ro_pdf.mes(l2, a, int(m)):
                    if e['numero'] == int(r['numero']) or (e['fecha'] == r['fecha'] and l2 == lst):
                        cand.append(e)
            r['candidatas'] = [ficha(e) for e in cand[:12]]
            r['localizacion'] = 'sin_edicion'
            if bajar: probar_candidatas(r, cand, norma, nombre, titulo, sentencias_de(norma, r))
        print('%-5s %-4s %-10s %-4s → %-20s %s' % (r.get('tipo') or 'RO', r['numero'], r['fecha'], r.get('estado'), r.get('localizacion', '-'),
              ('%s, %s p. (%s)' % (r['pdf']['titulo'], r['pdf']['paginas'], r['criterio'])) if r.get('pdf') else
              ('probable: %s n.º %s (%s) [%s]' % (r['probable']['titulo'], r['probable']['numero'], r['probable']['fecha'], r['criterio'])) if r.get('probable') else
              ('%d candidatas' % len(r['candidatas'])) if 'candidatas' in r else
              ', '.join('%s[%d/%d/%d%s]' % (x['titulo'], x.get('menciones', 0), x.get('reformatoria', 0), x.get('verbos_cerca', 0), ' esc' if x.get('escaneada') else '') for x in r.get('ediciones', []))))
    comun.escribir_json(ruta, d)


def registrar(norma):
    d = comun.leer_json(comun.privado() / 'ro' / ('%s.json' % norma))
    rr = comun.datos('registro.json'); reg = comun.leer_json(rr); n = reg['normas'][norma]
    hechas = 0
    for r in d['referencias']:
        x = r.get('pdf')
        if not x or r.get('localizacion') not in ('exacta', 'por_contenido') or not x.get('archivo', '').endswith('.pdf'): continue
        previa = next((f for f in n['fuentes'] if f['tipo'] == 'reforma' and (f.get('numero'), f.get('fecha')) == (r['numero'], r['fecha'])), None)
        datos_f = dict(estado='disponible', formato='facsimil-pdf', url=x['url'], archivo=x['archivo'], sha256=x['sha256'],
                       evidencia='texto_obtenido', localizacion=r['localizacion'], criterio=r.get('criterio'),
                       edicion_oficial='%s n.º %s (%s, %s páginas)' % (x['titulo'], x['numero'], x['fecha'], x['paginas']),
                       partes_citadas=r.get('partes', []),
                       naturaleza='edicion_constitucional' if 'constitucional' in ro_pdf.llano(x['titulo']) else 'edicion_registro_oficial')
        if datos_f['naturaleza'] == 'edicion_constitucional':
            datos_f['nota_naturaleza'] = ('Edición Constitucional: publica sentencias y dictámenes de la Corte Constitucional, no leyes '
                                          'reformatorias; su efecto sobre el texto (p. ej. inconstitucionalidad) es una cuestión de la '
                                          'dimensión «jurisprudencia» y lo decide la revisión editorial.')
        if r['localizacion'] == 'por_contenido':
            datos_f['nota_localizacion'] = ('La fuente de consulta cita «%s %s»; el listado oficial tiene varias ediciones con ese número y fecha '
                                            'y la que nombra la norma es el %s.' % (r.get('tipo') or 'RO', r['numero'], x['titulo']))
        if previa:
            if previa.get('estado') == 'disponible' and previa.get('sha256'):
                previa.setdefault('alternativas', [])
                if x['url'] not in [a.get('url') for a in previa['alternativas']] and x['url'] != previa.get('url'):
                    previa['alternativas'].append({k: datos_f[k] for k in ('url', 'archivo', 'sha256', 'edicion_oficial')}); hechas += 1
                continue
            previa.update(datos_f); previa.pop('motivo', None); hechas += 1; continue
        n['fuentes'].append(dict(id='reforma-ro%s-%s' % (int(r['numero']), r['fecha'][:4]), tipo='reforma',
                                 registro='%s del Registro Oficial n.º %s' % (x['titulo'], x['numero']), fecha=r['fecha'],
                                 numero=r['numero'], edicion=x['titulo'], **datos_f)); hechas += 1
    comun.escribir_json(rr, reg)
    print('%s: %d fuentes de reforma registradas o actualizadas' % (norma, hechas))


AVISO_OCR = ('Localización por OCR: señala la edición y las páginas donde mirar; el texto reconocido no está cotejado, '
             'puede contener errores (cifras, negaciones, signos) y no acredita la reforma ni su vigencia.')


def con_ocr(norma):
    """Revisa con el texto OCR las ediciones escaneadas de cada cita y anota r['ocr'] (sin tocar lo demás)."""
    ruta = comun.privado() / 'ro' / ('%s.json' % norma); d = comun.leer_json(ruta)
    reg = comun.leer_json(comun.datos('registro.json'))['normas'].get(norma, {})
    nombre = llano(re.sub(r'\s*\(.*?\)\s*$', '', reg.get('titulo', norma))).strip()
    carpeta = comun.interno() / 'ocr' / 'resultados'
    cat = comun.leer_json(comun.cache() / 'catalogo.json')
    de_texto = {x['sha256']: x['sha256_pdf'] for x in cat['documentos'] + cat.get('descartados', [])
                if str(x.get('archivo', '')).endswith('.txt') and x.get('sha256_pdf')}
    cuenta = {}
    for r in d['referencias']:
        r.pop('ocr', None)
        eds = (r.get('ediciones') or []) + (r.get('candidatas_probadas') or [])
        if r.get('pdf'):          # ya elegida por su capa de texto: solo interesa si ella misma está escaneada
            eds = [r['pdf']] if r['pdf'].get('escaneada') else []
        escaneadas = [e for e in eds if e.get('escaneada') and e.get('sha256')]
        if not escaneadas: continue
        vistas = []
        for e in escaneadas:
            sha = de_texto.get(e['sha256'], e['sha256'])
            res = comun.leer_json(carpeta / (sha + '.json'), {})
            v = dict({k: e.get(k) for k in ('titulo', 'numero', 'fecha', 'paginas', 'url')}, sha256=sha)
            if not res:
                vistas.append(dict(v, estado='sin_ocr')); continue
            tot = dict(menciones=0, reformatoria=0, verbos_cerca=0); pags = []
            for pg in res.get('paginas', []):
                sn = senales(pg.get('texto', ''), nombre)
                if sn['menciones']: pags.append(pg['pagina'])
                for k in tot: tot[k] += sn[k]
            vistas.append(dict(v, estado=res['procesamiento']['estado'], paginas_con_mencion=pags,
                               confianza_media=res.get('metricas', {}).get('confianza_media'),
                               revision=res.get('revision', {}).get('estado'), resultado='ocr/resultados/%s.json' % sha, **tot))
        o = {'ediciones': vistas, 'aviso': AVISO_OCR}
        faltan = [v for v in vistas if v['estado'] != 'completo']
        if r.get('pdf') and r['pdf'].get('escaneada'):
            v = next((x for x in vistas if x['sha256'] == de_texto.get(r['pdf']['sha256'], r['pdf']['sha256'])), None)
            o['estado'] = 'texto_ocr_disponible' if v and v['estado'] == 'completo' else 'ocr_pendiente'
        else:
            texto = [e for e in eds if not e.get('escaneada') and e.get('menciones')]
            con = [v for v in vistas if v.get('menciones')]
            fuerza = lambda v: (v.get('reformatoria', 0), v.get('verbos_cerca', 0))  # noqa: E731
            elegida = None
            if len(con) == 1 and not texto: elegida, o['criterio'] = con[0], 'unica_que_nombra_la_norma_ocr'
            elif con:
                orden = sorted(con + texto, key=fuerza, reverse=True)
                if orden[0] in con and fuerza(orden[0]) > (0, 0) and fuerza(orden[0]) > fuerza(orden[1]):
                    elegida, o['criterio'] = orden[0], 'frase_de_reforma_ocr'
            if elegida and not faltan: o['estado'], o['elegida'] = 'localizada_por_ocr', elegida
            elif faltan: o['estado'] = 'ocr_incompleto'
            elif con: o['estado'] = 'varias_ocr'
            else: o['estado'] = 'sin_mencion_tras_ocr'
        r['ocr'] = o; cuenta[o['estado']] = cuenta.get(o['estado'], 0) + 1
        print('%-5s %-4s %-10s → %-22s %s' % (r.get('tipo') or 'RO', r['numero'], r['fecha'], o['estado'],
              ', '.join('%s[%s %s p.%s]' % (v['titulo'], v['estado'], v.get('menciones', '-'),
                                            ','.join(map(str, v.get('paginas_con_mencion', [])[:8]))) for v in vistas)))
    comun.escribir_json(ruta, d)
    print('%s: %s' % (norma, ', '.join('%s %d' % kv for kv in sorted(cuenta.items())) or 'ninguna cita con ediciones escaneadas'))


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or not comun.re.fullmatch(r'n\d{1,3}|t-[a-z0-9]{2,12}', a[0]): sys.exit(__doc__)
    solo = set(a[a.index('--solo-tipos') + 1].split(',')) if '--solo-tipos' in a else None
    if '--registrar' in a: registrar(a[0])
    elif '--ocr' in a: con_ocr(a[0])
    else: principal(a[0], '--bajar' in a, solo)
