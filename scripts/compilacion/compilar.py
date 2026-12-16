"""Paso 4 · Compila la versión pública de Lex Studium de una norma: lo único de este sistema que pasa al repositorio.

Uso:  python3 scripts/compilacion/compilar.py <norma> [--fecha AAAA-MM-DD]
Lee   $LEX_PRIVADO/candidatos/<norma>.json · contraste/<norma>.json · ro/<norma>.json   (pasos 1 a 3)
      scripts/compilacion/registro.json (fuentes oficiales) y decisiones.json (revisión jurídica)
      el texto oficial estructurado: el del lector (biblioteca/textos/…) o el facsímil analizado (LEX_CACHE)
Escribe biblioteca/compilaciones/<norma>/
      texto.json      texto para el lector (formato de biblioteca/textos) con el estado de cada parte
      fuentes.json    fuentes oficiales, reformas citadas y su verificación en el Registro Oficial
      historial.json  versiones, cambios entre versiones, integridad y revisión jurídica
      informe.json    comprobaciones de integridad y todo lo pendiente de verificación
      v/<n>.json      el texto.json de cada versión anterior (se conserva al publicar una nueva)
      docs/compilaciones/<norma>.md · el mismo informe, legible, para la revisión jurídica

Texto de cada parte
  · «oficial»: hay texto oficial estructurado y la parte coincide con él (estado original) o difiere sin una
    reforma anotada (discrepancia, sentencia): se publica literalmente el texto oficial, señalado para revisión.
  · «consulta»: texto normativo depurado de la edición de consulta (reformas, agregados, normas sin fuente oficial);
    queda pendiente de cotejo con el Registro Oficial.
  · La revisión jurídica puede fijar otra elección para cada parte en decisiones.json.
De la edición de consulta no se publica nada que no sea texto normativo: ni notas, ni concordancias, ni anotaciones,
ni el nombre del editor, ni su paginación. De sus anotaciones solo pasan datos verificables: la acción (agregado,
reformado…), la edición del Registro Oficial y las sentencias o resoluciones citadas, con su estado de verificación.
Si aparece una huella editorial (huellas.json) o un identificador repetido, no se escribe nada.
"""
import argparse, datetime, hashlib, json, re, shutil, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import RAIZ, privado, cache, sha256, leer_json, escribir_json, MESES
from huellas import buscar

AQUI = Path(__file__).resolve().parent
MES = {v: k for k, v in MESES.items() if k != 'setiembre'}

ESTADOS = {
    'original': 'Coincide literalmente con el texto original publicado en el Registro Oficial.',
    'reformado': 'Texto reformado. Falta cotejar la reforma con su publicación en el Registro Oficial.',
    'agregado': 'Agregado por una reforma. Falta cotejarlo con su publicación en el Registro Oficial.',
    'derogado': 'Derogado según las reformas registradas. Falta cotejarlo con el Registro Oficial.',
    'discrepancia': 'Se publica el texto original del Registro Oficial: la fuente de consulta trae otro texto sin indicar '
                    'reforma. Revisión jurídica pendiente.',
    'sentencia': 'Se publica el texto original del Registro Oficial: consta una sentencia o resolución que puede haberlo '
                 'modificado. Revisión jurídica pendiente.',
    'sin_correspondencia': 'No figura en el texto original y no se conoce la reforma que lo introdujo. Revisión jurídica pendiente.',
    'sin_fuente': 'Aún no se ha cotejado con una publicación oficial: texto pendiente de verificación.',
}
VERIF = {'ok': 'el sumario oficial de esa edición nombra la norma',
         'ref': 'la edición existe con esa fecha; falta cotejar su contenido',
         'pend': 'no se halló esa edición en el Registro Oficial; pendiente'}
EDICION = {'': 'Registro Oficial', 'S': 'Suplemento del Registro Oficial', 'E.C.': 'Edición Constitucional del Registro Oficial',
           'E': 'Edición Especial del Registro Oficial'}
ORDS = ['', '', 'Segundo', 'Tercer', 'Cuarto', 'Quinto', 'Sexto', 'Séptimo', 'Octavo', 'Noveno', 'Décimo']
ORDN = {'PRIMER': 1, 'PRIMERO': 1, 'SEGUNDO': 2, 'TERCER': 3, 'TERCERO': 3, 'CUARTO': 4, 'QUINTO': 5, 'SEXTO': 6,
        'SEPTIMO': 7, 'SÉPTIMO': 7, 'OCTAVO': 8, 'NOVENO': 9, 'DECIMO': 10, 'DÉCIMO': 10}
