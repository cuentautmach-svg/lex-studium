"""Paso 4 · Prepara el BORRADOR de la compilación de Lex Studium de una norma, en el repositorio privado.

Uso:  python3 scripts/compilacion/compilar.py <norma> [--fecha AAAA-MM-DD]
Lee   lex-studium-interno/trabajo/candidatos · contraste · ro · reformas/<norma>.json   (pasos 1 a 3)
      lex-studium-interno/datos/registro.json (fuentes oficiales) y decisiones.json (revisión editorial)
      el texto oficial estructurado: el del lector (biblioteca/textos/…) o el facsímil analizado (oficiales/)
Escribe lex-studium-interno/borradores/<norma>/
      texto.json  fuentes.json  historial.json  informe.json  informe.md  v/<n>.json (versiones anteriores)
Nada de esto pasa al repositorio público: solo publicar.py copia una versión APROBADA por la revisión editorial (persona responsable).

Modelo de verificación (modelo.py): cada artículo o disposición lleva cinco dimensiones separadas,
  texto · reformas · vigencia · derogación · jurisprudencia,
y cada referencia a una reforma su nivel de evidencia. Lo automático nunca llega a «comprobado»:
  · coincide con el original oficial       → texto «original_comprobado» (la vigencia sigue sin comprobar)
  · difiere del original sin reforma       → texto «en_conflicto»: se guardan las dos versiones en «alt» y el
                                              artículo queda SIN texto elegido hasta la revisión editorial
  · reformado o agregado                    → «reformado_coincide» solo si cada párrafo nuevo está literalmente en
                                              el texto oficial de una reforma (reformas.py); si no, «pendiente»
  · sin texto oficial                       → «pendiente»
La revisión editorial (decisiones.json, normalmente desde el panel) elige el texto de un conflicto y fija las
dimensiones «comprobadas», siempre con nombre de quien revisa y fecha.
De la edición de consulta no se guarda nada que no sea texto normativo; si aparece una huella editorial
(huellas.json) o un identificador repetido, no se escribe nada.
"""
import argparse, datetime, re, shutil, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import RAIZ, privado, cache, borradores, datos, sha256, leer_json, escribir_json
from huellas import buscar
from modelo import AVISO_BORRADOR, DIMENSIONES, EVIDENCIA, tipo_edicion, ro_texto, fecha_larga, huella

CON_SENTENCIA = {'inconstitucional', 'declarado', 'interpretado'}
DEROGA = {'derogado', 'suprimido', 'eliminado'}
EVID_RO = {'ok': 'sumario_menciona', 'ref': 'edicion_localizada', 'pend': 'no_hallada'}
FECHA = re.compile(r'\d{4}-\d{2}-\d{2}')


def diferencias(a, b, maximo=12):
    """Palabras que difieren entre dos versiones (ayuda para la revisión: no decide nada)."""
    from difflib import SequenceMatcher
    wa = ' '.join([a.get('tit', '')] + a['p']).split(); wb = ' '.join([b.get('tit', '')] + b['p']).split()
    out = []
    for op, i1, i2, j1, j2 in SequenceMatcher(None, wa, wb, autojunk=False).get_opcodes():
        if op != 'equal': out.append({'oficial': ' '.join(wa[i1:i2])[:200], 'consulta': ' '.join(wb[j1:j2])[:200]})
    return out[:maximo] + ([{'oficial': '…', 'consulta': '… y %d diferencias más' % (len(out) - maximo)}] if len(out) > maximo else [])


def decisiones_de(norma):
    dec = leer_json(datos('decisiones.json'), {'normas': {}})['normas'].get(norma, {})
    errores = []
    for pid, d in dec.get('partes', {}).items():
        if not d.get('revisado_por') or not FECHA.fullmatch(d.get('fecha') or ''):
            errores.append('decisión de %s sin «revisado_por» y «fecha»' % pid)
        if d.get('texto') not in (None, 'oficial', 'consulta', 'revisado'):
            errores.append('decisión de %s: «texto» debe ser oficial, consulta o revisado' % pid)
        if d.get('texto') == 'revisado' and not (isinstance(d.get('p'), list) and d['p'] and all(isinstance(x, str) and x.strip() for x in d['p'])
                                                 and d.get('fuente')):
            errores.append('decisión de %s: un texto «revisado» necesita sus párrafos («p») y la «fuente» con la que se comprobó' % pid)
        for dim, v in (d.get('dimensiones') or {}).items():
            if dim not in DIMENSIONES or v not in DIMENSIONES[dim]:
                errores.append('decisión de %s: %s=%s no es un valor válido' % (pid, dim, v))
    return dec, errores


