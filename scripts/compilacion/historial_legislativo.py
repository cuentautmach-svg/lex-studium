"""Historial legislativo de una norma y tabla de modificaciones por artículo (documento de trabajo PRIVADO).

Uso:  python3 -I scripts/compilacion/historial_legislativo.py <norma>
Lee   (lex-studium-interno) datos/registro.json · trabajo/candidatos · ro · reformas/<norma>.json ·
      borradores/<norma>/texto.json · oficiales/catalogo.json y oficiales/ro/ · vigilancia/sumarios-ro-*.jsonl ·
      vigilancia/propuestas
Escribe historial-legislativo/<norma>.json y <norma>.md

Reúne en orden cronológico:
  · la publicación original;
  · cada edición que la fuente de consulta cita como reforma o como sentencia, con lo que se comprobó de ella:
    existencia de la edición, PDF oficial localizado (y cómo), cotejo literal de los párrafos (reformas.py);
  · dónde aparece publicada cada sentencia o resolución citada (búsqueda de su número en los PDF oficiales guardados);
  · ediciones posteriores al corte de la fuente de consulta cuyo sumario oficial nombra la norma (posibles reformas
    que la fuente de consulta aún no recoge) y las propuestas de la vigilancia diaria.
Y por artículo: cada modificación anotada, su evidencia y las cinco dimensiones del borrador.
Nada de esto es una conclusión jurídica: lo no comprobado se marca como pendiente y lo decide la revisión humana.
"""
import json, re, shutil, subprocess, sys, unicodedata
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import comun  # noqa: E402
from modelo import EVIDENCIA  # noqa: E402
from reformas import rx_nombre  # noqa: E402