CON_SENTENCIA = {'inconstitucional', 'declarado', 'interpretado'}


def tipo_edicion(e):
    """Mismo criterio que verificar-ro.mjs: '' · 'S' · '2S'… · 'E.C.' · 'E'."""
    t = re.sub(r'[.\s]+', ' ', (e or '').upper()).strip()
    if not t: return ''
    if re.fullmatch(r'\d?S', t.replace(' ', '')): return t.replace(' ', '')
    if t.replace(' ', '') == 'EC' or 'CONSTITUCIONAL' in t: return 'E.C.'
    if t == 'E' or 'ESPECIAL' in t: return 'E'
    m = re.match(r'^(\w+)?\s*SUPLEMENTO', t)
    if m:
        n = ORDN.get(m.group(1) or '', 1)
        return 'S' if n == 1 else '%dS' % n
    return t


def nombre_edicion(tipo):
    if tipo in EDICION: return EDICION[tipo]
    m = re.fullmatch(r'(\d+)S', tipo)
    return '%s Suplemento del Registro Oficial' % ORDS[int(m.group(1))] if m and int(m.group(1)) < len(ORDS) else 'Registro Oficial (%s)' % tipo


def fecha_larga(f):
    a, m, d = f.split('-')
    return '%d de %s de %s' % (int(d), MES[int(m)], a)


def ro_texto(tipo, numero, fecha):
    return '%s n.º %s, %s' % (nombre_edicion(tipo), numero, fecha_larga(fecha) if fecha else 'fecha pendiente')