def compilar(norma, fecha):
    reg = leer_json(datos('registro.json'))['normas'].get(norma) or sys.exit('La norma %s no está en registro.json' % norma)
    dec, errores = decisiones_de(norma)
    cand = leer_json(privado() / 'candidatos' / ('%s.json' % norma))
    con = leer_json(privado() / 'contraste' / ('%s.json' % norma))
    ro = leer_json(privado() / 'ro' / ('%s.json' % norma), {'referencias': []})
    rcot = leer_json(privado() / 'reformas' / ('%s.json' % norma), {'partes': {}, 'fuentes_usadas': []})
    pend = []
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
        if original_pdf and not (RAIZ / original_pdf).exists(): original_pdf = ''
    textos_reforma = {f['id'] for f in reg['fuentes'] if f['tipo'] == 'reforma' and f['estado'] == 'disponible'}

    # ---- referencias del Registro Oficial, con su nivel de evidencia ----
    verif = {}
    for r in ro['referencias']:
        verif.setdefault((r['numero'], r['fecha']), []).append(r)
    fuente_de_ro = {(f.get('numero'), f.get('fecha')): f['id'] for f in reg['fuentes'] if f['tipo'] == 'reforma'}

    def refs(pistas, pid, cotejadas):
        out, vistos = [], set()
        for pi in pistas:
            acc = ', '.join(pi['acciones'])
            for r in pi['refs']:
                if r['tipo'] == 'registro_oficial':
                    cv = verif.get((r['numero'], r['fecha']), [])
                    v = next((x for x in cv if pid in x.get('partes', [])), cv[0] if cv else None)
                    tipo = v['tipo_hallado'] if v and v.get('tipo_hallado') is not None else tipo_edicion(r['edicion'])
                    e = EVID_RO[v['estado']] if v else 'no_hallada'
                    fid = fuente_de_ro.get((r['numero'], r['fecha']))
                    if fid in textos_reforma: e = 'cotejada' if fid in cotejadas else 'texto_obtenido'
                    x = {'a': acc, 't': ro_texto(tipo, r['numero'], r['fecha']), 'f': r['fecha'], 'e': e}
                    if v and v.get('url'): x['u'] = v['url']
                elif r['tipo'] in ('sentencia', 'resolucion'):
                    x = {'a': acc, 't': ('Sentencia %s' if r['tipo'] == 'sentencia' else 'Resolución %s') % r['id'], 'e': 'sin_verificar'}
                else: continue                                   # nombres de leyes citados por la edición: no se guardan
                k = (x['a'], x['t'])
                if k not in vistos: vistos.add(k); out.append(x)
        return out

    avisos = {}
    for a in cand.get('avisos', []):
        a = re.sub(r'\s*\(p\. [\d, ]+\)', '', a)              # la paginación de la edición de consulta no se guarda
        m = re.match(r'^([a-z]{2,10}(?:-[\w-]+)?): (.*)$', a)
        if m: avisos.setdefault(m.group(1), []).append(m.group(2))
        else: pend.append({'tipo': 'extraccion', 'texto': a})

    # ---- partes ----
    partes, por, usadas = [], {dim: {} for dim in DIMENSIONES}, set()
    for p in cand['partes']:
        if p['tipo'] == 'h':
            h = {k: p[k] for k in ('tipo', 'id', 'nivel', 'rotulo', 'nombre') if k in p}
            rf = refs(p.get('pistas', []), p['id'], set())
            if rf: h['rf'] = rf
            partes.append(h); continue
        pid = p['id']
        c = con['partes'].get(pid, {'estado': 'sin_fuente_oficial', 'marcas': [], 'parrafos': []})
        acciones = {a for pi in p.get('pistas', []) for a in pi['acciones']}
        rc = rcot['partes'].get(pid, {})
        rf = refs(p.get('pistas', []), pid, set(rc.get('fuentes', [])) if rc.get('coincide') else set())
        for f in reg['fuentes']:                        # reformas y enmiendas registradas para esta parte con datos oficiales
            if f['tipo'] == 'reforma' and pid in f.get('partes', []):
                rf.append({'a': f.get('accion', 'reformado'), 't': f.get('titulo_corto') or f.get('registro', f['id']), 'f': f.get('fecha'),
                           'e': 'texto_obtenido' if f['estado'] == 'disponible' else 'edicion_localizada', **({'u': f['url']} if f.get('url') else {})})
        o = oficial.get(pid)
        est = c['estado']
        con_reforma = bool(acciones - CON_SENTENCIA) or any('f' in x for x in rf) or bool({'con_reforma', 'reforma_sin_cambio'} & set(c['marcas'])) \
            or bool(rc.get('instrucciones'))
        # texto: lo automático nunca resuelve un conflicto
        alt = None
        if est == 'conforme_original' and o is None:     # hallado en el texto oficial continuo, sin la parte estructurada
            texto, tx = 'pendiente', 'consulta'
            avisos.setdefault(pid, []).append('sus párrafos están literalmente en el texto oficial, pero el análisis del facsímil no '
                                              'separa esta parte: confirmar en la revisión editorial')
        elif est == 'conforme_original': texto, tx = 'original_comprobado', 'oficial'
        elif est in ('reformado_pendiente', 'nuevo_pendiente'):
            texto, tx = ('reformado_coincide' if rc.get('coincide') else 'pendiente'), 'consulta'
        elif est == 'discrepancia' and o is not None:
            texto, tx, alt = 'en_conflicto', None, {'oficial': {'tit': o.get('tit', ''), 'p': list(o.get('p', [])),
                                                                 **({'pagina_oficial': o['pag']} if o.get('pag') else {})},
                                                    'consulta': {'tit': p.get('tit', ''), 'p': list(p.get('p', []))}}
            alt['diferencias'] = diferencias(alt['oficial'], alt['consulta'])
        elif est in ('derogado_pendiente', 'sin_correspondencia', 'sin_fuente_oficial', 'discrepancia'):
            texto, tx = 'pendiente', 'consulta'
        else:
            errores.append('%s: estado de contraste desconocido %s' % (pid, est)); continue
        dim = {'texto': texto,
               'reformas': ('coinciden_fuentes' if rc.get('coincide') else 'por_cotejar') if con_reforma else 'sin_reformas_registradas',
               'vigencia': 'no_comprobada',
               'derogacion': 'posible' if (est == 'derogado_pendiente' or acciones & DEROGA or
                                           any(m['tipo'] in ('derogado', 'derogado_despues') for m in p.get('marcas', []))) else 'sin_indicios',
               'jurisprudencia': 'posible_afectacion' if ('sentencia' in c['marcas'] or acciones & CON_SENTENCIA or
                                                          any(x['e'] == 'sin_verificar' for x in rf)) else 'sin_indicios'}
        # revisión editorial (decisiones.json)
        dp = dec.get('partes', {}).get(pid)
        if dp:
            if dp.get('texto') == 'oficial' and o is None: errores.append('%s: la decisión elige el texto oficial y no hay texto oficial' % pid)
            elif dp.get('texto'):
                tx, alt = dp['texto'], None
                if texto == 'en_conflicto' or tx == 'revisado': dim['texto'] = 'original_comprobado' if tx == 'oficial' else 'pendiente'
            for k, v in (dp.get('dimensiones') or {}).items(): dim[k] = v
            if dim['texto'] == 'en_conflicto' and alt is None: errores.append('%s: «en_conflicto» necesita las dos versiones' % pid)
            if dim['texto'] == 'original_comprobado' and tx != 'oficial': errores.append('%s: «original_comprobado» solo con el texto oficial' % pid)
            usadas.add(pid)
        fuente_txt = o if tx == 'oficial' else {'tit': dp.get('tit', ''), 'p': dp['p']} if tx == 'revisado' else p
        q = {'tipo': 'art', 'id': pid, 'num': p['num']}
        if tx and fuente_txt.get('tit'): q['tit'] = fuente_txt['tit']
        q['p'] = list(fuente_txt.get('p', [])) if tx else []
        q['zona'] = p.get('zona', 'cuerpo')
        if p.get('et'): q['et'] = p['et']
        if o and o.get('pag') and original_pdf: q['pag'] = o['pag']
        q['d'] = dim
        if tx: q['tx'] = tx
        if alt: q['alt'] = alt
        if rf: q['rf'] = rf
        if rc.get('instrucciones'):                      # instrucciones oficiales de reforma (solo en el borrador, para la revisión)
            q['ri'] = [{k: i[k] for k in ('reforma', 'articulo', 'texto', 'citas', 'citas_presentes')} for i in rc['instrucciones']]
        if 'reforma_en_encabezado' in c.get('marcas', []): q['enc'] = 1
        dpi = [m['p'] for m in p.get('marcas', []) if m['tipo'] in ('derogado', 'derogado_despues')] if tx == 'consulta' else []
        if dpi: q['dp'] = dpi
        av = avisos.pop(pid, [])
        if av: q['av'] = av
        if dp:
            q['rev'] = {'por': dp['revisado_por'], 'fecha': dp['fecha'], **({'fuente': dp['fuente']} if dp.get('fuente') else {})}
            if dp.get('nota'): q['nl'] = dp['nota']
        if not q['p'] and not alt and dim['derogacion'] == 'sin_indicios': errores.append('%s: sin texto' % pid)
        partes.append(q)
        for k, v in dim.items(): por[k].setdefault(v, []).append(pid)
    for pid, av in avisos.items():
        pend.append({'tipo': 'extraccion', 'parte': pid, 'texto': '; '.join(av)})
    for pid in sorted(set(dec.get('partes', {})) - usadas):
        pend.append({'tipo': 'decision', 'parte': pid, 'texto': 'Hay una decisión de revisión para una parte que ya no existe'})
    if por['vigencia'].get('comprobada') and not FECHA.fullmatch(dec.get('vigencia_corte') or ''):
        errores.append('hay vigencia comprobada sin «vigencia_corte» (AAAA-MM-DD) en la decisión de la norma')

    # ---- integridad ----
    ids = [p['id'] for p in partes]
    rep = sorted({i for i in ids if ids.count(i) > 1})
    if rep: errores.append('identificadores repetidos: %s' % rep)
    alts = [{'id': p['id'], **p['alt'][k]} for p in partes if p.get('alt') for k in ('oficial', 'consulta')]
    hu = buscar(partes + alts)
    if hu: errores.append('huellas editoriales en el texto: %s' % [(a, b) for a, b, _ in hu[:20]])
    num = cand['numeracion']
    if errores:
        sys.exit('No se compila %s:\n  · %s' % (norma, '\n  · '.join(errores)))

    # ---- pendientes, por dimensión ----
    for dimn, valor, txt in [
            ('texto', 'en_conflicto', 'Difieren del original oficial sin reforma conocida: no se eligió ningún texto; decidir en la revisión editorial'),
            ('texto', 'pendiente', 'Texto sin cotejo literal con una publicación oficial'),
            ('texto', 'reformado_coincide', 'Coinciden con el texto oficial de sus reformas: confirmar en la revisión editorial'),
            ('reformas', 'por_cotejar', 'Reformas registradas sin cotejar con su publicación oficial'),
            ('reformas_original', None, 'Una reforma oficial nombra estas partes, pero su texto coincide con el original: comprobar si la reforma se aplicó'),
            ('derogacion', 'posible', 'Posible derogación: comprobar con el texto oficial derogatorio'),
            ('jurisprudencia', 'posible_afectacion', 'Posible afectación por sentencias o resoluciones: comprobar'),
            ('vigencia', 'no_comprobada', 'Vigencia no comprobada')]:
        if dimn == 'reformas_original':
            ps = [p['id'] for p in partes if p.get('ri') and (p.get('d') or {}).get('texto') == 'original_comprobado']
            if ps: pend.append({'tipo': 'reformas', 'estado': 'por_cotejar', 'texto': txt, 'partes': ps})
        elif por[dimn].get(valor): pend.append({'tipo': dimn, 'estado': valor, 'texto': txt, 'partes': por[dimn][valor]})
    for r in ro['referencias']:
        if r['estado'] != 'ok':
            pend.append({'tipo': 'registro_oficial', 'evidencia': EVID_RO[r['estado']], 'partes': r['partes'],
                         'texto': '%s: %s' % (ro_texto(r.get('tipo_hallado') or r['tipo'], r['numero'], r['fecha']), r['motivo'].rstrip('.'))})
    if not ro['referencias'] and any(p.get('rf') for p in partes):
        pend.append({'tipo': 'registro_oficial', 'texto': 'Las referencias al Registro Oficial no se han buscado (verificar-ro.mjs).'})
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
        for e, f in [(u.get('registro'), u.get('fecha'))] + [(r.get('edicion'), r.get('fecha')) for r in ver.get('reformas_posteriores_detectadas', [])]:
            if f and (not fc or f > fc):
                pend.append({'tipo': 'corte', 'texto': 'La biblioteca registra una posible reforma posterior al corte de la fuente de consulta: %s, %s. '
                             'No está incorporada; verificar.' % (e, fecha_larga(f))})
    for x in cand.get('pistas_edicion', []):
        for r in x['refs']:
            if r['tipo'] in ('sentencia', 'resolucion'):
                pend.append({'tipo': 'jurisprudencia', 'texto': '%s %s: citada sin artículo asignado; verificar si afecta al texto'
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
        nro = corte.get('ultima_reforma_registro')
        txt_corte = 'Reformas registradas por la fuente de consulta hasta el %s; ninguna se da por comprobada' % (
            ro_texto(tipo_edicion(corte.get('ultima_reforma_edicion')), nro, fc) if nro else fecha_larga(fc))
    else:
        txt_corte = 'Sin reformas registradas en las fuentes consultadas; vigencia no comprobada'
    base = 'biblioteca/compilaciones/%s/' % norma
    fuente = {'tipo': 'compilacion', 'editor': 'Lex Studium (compilación no oficial)',
              'documento': orig['url'] if orig else '', 'publicacion': publicacion, 'corte': txt_corte,
              'aviso_titulo': AVISO_BORRADOR,
              'aviso': 'Borrador interno de Lex Studium para la revisión editorial. No sustituye al Registro Oficial ni a las '
                       'publicaciones oficiales. Cada artículo indica por separado la autenticidad de su texto, sus reformas, su '
                       'vigencia, posibles derogaciones y posibles afectaciones por jurisprudencia.',
              'original': original_pdf, 'fuentes': base + 'fuentes.json', 'informe': base + 'informe.json'}
    fuentes = {
        'norma': norma, 'titulo': reg['titulo'],
        'nota': 'Fuentes de esta compilación no oficial de Lex Studium. La fuente de consulta (una edición comercial) solo se identifica por '
                'su huella sha256: no se publica ni se reproduce ninguna de sus aportaciones editoriales.',
        'publicacion': pub,
        'fuentes_oficiales': [{k: v for k, v in f.items() if k != 'original_lector'} | (
            {'sha256': u['sha256']} if (u := next((u for u in con['fuentes_usadas'] + rcot['fuentes_usadas'] if u['id'] == f['id']), None)) else {})
            for f in reg['fuentes']],
        'consulta': {'descripcion': 'Edición comercial de consulta (no se publica)', 'sha256': cand['consulta']['sha256'],
                     'paginas': cand['consulta']['paginas'], 'corte_declarado': {k: v for k, v in corte.items() if k != 'estado_declarado'}},
        'reformas_citadas': [{'edicion': ro_texto(r.get('tipo_hallado') or r['tipo'], r['numero'], r['fecha']), 'fecha': r['fecha'],
                              'evidencia': EVID_RO[r['estado']], 'motivo': r['motivo'], **({'url': r['url']} if r.get('url') else {}),
                              'partes': r['partes']} for r in sorted(ro['referencias'], key=lambda r: r['fecha'] or '')],
        'busqueda_registro_oficial': ro.get('comprobado'),
        'evidencia': EVIDENCIA,
    }
    resumen = {k: {v: len(x) for v, x in sorted(vs.items())} for k, vs in por.items()}
    h = huella({'partes': partes, 'fuente': fuente, 'fuentes': fuentes, 'pendientes': pend})

    # ---- versiones ----
    dest = borradores() / norma
    hist = leer_json(dest / 'historial.json', {'norma': norma, 'versiones': []})
    hist['nota'] = ('Cada versión del borrador se conserva: la última en texto.json; las anteriores en v/<versión>.json. '
                    'La aprobación editorial de la persona responsable (nivel A) se registra en datos/decisiones.json (revisado_por, aprobado_el, versión y huella); no equivale a una revisión jurídica profesional.')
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
                   'estado_modificado': [i for i in B if i in A and (A[i].get('d') or A[i].get('ce')) != B[i].get('d')]}
    pdf = '%s-lex-v%d.pdf' % (norma, version)
    fuente['pdf'] = base + pdf
    texto = {'id': norma, 'titulo': reg['titulo'], 'version': version, 'fuente': fuente,
             'compilacion': {'version': version, 'fecha': fecha, 'huella': h, 'estado_revision': 'borrador', 'borrador': AVISO_BORRADOR,
                             'resumen': resumen, 'pendientes': len(pend), 'dimensiones': DIMENSIONES, 'evidencia': EVIDENCIA,
                             **({'vigencia_corte': dec['vigencia_corte']} if dec.get('vigencia_corte') else {})},
             'partes': partes, 'notas_pie': {}, 'notas_anexo': {}}
    integ = {'huellas_editoriales': 0, 'identificadores_repetidos': 0, 'numeracion': num}
    entrada = {'version': version, 'fecha': fecha, 'huella': h, 'archivo': 'texto.json', 'pdf': pdf, 'corte': txt_corte,
               'resumen': resumen, 'pendientes': len(pend), 'cambios': cambios, 'integridad': integ,
               'fuentes_sha256': {'consulta': cand['consulta']['sha256'], **{u['id']: u['sha256'] for u in con['fuentes_usadas'] + rcot['fuentes_usadas']}},
               'estado_revision': 'borrador'}
    hist['versiones'].append(entrada)
    informe = {'norma': norma, 'titulo': reg['titulo'], 'version': version, 'fecha': fecha, 'huella': h, 'estado_revision': 'borrador',
               'aviso': AVISO_BORRADOR, 'resumen': resumen, 'integridad': integ, 'pendientes': pend}
    escribir_json(dest / 'texto.json', texto, compacto=True)
    escribir_json(dest / 'fuentes.json', fuentes)
    escribir_json(dest / 'historial.json', hist)
    escribir_json(dest / 'informe.json', informe)
    escribir_md(dest / 'informe.md', norma, reg, texto, informe, fuentes)
    print('%s · borrador v%d · texto: %s · %d pendientes' % (norma, version, ', '.join('%s %d' % kv for kv in resumen['texto'].items()), len(pend)))


def escribir_md(ruta, norma, reg, texto, inf, fu):
    L = ['# %s · borrador de compilación de Lex Studium' % reg['titulo'], '', '**%s**' % AVISO_BORRADOR, '',
         '> Generado por `scripts/compilacion/compilar.py`. Versión %d, %s. Huella `%s`. Estado de la revisión editorial: **%s**.'
         % (inf['version'], inf['fecha'], inf['huella'][:16], inf['estado_revision']), '',
         '- PDF del borrador: `%s`' % texto['fuente']['pdf'].rsplit('/', 1)[-1],
         '- Publicación: %s' % texto['fuente']['publicacion'], '- Corte: %s' % texto['fuente']['corte'], '',
         '## Estado de las partes, por dimensión', '']
    for dim, vs in inf['resumen'].items():
        L += ['### %s' % dim.capitalize(), '', '| Valor | Partes | Significado |', '|---|---|---|']
        for v, n in vs.items(): L.append('| %s | %d | %s |' % (v, n, DIMENSIONES[dim].get(v, v)))
        L.append('')
    L += ['## Integridad', '', '- Huellas editoriales en el texto: 0', '- Identificadores repetidos: 0',
          '- Numeración: último artículo %s; faltan %s; fuera de orden %s' % (inf['integridad']['numeracion'].get('ultimo'),
          inf['integridad']['numeracion'].get('faltan') or 'ninguno', inf['integridad']['numeracion'].get('fuera_de_orden') or 'ninguno'),
          '', '## Pendiente de verificación', '']
    for x in inf['pendientes']:
        ps = x.get('partes') or ([x['parte']] if x.get('parte') else [])
        etq = x.get('estado') or x.get('evidencia')
        L.append('- **%s**%s: %s%s' % (x['tipo'], ' (%s)' % etq if etq else '', x['texto'].rstrip('.'),
                 '. Partes: %s' % ', '.join(ps[:40]) + (' y %d más' % (len(ps) - 40) if len(ps) > 40 else '') if ps else ''))
    L += ['', '## Fuentes oficiales', '']
    for f in fu['fuentes_oficiales']:
        L.append('- %s, %s · %s%s%s' % (f.get('registro', f['id']), f.get('fecha', 's. f.'), f['estado'],
                 ' · %s' % f['url'] if f.get('url') else '', ' · sha256 `%s`' % f['sha256'][:16] if f.get('sha256') else ''))
    L += ['', 'Fuente de consulta: edición comercial no publicada, sha256 `%s`.' % fu['consulta']['sha256'], '']
    Path(ruta).write_text('\n'.join(L), encoding='utf-8')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('norma'); ap.add_argument('--fecha', default=datetime.date.today().isoformat())
    a = ap.parse_args()
    if not FECHA.fullmatch(a.fecha): sys.exit('--fecha debe ser AAAA-MM-DD')
    compilar(a.norma, a.fecha)