MES = {'ene': 1, 'feb': 2, 'mar': 3, 'abr': 4, 'may': 5, 'jun': 6, 'jul': 7, 'ago': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dic': 12}
EDIC = {'': 'Registro Oficial', 'S': 'Suplemento', 'E': 'Edición Especial', 'E.C.': 'Edición Constitucional'}
LOCALIZACION = {
    'exacta': 'PDF oficial localizado: la edición citada nombra la norma',
    'por_contenido': 'PDF oficial localizado en otra edición de la misma fecha y número (cita imprecisa)',
    'varias': 'varias ediciones de esa fecha nombran la norma: decide la revisión',
    'sin_mencion_en_texto': 'ninguna edición de esa fecha nombra la norma en su capa de texto (posible escaneo: OCR pendiente)',
    'sin_edicion': 'no hay edición con ese número y fecha; hay candidatas del mismo mes',
    'candidata_probable': 'no hay edición con ese número y fecha; una sola candidata próxima nombra la norma (y la sentencia '
                          'citada, si la hay): confirmar en la revisión',
}
OCR = {
    'localizada_por_ocr': 'el OCR de una edición escaneada nombra la norma (sin cotejar: revisar en el PDF oficial)',
    'texto_ocr_disponible': 'la edición localizada está escaneada y ya tiene texto OCR para revisarla',
    'varias_ocr': 'con el OCR, varias ediciones nombran la norma: decide la revisión',
    'sin_mencion_tras_ocr': 'tampoco el OCR de las ediciones escaneadas nombra la norma',
    'ocr_incompleto': 'OCR en curso: faltan ediciones escaneadas por reconocer',
    'ocr_pendiente': 'edición escaneada pendiente de OCR',
}
VERIF = {'ok': 'la edición existe y su sumario nombra la norma', 'ref': 'la edición existe; su sumario no nombra la norma',
         'pend': 'edición no hallada en el índice del portal'}


def llano(t):
    return ' '.join(unicodedata.normalize('NFD', t or '').encode('ascii', 'ignore').decode().upper().split())


def edicion_txt(tipo, numero):
    t = (tipo or '').strip()
    m = re.fullmatch(r'(\d)S', t)
    nombre = ('%s Suplemento' % ['', 'Primer', 'Segundo', 'Tercer', 'Cuarto', 'Quinto', 'Sexto', 'Séptimo', 'Octavo', 'Noveno'][int(m.group(1))]) if m else EDIC.get(t, t)
    return '%s n.º %s' % (nombre, numero)


def fecha_sumario(s):
    m = re.match(r'\s*(\d{1,2})\s+([A-Za-zé]{3})\w*\s+(\d{4})', s or '')
    if not m or llano(m.group(2))[:3].lower() not in MES: return ''
    return '%s-%02d-%02d' % (m.group(3), MES[llano(m.group(2))[:3].lower()], int(m.group(1)))


def textos_oficiales():
    """Texto de cada PDF oficial guardado (para buscar números de sentencias); con caché en memoria."""
    out = {}
    for d in comun.leer_json(comun.cache() / 'catalogo.json', {'documentos': []})['documentos']:
        ruta = comun.cache() / d['archivo']
        if not ruta.exists(): continue
        if ruta.suffix == '.txt': t = ruta.read_text(encoding='utf-8', errors='replace')
        elif ruta.suffix == '.pdf' and shutil.which('pdftotext'):
            t = subprocess.run(['pdftotext', '-q', str(ruta), '-'], capture_output=True).stdout.decode('utf-8', 'replace')
        else: continue
        out[d['archivo']] = (d, re.sub(r'\s+', ' ', t))
    return out


def principal(norma):
    reg = comun.leer_json(comun.datos('registro.json'))['normas'].get(norma) or sys.exit('La norma %s no está en registro.json' % norma)
    cand = comun.leer_json(comun.privado() / 'candidatos' / ('%s.json' % norma))
    ro = comun.leer_json(comun.privado() / 'ro' / ('%s.json' % norma), {'referencias': []})
    rcot = comun.leer_json(comun.privado() / 'reformas' / ('%s.json' % norma), {'partes': {}})
    bor = comun.leer_json(comun.borradores() / norma / 'texto.json', {'partes': [], 'version': None})
    dims = {p['id']: p for p in bor['partes'] if p.get('tipo') == 'art'}
    corte = cand['consulta'].get('corte_declarado') or {}
    rx = rx_nombre(reg['titulo'])

    # ---- referencias de la fuente de consulta, agrupadas por edición y por sentencia ----
    ediciones, sentencias, por_art = {}, {}, {}
    for p in cand['partes']:
        for pi in p.get('pistas', []):
            acc = sorted(set(pi['acciones']))
            for r in pi['refs']:
                if r['tipo'] == 'registro_oficial':
                    k = (r['numero'], r['fecha'])
                    e = ediciones.setdefault(k, {'tipo_citado': r.get('edicion', ''), 'numero': r['numero'], 'fecha': r['fecha'], 'acciones': set(), 'partes': []})
                    e['acciones'] |= set(acc)
                    if p['id'] not in e['partes']: e['partes'].append(p['id'])
                elif r['tipo'] in ('sentencia', 'resolucion'):
                    s = sentencias.setdefault(r['id'], {'tipo': r['tipo'], 'id': r['id'], 'acciones': set(), 'partes': []})
                    s['acciones'] |= set(acc)
                    if p['id'] not in s['partes']: s['partes'].append(p['id'])
                else: continue
                if p['tipo'] != 'h':
                    por_art.setdefault(p['id'], []).append((acc, r))
    verif = {(r['numero'], r['fecha']): r for r in ro['referencias']}
    fuentes = {(f.get('numero'), f.get('fecha')): f for f in reg['fuentes'] if f['tipo'] == 'reforma'}

    eventos = []
    o = next((f for f in reg['fuentes'] if f['tipo'] == 'original'), {})
    pub = reg.get('publicacion', {})
    eventos.append({'fecha': pub.get('fecha') or o.get('fecha'), 'clase': 'publicacion_original', 'edicion': pub.get('registro') or o.get('registro'),
                    'texto_oficial': 'disponible' if o.get('estado') == 'disponible' else 'pendiente',
                    'url': o.get('url') or pub.get('url'), 'sha256': o.get('sha256')})
    for k, e in sorted(ediciones.items(), key=lambda kv: kv[0][1]):
        v, f = verif.get(k, {}), fuentes.get(k)
        cot = {'coinciden': [], 'no_coinciden': [], 'original_que_una_reforma_nombra': []}
        if f:
            for pid, x in rcot['partes'].items():
                if f['id'] in x.get('fuentes', []) and x.get('coincide'): cot['coinciden'].append(pid)
                elif pid in e['partes'] and not x.get('coincide') and x.get('motivo', '').startswith('una reforma'): cot['original_que_una_reforma_nombra'].append(pid)
                elif pid in e['partes'] and not x.get('coincide'): cot['no_coinciden'].append(pid)
        pdf = v.get('pdf') or v.get('probable') or {}
        eventos.append({
            'fecha': e['fecha'], 'clase': 'reforma_citada' if e['acciones'] - {'inconstitucional', 'interpretado'} else 'publicacion_citada',
            'edicion': edicion_txt(e['tipo_citado'], e['numero']), 'acciones': sorted(e['acciones']), 'partes': e['partes'],
            'verificacion_portal': VERIF.get(v.get('estado'), 'sin verificar'),
            'localizacion': v.get('localizacion'), 'localizacion_texto': LOCALIZACION.get(v.get('localizacion'), 'sin localizar'),
            'edicion_oficial': ('%s n.º %s (%s, %s p.)' % (pdf['titulo'], pdf['numero'], pdf['fecha'], pdf['paginas'])) if pdf else None,
            'url_pdf': pdf.get('url'), 'sha256': pdf.get('sha256'), 'fuente_registrada': f['id'] if f else None,
            'naturaleza': f.get('naturaleza') if f else None, 'cotejo': cot if f else None,
            'candidatas': v.get('candidatas') or None, 'ocr': resumen_ocr(v.get('ocr'))})
    # sentencias y resoluciones: dónde están publicadas (número hallado en un PDF oficial guardado)
    if sentencias:
        textos = textos_oficiales()
        for sid, s in sorted(sentencias.items()):
            pat = re.compile(re.escape(sid).replace(r'\-', r'\s*[-‐–]\s*'), re.I)
            donde = [{'archivo': a, 'edicion': '%s n.º %s (%s)' % (d['edicion']['tipo'], d['edicion']['numero'], d['edicion']['fecha']),
                      'url': d['url'], 'sha256': d.get('sha256_pdf') or d['sha256']}
                     for a, (d, t) in textos.items() if d.get('edicion') and pat.search(t)]
            fechas = sorted(x['edicion'].rsplit('(', 1)[1][:-1] for x in donde)
            eventos.append({'fecha': fechas[0] if fechas else None, 'clase': s['tipo'], 'id': sid, 'acciones': sorted(s['acciones']),
                            'partes': s['partes'], 'publicada_en': donde or None,
                            'estado': 'número hallado en un PDF oficial guardado: contenido sin analizar' if donde else
                                      'sin localizar en los documentos oficiales guardados'})
    # posteriores al corte de la fuente de consulta: sumarios oficiales que nombran la norma
    corte_f = corte.get('ultima_reforma') or ''
    posteriores = []
    for arch in sorted((comun.interno() / 'vigilancia').glob('sumarios-ro-*.jsonl')):
        for linea in open(arch, encoding='utf-8'):
            try: x = json.loads(linea)
            except ValueError: continue
            f = fecha_sumario(x.get('date', ''))
            if not f or (corte_f and f <= corte_f): continue
            m = rx.search(x.get('sumario') or '')
            if not m: continue
            cerca = x['sumario'][max(0, m.start() - 160):m.end() + 60]
            antes = x['sumario'][max(0, m.start() - 60):m.start()]
            clase = ('reglamento' if re.search(r'reglamento[^/]{0,40}$', antes, re.I) else      # norma secundaria, no la ley
                     'posible_reforma' if re.search(r'reformatori|reforma|deroga|interpretativ|sustitu', cerca, re.I) else
                     'posible_sentencia' if re.search(r'sentencia|inconstitucional|dictamen', cerca, re.I) else 'mencion')
            posteriores.append({'fecha': f, 'clase': 'posterior_al_corte_' + clase, 'edicion': x.get('title'), 'url': x.get('url'),
                                'extracto': re.sub(r'\s+', ' ', cerca).strip()})
    eventos += posteriores
    for pr in (comun.leer_json(comun.interno() / 'vigilancia/propuestas/indice.json', {'propuestas': {}})['propuestas'] or {}).values():
        if pr.get('norma') == norma:
            eventos.append({'fecha': pr.get('fecha'), 'clase': 'propuesta_vigilancia', 'id': pr['id'], 'estado': pr.get('estado'), 'clase_propuesta': pr.get('clase')})
    eventos.sort(key=lambda e: (e.get('fecha') or '9999', e['clase']))

    # ---- por artículo ----
    articulos = {}
    for p in cand['partes']:
        if p['tipo'] != 'art': continue
        pid = p['id']; b = dims.get(pid, {}); rc = rcot['partes'].get(pid, {})
        mods = []
        for acc, r in por_art.get(pid, []):
            if r['tipo'] == 'registro_oficial':
                v = verif.get((r['numero'], r['fecha']), {})
                f = fuentes.get((r['numero'], r['fecha']))
                ev = 'cotejada' if (f and rc.get('coincide') and f['id'] in rc.get('fuentes', [])) else 'texto_obtenido' if f else \
                     {'ok': 'sumario_menciona', 'ref': 'edicion_localizada', 'pend': 'no_hallada'}.get(v.get('estado'), 'sin_verificar')
                mods.append({'accion': ', '.join(acc) or 'nota', 'ref': '%s, %s' % (edicion_txt(r.get('edicion', ''), r['numero']), r['fecha']),
                             'fecha': r['fecha'], 'evidencia': ev, 'localizacion': v.get('localizacion')})
            else:
                mods.append({'accion': ', '.join(acc) or 'nota', 'ref': ('Sentencia ' if r['tipo'] == 'sentencia' else 'Resolución ') + r['id'],
                             'evidencia': 'sin_verificar'})
        if not mods and not rc.get('instrucciones') and b.get('d', {}).get('texto') in (None, 'original_comprobado'): continue
        articulos[pid] = {'num': p.get('num'), 'tit': p.get('tit'), 'dimensiones': b.get('d'), 'modificaciones': mods,
                          **({'instrucciones_oficiales': [{'reforma': i['reforma'], 'articulo': i['articulo']} for i in rc['instrucciones']]} if rc.get('instrucciones') else {}),
                          **({'cotejo': {'coincide': rc.get('coincide'), 'motivo': rc.get('motivo')}} if rc else {})}

    pendientes = []
    for e in eventos:
        if e['clase'] in ('reforma_citada', 'publicacion_citada') and e.get('localizacion') in ('varias', 'sin_mencion_en_texto', 'sin_edicion', 'candidata_probable', None):
            pendientes.append('%s (%s): %s%s' % (e['edicion'], e['fecha'], e['localizacion_texto'],
                              ('; OCR: ' + e['ocr']['texto']) if e.get('ocr') else ''))
        if e['clase'] in ('sentencia', 'resolucion') and not e.get('publicada_en'):
            pendientes.append('%s %s: %s' % (e['clase'].capitalize(), e['id'], e['estado']))
        if e['clase'].startswith('posterior_al_corte_posible'):   # no las menciones ni los reglamentos
            pendientes.append('%s (%s): posterior al corte de la fuente de consulta; su sumario nombra la norma' % (e['edicion'], e['fecha']))
    out = {'norma': norma, 'titulo': reg['titulo'], 'generado': date.today().isoformat(), 'borrador': bor.get('version'),
           'aviso': 'Documento de trabajo privado. Reúne lo localizado y lo cotejado automáticamente; no es una conclusión '
                    'jurídica. Lo no comprobado figura como pendiente y lo decide la revisión humana.',
           'corte_fuente_consulta': corte, 'eventos': eventos, 'articulos': articulos, 'pendientes': pendientes}
    destino = comun.interno() / 'historial-legislativo'
    comun.escribir_json(destino / ('%s.json' % norma), out)
    (destino / ('%s.md' % norma)).write_text(markdown(out), encoding='utf-8')
    print('%s · %d eventos (%d posteriores al corte) · %d artículos con modificaciones o pendientes · %d pendientes' % (
        norma, len(eventos), len(posteriores), len(articulos), len(pendientes)))


def resumen_ocr(o):
    """Lo que el OCR aporta a una cita: estado, edición y páginas exactas donde mirar (nunca un cotejo)."""
    if not o: return None
    el = o.get('elegida') or next((x for x in o['ediciones'] if x.get('paginas_con_mencion')), None) \
        if o['estado'] in ('localizada_por_ocr', 'texto_ocr_disponible') else o.get('elegida')
    return {'estado': o['estado'], 'texto': OCR.get(o['estado'], o['estado']), 'criterio': o.get('criterio'), 'aviso': o.get('aviso'),
            'edicion': ('%s n.º %s (%s)' % (el['titulo'], el['numero'], el['fecha'])) if el else None,
            'paginas': el.get('paginas_con_mencion') if el else None, 'sha256': el.get('sha256') if el else None,
            'resultado': el.get('resultado') if el else None,
            'ediciones': [{k: x.get(k) for k in ('titulo', 'numero', 'fecha', 'estado', 'menciones', 'paginas_con_mencion', 'revision', 'resultado')}
                          for x in o['ediciones']]}


def markdown(h):
    L = ['# Historial legislativo: %s' % h['titulo'], '',
         '> %s' % h['aviso'], '',
         'Generado el %s a partir del borrador v%s. Corte declarado por la fuente de consulta: %s.' % (
             h['generado'], h['borrador'], h['corte_fuente_consulta'].get('ultima_reforma') or 'no declarado'), '',
         '## Cronología', '', '| Fecha | Hecho | Edición o documento | Comprobado | Partes |', '|---|---|---|---|---|']
    for e in h['eventos']:
        if e['clase'] == 'publicacion_original':
            L.append('| %s | Publicación original | %s | texto oficial %s | — |' % (e['fecha'], e['edicion'], e['texto_oficial']))
        elif e['clase'] in ('reforma_citada', 'publicacion_citada'):
            comp = [e['verificacion_portal'], e['localizacion_texto']]
            if e.get('edicion_oficial') and e.get('localizacion') in ('por_contenido', 'candidata_probable'):
                comp.append(('edición oficial: ' if e['localizacion'] == 'por_contenido' else 'candidata: ') + e['edicion_oficial'])
            if e.get('cotejo'):
                c = e['cotejo']
                comp.append('cotejo literal: %d coinciden, %d no coinciden%s' % (len(c['coinciden']), len(c['no_coinciden']),
                            (', %d con texto igual al original' % len(c['original_que_una_reforma_nombra'])) if c['original_que_una_reforma_nombra'] else ''))
            if e.get('naturaleza') == 'edicion_constitucional': comp.append('edición constitucional (sentencias o dictámenes)')
            if e.get('ocr'):
                o = e['ocr']
                comp.append('OCR: %s%s' % (o['texto'], (' → %s, páginas del PDF %s' % (o['edicion'], ', '.join(map(str, o['paginas'][:12]))))
                                            if o.get('edicion') and o.get('paginas') else ''))
            L.append('| %s | %s | %s | %s | %s |' % (e['fecha'], (', '.join(e['acciones']) or 'nota').capitalize(), e['edicion'],
                                                    '; '.join(comp), ', '.join(e['partes'][:8]) + (' …' if len(e['partes']) > 8 else '')))
        elif e['clase'] in ('sentencia', 'resolucion'):
            L.append('| %s | %s %s | %s | %s | %s |' % (e['fecha'] or 's. f.', e['clase'].capitalize(), e['id'],
                     '; '.join(x['edicion'] for x in e['publicada_en']) if e.get('publicada_en') else '—', e['estado'], ', '.join(e['partes'][:8])))
        elif e['clase'].startswith('posterior_al_corte'):
            L.append('| %s | %s | [%s](%s) | sumario oficial: «%s» | — |' % (e['fecha'], e['clase'].replace('_', ' ').capitalize(), e['edicion'], e['url'],
                                                                     e['extracto'][:160].replace('|', '/')))
        elif e['clase'] == 'propuesta_vigilancia':
            L.append('| %s | Propuesta de la vigilancia | %s | %s | — |' % (e['fecha'], e['id'], e['estado']))
    L += ['', '## Modificaciones por artículo', '',
          'Evidencia: ' + ' · '.join('*%s*: %s' % kv for kv in EVIDENCIA.items()), '',
          '| Artículo | Texto | Reformas | Derogación | Jurisprudencia | Modificaciones anotadas (evidencia) |', '|---|---|---|---|---|---|']
    for pid, a in h['articulos'].items():
        d = a.get('dimensiones') or {}
        mods = '<br>'.join('%s: %s (*%s*)' % (m['accion'], m['ref'], m['evidencia']) for m in a['modificaciones']) or '—'
        if a.get('instrucciones_oficiales'): mods += '<br>instrucción oficial: ' + ', '.join('%s %s' % (i['reforma'], i['articulo']) for i in a['instrucciones_oficiales'])
        L.append('| %s %s | %s | %s | %s | %s | %s |' % (pid, ('(%s)' % a['tit'].replace('|', '/')) if a.get('tit') else '', d.get('texto', '—'),
                                                       d.get('reformas', '—'), d.get('derogacion', '—'), d.get('jurisprudencia', '—'), mods))
    L += ['', '## Pendientes para la revisión editorial', ''] + ['- ' + x for x in h['pendientes']] + ['']
    return '\n'.join(L)


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or not re.fullmatch(r'n\d{1,3}|t-[a-z0-9]{2,12}', a[0]): sys.exit(__doc__)
    principal(a[0])