def huella(obj):
    return hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def compilar(norma, fecha):
    reg = leer_json(AQUI / 'registro.json')['normas'].get(norma) or sys.exit('La norma %s no está en registro.json' % norma)
    dec = leer_json(AQUI / 'decisiones.json', {'normas': {}})['normas'].get(norma, {})
    cand = leer_json(privado() / 'candidatos' / ('%s.json' % norma))
    con = leer_json(privado() / 'contraste' / ('%s.json' % norma))
    ro = leer_json(privado() / 'ro' / ('%s.json' % norma), {'referencias': []})
    errores, pend = [], []
    if con['consulta_sha256'] != cand['consulta']['sha256']:
        errores.append('el contraste no corresponde a esta extracción (sha256 distinto): vuelve a ejecutar contrastar.py')

    # ---- texto oficial estructurado (si lo hay) ----
    orig = next((f for f in reg['fuentes'] if f['tipo'] == 'original' and f['estado'] == 'disponible'), None)
    oficial, original_pdf = {}, ''
    if orig:
        usada = next((u for u in con['fuentes_usadas'] if u['id'] == orig['id']), None)
        if orig['formato'] == 'lector':
            ruta = RAIZ / orig['ruta']; d = leer_json(ruta)
            if usada and usada['sha256'] != sha256(ruta): errores.append('%s cambió después del contraste' % orig['ruta'])
        else:
            d = leer_json(cache() / ('%s-original.json' % norma))
            if usada and usada['sha256'] != d['sha256']: errores.append('el facsímil oficial cambió después del contraste')
        oficial = {p['id']: p for p in d['partes'] if p['tipo'] == 'art'}
        original_pdf = orig.get('original_lector', '')
        if original_pdf and not (RAIZ / original_pdf).exists(): errores.append('falta %s' % original_pdf)

    # ---- referencias del Registro Oficial y su verificación ----
    verif = {}
    for r in ro['referencias']:
        verif.setdefault((r['numero'], r['fecha']), []).append(r)

    def refs_publicas(pistas, pid):
        out, vistos = [], set()
        for pi in pistas:
            acc = ', '.join(a for a in pi['acciones'])
            for r in pi['refs']:
                if r['tipo'] == 'registro_oficial':
                    cand_v = verif.get((r['numero'], r['fecha']), [])
                    v = next((x for x in cand_v if pid in x.get('partes', [])), cand_v[0] if cand_v else None)
                    tipo = (v.get('tipo_hallado') if v and v.get('tipo_hallado') is not None else tipo_edicion(r['edicion']))
                    x = {'a': acc, 't': ro_texto(tipo, r['numero'], r['fecha']), 'f': r['fecha'], 'v': v['estado'] if v else 'pend'}
                    if v and v.get('url'): x['u'] = v['url']
                elif r['tipo'] in ('sentencia', 'resolucion'):
                    x = {'a': acc, 't': ('Sentencia %s' if r['tipo'] == 'sentencia' else 'Resolución %s') % r['id'], 'v': 'pend'}
                else: continue                                   # nombres de leyes citados por la edición: no se publican
                k = (x['a'], x['t'])
                if k not in vistos: vistos.add(k); out.append(x)
        return out

    avisos = {}
    for a in cand.get('avisos', []):
        a = re.sub(r'\s*\(p\. [\d, ]+\)', '', a)              # la paginación de la edición de consulta no se publica
        m = re.match(r'^([a-z]{2,10}(?:-[\w-]+)?): (.*)$', a)
        if m: avisos.setdefault(m.group(1), []).append(m.group(2))
        else: pend.append({'tipo': 'extraccion', 'texto': a})

    # ---- partes públicas ----
    partes, resumen, por_estado = [], {}, {}
    for p in cand['partes']:
        if p['tipo'] == 'h':
            h = {k: p[k] for k in ('tipo', 'id', 'nivel', 'rotulo', 'nombre') if k in p}
            rf = refs_publicas(p.get('pistas', []), p['id'])
            if rf: h['rf'] = rf
            partes.append(h); continue
        c = con['partes'].get(p['id'], {'estado': 'sin_fuente_oficial', 'marcas': []})
        acciones = {a for pi in p.get('pistas', []) for a in pi['acciones']}
        ce = {'conforme_original': 'original', 'reformado_pendiente': 'reformado', 'nuevo_pendiente': 'agregado',
              'derogado_pendiente': 'derogado', 'sin_correspondencia': 'sin_correspondencia',
              'sin_fuente_oficial': 'sin_fuente'}.get(c['estado'])
        if c['estado'] == 'discrepancia':
            ce = 'sentencia' if ('sentencia' in c['marcas'] or acciones & CON_SENTENCIA) else 'discrepancia'
        if ce is None: errores.append('%s: estado de contraste desconocido %s' % (p['id'], c['estado'])); continue
        d_parte = dec.get('partes', {}).get(p['id'], {})
        o = oficial.get(p['id'])
        usar_oficial = o is not None and ce in ('original', 'discrepancia', 'sentencia')
        if d_parte.get('texto') in ('oficial', 'consulta'): usar_oficial = d_parte['texto'] == 'oficial' and o is not None
        fuente_txt = o if usar_oficial else p
        q = {'tipo': 'art', 'id': p['id'], 'num': p['num']}
        if fuente_txt.get('tit'): q['tit'] = fuente_txt['tit']
        q['p'] = list(fuente_txt.get('p', []))
        q['zona'] = p.get('zona', 'cuerpo')
        if p.get('et'): q['et'] = p['et']
        if o and o.get('pag') and original_pdf: q['pag'] = o['pag']
        q['ce'] = ce
        q['tx'] = 'oficial' if usar_oficial else 'consulta'
        rf = refs_publicas(p.get('pistas', []), p['id'])
        if rf: q['rf'] = rf
        if 'reforma_en_encabezado' in c.get('marcas', []): q['enc'] = 1
        dp = [m['p'] for m in p.get('marcas', []) if m['tipo'] in ('derogado', 'derogado_despues') and not usar_oficial]
        if dp: q['dp'] = dp
        av = avisos.pop(p['id'], [])
        if av: q['av'] = av
        if d_parte.get('revisado'): q['rev'] = 1
        if d_parte.get('nota'): q['nl'] = d_parte['nota']
        if not q['p'] and ce != 'derogado': errores.append('%s: sin texto' % p['id'])
        partes.append(q)
        resumen[ce] = resumen.get(ce, 0) + 1
        por_estado.setdefault(ce, []).append(p['id'])
    for pid, av in avisos.items():
        pend.append({'tipo': 'extraccion', 'parte': pid, 'texto': '; '.join(av)})

    # ---- integridad ----
    ids = [p['id'] for p in partes]
    rep = sorted({i for i in ids if ids.count(i) > 1})
    if rep: errores.append('identificadores repetidos: %s' % rep)
    hu = buscar(partes)
    if hu: errores.append('huellas editoriales en el texto: %s' % [(a, b) for a, b, _ in hu[:20]])
    num = cand['numeracion']
    if errores:
        sys.exit('No se compila %s:\n  · %s' % (norma, '\n  · '.join(errores)))

    # ---- pendientes ----
    for ce, txt in [('reformado', 'Texto reformado tomado de la fuente de consulta: cotejar cada reforma con su publicación oficial'),
                    ('agregado', 'Partes agregadas por reformas: cotejar con su publicación oficial'),
                    ('derogado', 'Partes derogadas: confirmar la derogatoria en el Registro Oficial'),
                    ('discrepancia', 'Difieren del original sin reforma conocida: se publicó el texto original; decidir en la revisión jurídica'),
                    ('sentencia', 'Afectadas por sentencias o resoluciones: se publicó el texto original; decidir en la revisión jurídica'),
                    ('sin_correspondencia', 'No están en el original y no se conoce la reforma: revisión jurídica'),
                    ('sin_fuente', 'Sin texto oficial para el cotejo literal: todo el texto queda pendiente de verificación')]:
        if por_estado.get(ce): pend.append({'tipo': 'texto', 'estado': ce, 'texto': txt, 'partes': por_estado[ce]})
    for r in ro['referencias']:
        if r['estado'] != 'ok':
            pend.append({'tipo': 'registro_oficial', 'v': r['estado'], 'partes': r['partes'],
                         'texto': '%s: %s' % (ro_texto(r.get('tipo_hallado') or r['tipo'], r['numero'], r['fecha']), r['motivo'].rstrip('.'))})
    if not ro['referencias'] and any(p.get('rf') for p in partes):
        pend.append({'tipo': 'registro_oficial', 'texto': 'Las referencias al Registro Oficial no se han verificado (verificar-ro.mjs).'})
    sin_accion = [p['id'] for p in partes if p.get('rf') and any(not x['a'] for x in p['rf'])]
    if sin_accion:
        pend.append({'tipo': 'texto', 'texto': 'Partes con referencias a ediciones, sentencias o resoluciones sin una acción de reforma '
                     'expresa: verificar si su texto cambió', 'partes': sin_accion})
    for f in reg['fuentes']:
        if f['estado'] != 'disponible':
            pend.append({'tipo': 'fuente', 'texto': '%s (%s%s): %s' % (f.get('registro', f['id']), fecha_larga(f['fecha']) if f.get('fecha') else 'sin fecha',
                         '; ' + f['estado'].replace('_', ' '), f.get('motivo', ''))})
    if reg['publicacion'].get('estado') != 'ok':
        pend.append({'tipo': 'fuente', 'texto': 'Datos de publicación por cotejar: %s, %s' % (reg['publicacion']['registro'], reg['publicacion']['fecha'])})
    corte = cand['consulta'].get('corte_declarado') or {}
    fc = corte.get('ultima_reforma')
    ver = next((n for n in leer_json(RAIZ / 'biblioteca/verificacion.json', {'normas': []})['normas'] if n['id'] == norma), None)
    if ver:
        u = ver.get('ultima_reforma_conocida') or {}
        posteriores = [(u.get('registro'), u.get('fecha'))] + [(r.get('edicion'), r.get('fecha')) for r in ver.get('reformas_posteriores_detectadas', [])]
        for e, f in posteriores:
            if f and (not fc or f > fc):
                pend.append({'tipo': 'corte', 'texto': 'La biblioteca registra una reforma posible posterior al corte de esta compilación: %s, %s. '
                             'No está incorporada; verificar.' % (e, fecha_larga(f))})
    for x in cand.get('pistas_edicion', []):
        for r in x['refs']:
            if r['tipo'] in ('sentencia', 'resolucion'):
                pend.append({'tipo': 'referencia_general', 'texto': '%s %s: citada por la fuente de consulta sin artículo asignado; verificar si afecta al texto'
                             % ('Sentencia' if r['tipo'] == 'sentencia' else 'Resolución', r['id'])})
    if num.get('faltan'): pend.append({'tipo': 'numeracion', 'texto': 'Números de artículo sin texto: %s' % num['faltan']})
    if num.get('fuera_de_orden'): pend.append({'tipo': 'numeracion', 'texto': 'Artículos fuera de orden: %s' % num['fuera_de_orden']})
    for x in con.get('oficial_no_recogido', []):
        pend.append({'tipo': 'texto', 'texto': 'Parte del original que la compilación no recoge: %s' % x})

    # ---- metadatos ----
    pub = reg['publicacion']
    publicacion = ('%s, %s' % (pub['registro'], fecha_larga(pub['fecha']))) if reg['clase'] != 'tratado' else \
                  ('%s el %s' % (pub['registro'], fecha_larga(pub['fecha'])))
    if fc:
        ed = corte.get('ultima_reforma_edicion'); nro = corte.get('ultima_reforma_registro')
        txt_corte = ('Reformas registradas hasta el %s%s' % (ro_texto(tipo_edicion(ed), nro, fc) if nro else fecha_larga(fc), '')) \
                    + ', pendientes de verificación'
    else:
        txt_corte = 'Sin reformas registradas; texto pendiente de verificación'
    base = 'biblioteca/compilaciones/%s/' % norma
    fuente = {'tipo': 'compilacion', 'editor': 'Lex Studium (compilación no oficial)',
              'documento': orig['url'] if orig else '', 'publicacion': publicacion, 'corte': txt_corte,
              'aviso_titulo': 'Compilación no oficial de Lex Studium.',
              'aviso': 'Texto reconstruido por Lex Studium y en revisión jurídica. No sustituye al Registro Oficial ni a las '
                       'publicaciones oficiales: cada artículo indica si su texto está cotejado o pendiente de verificación.',
              'original': original_pdf, 'fuentes': base + 'fuentes.json', 'informe': base + 'informe.json'}

    fuentes = {
        'norma': norma, 'titulo': reg['titulo'],
        'nota': 'Fuentes de esta compilación no oficial de Lex Studium. La fuente de consulta (una edición comercial) solo se identifica por '
                'su huella sha256: no se publica ni se reproduce ninguna de sus aportaciones editoriales.',
        'publicacion': pub,
        'fuentes_oficiales': [{k: v for k, v in f.items() if k != 'original_lector'} | (
            {'sha256': u['sha256']} if (u := next((u for u in con['fuentes_usadas'] if u['id'] == f['id']), None)) else {})
            for f in reg['fuentes']],
        'consulta': {'descripcion': 'Edición comercial de consulta (no se publica)', 'sha256': cand['consulta']['sha256'],
                     'paginas': cand['consulta']['paginas'], 'corte_declarado': {k: v for k, v in corte.items() if k != 'estado_declarado'}},
        'reformas_citadas': [{'edicion': ro_texto(r.get('tipo_hallado') or r['tipo'], r['numero'], r['fecha']), 'fecha': r['fecha'],
                              'verificacion': r['estado'], 'motivo': r['motivo'], **({'url': r['url']} if r.get('url') else {}),
                              'partes': r['partes']} for r in sorted(ro['referencias'], key=lambda r: r['fecha'] or '')],
        'comprobado_en_registro_oficial': ro.get('comprobado'),
    }
    contenido = {'partes': partes, 'fuente': dict(fuente), 'fuentes': fuentes, 'pendientes': pend}   # cambia lo pendiente → versión nueva
    h = huella(contenido)

    # ---- versiones ----
    dest = RAIZ / 'biblioteca/compilaciones' / norma
    hist = leer_json(dest / 'historial.json', {'norma': norma, 'nota': 'Cada versión de la compilación se conserva: la vigente en texto.json; '
                                               'las anteriores en v/<versión>.json. «revisado_por» lo completa la persona responsable '
                                               'de la revisión jurídica.', 'versiones': []})
    previa = hist['versiones'][-1] if hist['versiones'] else None
    if previa and previa['huella'] == h:
        print('%s · sin cambios respecto de la versión %s' % (norma, previa['version'])); return
    version = (previa['version'] + 1) if previa else 1
    cambios = {}
    if previa:
        viejo = leer_json(dest / 'texto.json')
        (dest / 'v').mkdir(parents=True, exist_ok=True)
        shutil.copyfile(dest / 'texto.json', dest / 'v' / ('%d.json' % previa['version']))
        previa['archivo'] = 'v/%d.json' % previa['version']
        A = {p['id']: p for p in viejo['partes']}; B = {p['id']: p for p in partes}
        cambios = {'agregadas': [i for i in B if i not in A], 'eliminadas': [i for i in A if i not in B],
                   'texto_modificado': [i for i in B if i in A and (A[i].get('p'), A[i].get('tit')) != (B[i].get('p'), B[i].get('tit'))],
                   'estado_modificado': [i for i in B if i in A and A[i].get('ce') != B[i].get('ce')]}
    pdf = '%s-lex-v%d.pdf' % (norma, version)
    fuente['pdf'] = base + pdf
    aprobada = bool(dec.get('aprobada'))
    texto = {'id': norma, 'titulo': reg['titulo'], 'version': version, 'fuente': fuente,
             'compilacion': {'version': version, 'fecha': fecha, 'estado_revision': 'revisada' if aprobada else 'pendiente',
                             'resumen': resumen, 'pendientes': len(pend), 'estados': ESTADOS, 'verificacion': VERIF},
             'partes': partes, 'notas_pie': {}, 'notas_anexo': {}}
    entrada = {'version': version, 'fecha': fecha, 'huella': h, 'archivo': 'texto.json', 'pdf': pdf, 'corte': txt_corte,
               'resumen': resumen, 'pendientes': len(pend), 'cambios': cambios,
               'integridad': {'huellas_editoriales': 0, 'identificadores_repetidos': 0, 'numeracion': num},
               'fuentes_sha256': {'consulta': cand['consulta']['sha256'], **{u['id']: u['sha256'] for u in con['fuentes_usadas']}},
               'estado_revision': 'revisada' if aprobada else 'pendiente', 'revisado_por': dec.get('revisado_por')}
    hist['versiones'].append(entrada)
    informe = {'norma': norma, 'titulo': reg['titulo'], 'version': version, 'fecha': fecha, 'estado_revision': entrada['estado_revision'],
               'resumen': resumen, 'integridad': entrada['integridad'], 'pendientes': pend}
    escribir_json(dest / 'texto.json', texto, compacto=True)
    escribir_json(dest / 'fuentes.json', fuentes)
    escribir_json(dest / 'historial.json', hist)
    escribir_json(dest / 'informe.json', informe)
    escribir_md(norma, reg, texto, informe, fuentes)
    print('%s · versión %d · %s · %d pendientes' % (norma, version, ', '.join('%s %d' % kv for kv in sorted(resumen.items())), len(pend)))


def escribir_md(norma, reg, texto, inf, fu):
    L = ['# %s · compilación no oficial de Lex Studium' % reg['titulo'], '',
         '> Informe generado por `scripts/compilacion/compilar.py`. Versión %d, %s. Estado de la revisión jurídica: **%s**.'
         % (inf['version'], inf['fecha'], inf['estado_revision']), '',
         '- Lector: `lector.html?n=%s&ed=lex`' % norma, '- PDF: `%s`' % texto['fuente']['pdf'],
         '- Publicación: %s' % texto['fuente']['publicacion'], '- Corte: %s' % texto['fuente']['corte'], '',
         '## Estado de las partes', '', '| Estado | Partes | Significado |', '|---|---|---|']
    for k, v in sorted(inf['resumen'].items()): L.append('| %s | %d | %s |' % (k, v, ESTADOS[k]))
    L += ['', '## Integridad', '', '- Huellas editoriales en el texto: 0', '- Identificadores repetidos: 0',
          '- Numeración: último artículo %s; faltan %s; fuera de orden %s' % (inf['integridad']['numeracion'].get('ultimo'),
          inf['integridad']['numeracion'].get('faltan') or 'ninguno', inf['integridad']['numeracion'].get('fuera_de_orden') or 'ninguno'),
          '', '## Pendiente de verificación', '']
    for x in inf['pendientes']:
        ps = x.get('partes') or ([x['parte']] if x.get('parte') else [])
        L.append('- **%s**%s: %s%s' % (x['tipo'], ' (%s)' % x['v'] if x.get('v') else '', x['texto'].rstrip('.'),
                 '. Partes: %s' % ', '.join(ps[:40]) + (' y %d más' % (len(ps) - 40) if len(ps) > 40 else '') if ps else ''))
    L += ['', '## Fuentes oficiales', '']
    for f in fu['fuentes_oficiales']:
        L.append('- %s, %s · %s%s' % (f.get('registro', f['id']), f.get('fecha', 's. f.'), f['estado'],
                 ' · %s' % f['url'] if f.get('url') else ''))
    L += ['', 'Fuente de consulta: edición comercial no publicada, sha256 `%s`.' % fu['consulta']['sha256'], '']
    ruta = RAIZ / 'docs/compilaciones' / ('%s.md' % norma)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text('\n'.join(L), encoding='utf-8')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('norma'); ap.add_argument('--fecha', default=datetime.date.today().isoformat())
    a = ap.parse_args()
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', a.fecha): sys.exit('--fecha debe ser AAAA-MM-DD')
    compilar(a.norma, a.fecha)
