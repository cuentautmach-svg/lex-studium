"""Paso previo a aplicar.py para normas con muchas leyes reformatorias (COIP, COGEP, Código Civil…).

Uso:  python3 scripts/compilacion/reformar.py <norma>

Lee   lex-studium-interno/trabajo/reformas-auto/<norma>-leyes.json   la norma (nombre, expresión para reconocerla), su
                                                                     publicación original y la lista de leyes reformatorias
                                                                     (archivo oficial, edición, fecha, páginas opcionales)
      el texto estructurado de la publicación original (biblioteca/textos/<norma>.json)
Hace  1. lee cada ley (capa de texto; si está escaneada, el OCR ya guardado en lex-studium-interno/ocr/resultados);
      2. la corta en instrucciones y las convierte en operaciones (instrucciones.py), y descarta las de otras normas;
      3. las aplica en orden cronológico sobre la publicación original;
      4. traduce cada cambio a las operaciones de aplicar.py (sustituir_articulo, sustituir_parrafos, agregar_parrafos,
         suprimir_parrafos, agregar_parte, derogar_articulo), con el texto oficial que cada una debe hallar en su fuente.
Escribe  lex-studium-interno/trabajo/operaciones/<norma>.json  (lo que lee aplicar.py; se regenera entero)
         lex-studium-interno/trabajo/reformas-auto/<norma>-registro.json  cada instrucción, cómo se interpretó y su resultado
Lo que no se pudo interpretar o aplicar NO se adivina: queda en el registro y en los pendientes del informe.
Las decisiones humanas (trabajo/reformas-auto/<norma>-decisiones.json) se aplican tal como están escritas.
"""
import argparse, copy, difflib, json, re, subprocess, sys
from collections import Counter
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import RAIZ, privado, sha256, leer_json, escribir_json
from cotejo import flujo_pdf, flujo_ocr
import instrucciones as I

INTERNO = privado().parent
CAB_NORMA = re.compile(r'(?:reform\w*\s+(?:al|a\s+la|a\s+los|del|de\s+la|de\s+los|en\s+el|en\s+la)\s+|(?-i:(?<=\s)(?:AL|A\s+LA|A\s+LOS)\s+(?=(?:C[OÓ]DIGO|LEY)\s+[A-ZÁÉÍÓÚÑ]{3,}\b))|DISPOSICI[OÓ]N(?:ES)?\s+REFORMATORIAS?\s+(?:(?:AL|A\s+LA|DEL|DE\s+LA)\s+)?(?=(?:C[OÓ]DIGO|LEY)\b))'
                       r'((?:c[oó]digo|ley)\b[^\.:;]{3,140}?)'
                       r'(?=\s+(?:Art[ií]culo|Art\.|CAP[IÍ]TULO|SECCI[OÓ]N|Disposici|PRIMER[OA]|[ÚU]NIC[OA]|SEGUND[OA])|\s*[\.:;])', re.I)


def paginas(pdf):
    out = subprocess.run(['pdfinfo', str(pdf)], capture_output=True, text=True).stdout
    m = re.search(r'Pages:\s+(\d+)', out)
    return int(m.group(1)) if m else 1


def limpiar(T):
    """Quita pies de página que el limpiador no detecta como repetidos («Página 22 de 47»)."""
    return re.sub(r'\s*\bP[aá]gina\s+\d{1,3}\s+de\s+\d{1,3}\b\s*', ' ', T)


def leer_ley(ley):
    ruta = INTERNO / 'oficiales' / ley['archivo']
    if ley.get('ocr_sha256'):           # el PDF no se conserva en el repositorio (solo su capa de texto vacía); se usa su OCR
        res = leer_json(INTERNO / 'ocr' / 'resultados' / ('%s.json' % ley['ocr_sha256']))
        return limpiar(flujo_ocr(res, ley.get('paginas'), extremos=True, parrafos=True).T), 'ocr', ley.get('paginas') or [1, len(res['paginas'])]
    if ley.get('preferir_ocr'):         # capa de texto dañada (texto duplicado o fragmentado): se usa el OCR si existe
        ocr = INTERNO / 'ocr' / 'resultados' / ('%s.json' % sha256(ruta))
        if ocr.exists():
            res = leer_json(ocr); pags = ley.get('paginas')
            return limpiar(flujo_ocr(res, pags, extremos=True, parrafos=True).T), 'ocr', pags or [1, len(res['paginas'])]
    if ruta.suffix == '.txt':
        T = ruta.read_text(encoding='utf-8'); return T, 'capa_de_texto', None
    pags = ley.get('paginas')
    F = flujo_pdf(ruta, pags, extremos=True, marca=True, parrafos=True)
    txt = subprocess.run(['pdftotext', '-enc', 'UTF-8', str(ruta), '-'], capture_output=True, text=True, errors='replace').stdout.split('\f')[:-1]
    sel = txt[pags[0] - 1:pags[-1]] if pags else txt
    # capa de texto utilizable si al menos el 85 % de las páginas tiene texto (las demás suelen ser firmas o portadas)
    if sel and sum(len(re.sub(r'\s', '', x)) > 800 for x in sel) >= 0.6 * len(sel):
        return limpiar(F.T), 'capa_de_texto', pags or [1, len(txt)]
    ocr = INTERNO / 'ocr' / 'resultados' / ('%s.json' % sha256(ruta))
    if ocr.exists():
        res = leer_json(ocr); return limpiar(flujo_ocr(res, pags, extremos=True, parrafos=True).T), 'ocr', pags or [1, len(res['paginas'])]
    return None, 'sin_texto', None


def contexto(T, nombre_rx):
    """Para cada posición del texto, la norma de la sección en curso (encabezados «REFORMAS AL CÓDIGO…»)."""
    cabs = [(m.start(), bool(re.search(nombre_rx, I.llano(m.group(1))))) for m in CAB_NORMA.finditer(T)]
    return lambda pos: next((ok for p, ok in reversed(cabs) if p < pos), None)


SUELTA = re.compile(r'(?<=[”"\.?:A-ZÁÉÍÓÚ])\s+(?=(?:Agr[eé]gue|A[nñ]ádase|Sustit[uú]y|Incorp[oó]r|Der[oó]gue|Supr[ií]ma|Elim[ií]ne|'
                    r'En\s+el\s+art[ií]culo|En\s+los\s+art[ií]culos))')


def unidades_sueltas(T):
    """Instrucciones sin numerar (anexos de una consulta popular): una unidad por oración que empieza con un verbo de reforma."""
    cortes = [m.end() for m in SUELTA.finditer(T)]
    ini = [0] + cortes
    return [('s%d' % (k + 1), a, T[a:(ini[k + 1] if k + 1 < len(ini) else len(T))].strip()) for k, a in enumerate(ini)]


def unidades_pos(T):
    ms = list(I.HEAD.finditer(T))
    return [((m.group(1) or m.group(2) or 'n' + m.group(3)).strip(), m.start(), T[m.end():ms[i + 1].start() if i + 1 < len(ms) else len(T)].strip())
            for i, m in enumerate(ms)]


def cambios(antes, despues):
    """Bloques distintos entre dos listas de párrafos, de atrás hacia adelante (los índices siguen valiendo al aplicarlos)."""
    sm = difflib.SequenceMatcher(None, antes, despues, autojunk=False)
    return [(i1, i2, despues[j1:j2]) for tag, i1, i2, j1, j2 in reversed(sm.get_opcodes()) if tag != 'equal']


def partir_numerales(texto):
    """Separa en párrafos los numerales consecutivos que vienen en el mismo renglón («…juicio. 3. El Consejo…»)."""
    out, ult = [], None
    for par in texto.split('\n'):
        m0 = re.match(r'(\d{1,2})\.', par)
        if m0: ult = int(m0.group(1))
        elif re.match(r'(Art\.|Artículo)\s', par): ult = None
        trozos, ini = [], 0
        for m in re.finditer(r'(?<=[.;:])\s+(?=(\d{1,2})\.-?\s+[A-ZÁÉÍÓÚÑ])', par):
            n = int(m.group(1))
            if (ult is None and n == 1) or (ult is not None and n == ult + 1):
                trozos.append(par[ini:m.start()]); ini = m.end(); ult = n
        out += trozos + [par[ini:]]
    return '\n'.join(x.strip() for x in out if x.strip())


ROTULO = re.compile(r'^(LIBRO|T[IÍ]TULO|CAP[IÍ]TULO|SECCI[OÓ]N|P[AÁ]R[AÁ]GRAFO)\s+([A-ZÁÉÍÓÚÑ]+|[IVXL]+)$', re.I)
NIVEL_ROTULO = {'libro': (1, 'Libro'), 'titulo': (2, 'Título'), 'capitulo': (3, 'Capítulo'), 'seccion': (4, 'Sección'), 'paragrafo': (5, 'Parágrafo')}


def encabezados_en_texto(partes):
    """Encabezados de la estructura que la extracción de la base dejó como dos últimos párrafos de un artículo del cuerpo
    («CAPITULO OCTAVO» / «INFRACCIONES DE TRÁNSITO»). Solo en la zona del cuerpo: en las disposiciones, un encabezado
    puede ser parte del texto que se cita para reformar otra ley."""
    for p in partes:
        if p['tipo'] != 'art' or p.get('zona') != 'cuerpo' or len(p['p']) < 3: continue
        m = ROTULO.match(p['p'][-2].strip())
        nombre = p['p'][-1].strip()
        if m and len(nombre) < 160 and not ROTULO.match(nombre) and not re.match(r'\d', nombre):
            nivel, rot = NIVEL_ROTULO[I.llano(m.group(1)).lower()]
            yield p, len(p['p']) - 2, {'nivel': nivel, 'rotulo': '%s %s' % (rot, m.group(2).lower()), 'nombre': nombre}


def principal(norma):
    cfg = leer_json(INTERNO / 'trabajo' / 'reformas-auto' / ('%s-leyes.json' % norma))
    dec = leer_json(INTERNO / 'trabajo' / 'reformas-auto' / ('%s-decisiones.json' % norma), {'operaciones': []})
    base_doc = leer_json(RAIZ / cfg['base']['ruta'])
    partes = copy.deepcopy(base_doc['partes'])
    M = I.Motor(partes)
    zona = {p['id']: p.get('zona') for p in partes}
    eventos, ops_ap, registro = [], [], []
    manuales = {}
    for o in dec['operaciones']:
        if o.get('accion') not in ('espaciado_de_base', 'union_de_base', 'guion_de_base', 'nota_editorial'):
            manuales.setdefault((o['ley'], o['etiqueta']), []).append(o)
    estructura = []
    for p, i0, h in list(encabezados_en_texto(partes)):
        nid = 'h-b-' + p['id'][4:]
        sale = p['p'][i0:]; del p['p'][i0:]
        partes.insert(partes.index(p) + 1, {'tipo': 'h', 'id': nid, **h})
        nota = ('En la publicación original, «%s» es el encabezado que sigue a este artículo; la extracción de la base lo había '
                'dejado como párrafos del artículo y se restituye como encabezado.' % ' / '.join(sale))
        ops_ap.append({'evento': 'base', 'parte': p['id'], 'accion': 'encabezado_de_base', 'desde_parrafo': i0, 'parrafos': sale,
                       'nuevo_id': nid, 'encabezado': h, 'texto': [], 'nota': nota, 'instruccion': ''})
        estructura.append({'parte': p['id'], 'encabezado': nid, 'parrafos': sale})
    # espacios perdidos en la capa de texto de la publicación original (decisión documental cotejada con la imagen)
    for o in [o for o in dec['operaciones'] if o.get('accion') == 'espaciado_de_base']:
        p = next(q for q in partes if q.get('tipo') == 'art' and q['num'] == o['articulo'])
        ii = [i for i, x in enumerate(p['p']) if o['buscar'] in x]
        if len(ii) != 1 or p['p'][ii[0]].count(o['buscar']) != 1 or o['buscar'].replace(' ', '') != o['poner'].replace(' ', ''):
            raise SystemExit('espaciado_de_base: «%s» no es único en el artículo %s o la corrección cambia el texto' % (o['buscar'], o['articulo']))
        p['p'][ii[0]] = p['p'][ii[0]].replace(o['buscar'], o['poner'])
        ops_ap.append({'evento': 'base', 'parte': p['id'], 'accion': 'espaciado_de_base', 'parrafo': ii[0], 'buscar': o['buscar'],
                       'poner': o['poner'], 'texto': [], 'instruccion': '', 'nota': o['nota']})
        estructura.append({'parte': p['id'], 'espaciado': [o['buscar'], o['poner']], 'evidencia': o.get('evidencia')})
    # párrafo partido o palabra cortada a fin de línea en la capa de texto de la publicación original (decisión documental
    # cotejada con la imagen): se unen los dos párrafos o se retira el guion de corte; ninguna letra cambia
    for o in [o for o in dec['operaciones'] if o.get('accion') in ('union_de_base', 'guion_de_base')]:
        p = next((q for q in partes if q['id'] == o['parte']), None)
        if p is None: raise SystemExit('%s: no existe la parte %s' % (o['accion'], o['parte']))
        if o['accion'] == 'union_de_base':
            ii = [i for i in range(len(p['p']) - 1) if p['p'][i].endswith(o['primero']) and p['p'][i + 1].startswith(o['segundo'])]
            if len(ii) != 1: raise SystemExit('union_de_base: «%s» / «%s» no aparece una sola vez en %s' % (o['primero'], o['segundo'], p['id']))
            i = ii[0]; p['p'][i:i + 2] = [p['p'][i] + ' ' + p['p'][i + 1]]
            ops_ap.append({'evento': 'base', 'parte': p['id'], 'accion': 'union_de_base', 'parrafo': i, 'primero': o['primero'],
                           'segundo': o['segundo'], 'texto': [], 'instruccion': '', 'nota': o['nota']})
            estructura.append({'parte': p['id'], 'union': [o['primero'], o['segundo']], 'evidencia': o.get('evidencia')})
        else:
            b, q = o['buscar'], o['poner']
            ii = [i for i, x in enumerate(p['p']) if b in x]
            if (len(ii) != 1 or p['p'][ii[0]].count(b) != 1 or b.count('- ') != 1 or b.replace('- ', '') != q
                    or not re.search(r'[^\W\d_]- [^\W\d_]', b)):
                raise SystemExit('guion_de_base: «%s» no es único en %s o la corrección cambia algo más que el guion de corte' % (b, p['id']))
            p['p'][ii[0]] = p['p'][ii[0]].replace(b, q)
            ops_ap.append({'evento': 'base', 'parte': p['id'], 'accion': 'guion_de_base', 'parrafo': ii[0], 'buscar': b, 'poner': q,
                           'texto': [], 'instruccion': '', 'nota': o['nota']})
            estructura.append({'parte': p['id'], 'guion': [b, q], 'evidencia': o.get('evidencia')})
    def aplicar_ops(ley, etq, txt, ops, reg, pags, manual):
        """Aplica las operaciones de una unidad (instrucción de una ley o decisión de una sentencia) y las traduce a aplicar.py."""
        # cada subinstrucción es atómica: si una de sus operaciones no se puede aplicar, se deshacen las demás
        grupo_act, snap, fallo = object(), None, None
        for o in ops:
            if o.get('grupo') != grupo_act:
                grupo_act, fallo = o.get('grupo'), None
                snap = (copy.deepcopy(partes), len(ops_ap), dict(zona), len(reg['instrucciones']))
            elif fallo: 
                reg['instrucciones'].append({'etiqueta': etq, 'accion': o.get('accion'), 'articulo': o.get('articulo'), 'lugar': o.get('lugar'),
                                             'instruccion': o.get('instruccion', '')[:300], 'resultado': 'no_aplicada',
                                             'detalle': 'no se aplica: otra parte de la misma subinstrucción falló (%s)' % fallo}); continue
            fila = {'etiqueta': etq, 'accion': o.get('accion'), 'articulo': o.get('articulo'), 'lugar': o.get('lugar'),
                    'instruccion': o.get('instruccion', '')[:300],
                    # operación registrada en <norma>-decisiones.json (no deducida por el analizador). No significa revisión humana:
                    # quién la decidió y cómo se comprobó constan en su campo «origen» (25-XII-2026; antes «decision_humana»).
                    **({'decision_documental': True, 'origen': o.get('origen') or 'sin_clasificar'} if manual else {})}
            if o.get('accion') in ('otra_norma', 'no_reforma'): fila['resultado'] = o['accion']; reg['instrucciones'].append(fila); continue
            antes = {p['id']: list(p['p']) for p in partes if p['tipo'] == 'art'}
            enc = lambda p: {k: p.get(k) for k in ('nivel', 'rotulo', 'nombre')}
            antes_h = {p['id']: enc(p) for p in partes if p['tipo'] == 'h'}
            tits = {p['id']: p.get('tit') for p in partes if p['tipo'] == 'art'}
            ok, msg = M.aplicar(o, control=not manual)
            fila.update(resultado='aplicada' if ok else 'no_aplicada', detalle=msg)
            if o.get('advertencias'): fila['advertencias'] = o['advertencias']
            reg['instrucciones'].append(fila)
            if not ok:
                if o.get('accion') != 'no_interpretada' or o.get('grupo') is not None:
                    fallo = msg
                    partes[:] = snap[0]; del ops_ap[snap[1]:]; zona.clear(); zona.update(snap[2])
                    for f in reg['instrucciones'][snap[3]:-1]:
                        if f.get('resultado') == 'aplicada':
                            f.update(resultado='no_aplicada', detalle='revertida: otra parte de la misma subinstrucción no se pudo aplicar (%s)' % msg)
                continue
            # traducción a operaciones de aplicar.py
            verif = o.get('verificar') or ((o.get('poner') or o.get('buscar')) if o['accion'] in ('sustituir_frase', 'agregar_frase', 'suprimir_frase') else None)
            av = list(o.get('advertencias') or [])
            if ' · ' in msg: av += [x for x in msg.split(' · ')[1:] if x]
            if msg.startswith('frase hallada'): av.append(msg.split(' · ')[0] + ': se reemplazaron todas las apariciones')
            comun_op = {'evento': ley['id'], 'fuente': ley['archivo'], 'pagina': o.get('pagina') or pags, 'instruccion': o.get('instruccion', '')[:300],
                        **({'advertencias': av} if av else {}), **({'ruido_previsto': o['ruido_previsto']} if o.get('ruido_previsto') else {}),
                        **({'nota': o['nota']} if o.get('nota') else {})}
            prev = prev_x = None                   # último artículo / última parte de cualquier tipo
            for p in partes:
                if p['tipo'] == 'h':               # encabezados de la estructura (solo por decisión documental)
                    if p['id'] not in antes_h or antes_h[p['id']] != enc(p):
                        nuevo = p['id'] not in antes_h
                        ops_ap.append({**comun_op, 'parte': p['id'], 'accion': 'agregar_encabezado' if nuevo else 'cambiar_encabezado',
                                       'texto': [], 'encabezado': enc(p), **({'despues_de': prev_x['id'] if prev_x else None} if nuevo else {}),
                                       'texto_publicado': verif or ' '.join(x for x in (p.get('rotulo'), p.get('nombre')) if x)})
                    prev_x = p; continue
                if p['tipo'] != 'art': prev_x = p; continue
                if p['id'] not in antes:              # artículo nuevo (tras la parte anterior, aunque sea un encabezado)
                    ancla = prev_x['id'] if prev_x else None
                    zn = zona.get(prev['id']) if prev else None
                    ops_ap.append({**comun_op, 'parte': p['id'], 'accion': 'agregar_parte', 'texto': p['p'],
                                   'nueva_parte': {'num': p['num'], 'tit': p.get('tit'), 'zona': zn or 'art',
                                                   'despues_de': ancla}})
                    zona[p['id']] = zn or 'art'
                elif p.get('derogado') and antes[p['id']]:
                    ops_ap.append({**comun_op, 'parte': p['id'], 'accion': 'derogar_articulo', 'texto': [],
                                   'texto_publicado': re.sub(r'\s+', ' ', txt[:160]).strip()})
                elif antes[p['id']] != p['p'] or tits[p['id']] != p.get('tit'):
                    if o['accion'] == 'sustituir' and not o.get('lugar'):
                        ops_ap.append({**comun_op, 'parte': p['id'], 'accion': 'sustituir_articulo', 'texto': p['p'], 'tit': p.get('tit')})
                    else:
                        if tits[p['id']] != p.get('tit') and p.get('tit'):     # epígrafe nuevo en una reforma parcial
                            ops_ap.append({**comun_op, 'parte': p['id'], 'accion': 'cambiar_epigrafe', 'texto': [p['tit']], 'tit': p['tit']})
                        for i1, i2, nuevos in cambios(antes[p['id']], p['p']):
                            if i1 == i2:
                                ops_ap.append({**comun_op, 'parte': p['id'], 'accion': 'agregar_parrafos', 'despues_de_parrafo': i1 - 1,
                                               'texto': nuevos, **({'texto_publicado': verif} if verif else {})})
                            elif not nuevos:
                                ops_ap.append({**comun_op, 'parte': p['id'], 'accion': 'suprimir_parrafos', 'parrafos': list(range(i1, i2)),
                                               'texto': [], 'texto_publicado': verif or re.sub(r'\s+', ' ', txt[:160]).strip()})
                            else:
                                ops_ap.append({**comun_op, 'parte': p['id'], 'accion': 'sustituir_parrafos', 'parrafos': list(range(i1, i2)),
                                               'texto': nuevos, **({'texto_publicado': verif} if verif else {})})
                prev = prev_x = p

    def aplicar_sentencia(s):
        pb = s['publicacion']
        ev = {'id': s['id'], 'fecha': s['fecha_efectos'], 'tipo': 'sentencia', 'titulo': 'Sentencia %s de la Corte Constitucional' % s['id'],
              'publicaciones': [{'archivo': pb['archivo'], 'edicion': pb['edicion'], 'fecha': pb['fecha'], 'url': pb.get('url'),
                                 'sha256': sha256(INTERNO / 'oficiales' / pb['archivo']), 'paginas': pb.get('paginas'),
                                 'contenido': 'Sentencia %s (decisión de %s)' % (s['id'], s['fecha']), 'texto_por': 'capa_de_texto'}]}
        eventos.append(ev)
        reg = {'ley': s['id'], 'metodo': 'documental', 'clase': 'sentencia', 'instrucciones': []}
        registro.append(reg)
        orden = []
        for o in s['operaciones']:
            if o['etiqueta'] not in orden: orden.append(o['etiqueta'])
        for etq in orden:
            ops = [dict(o, lugar=[tuple(x) for x in o.get('lugar') or []], ancla=[tuple(x) for x in o.get('ancla') or []])
                   for o in s['operaciones'] if o['etiqueta'] == etq]
            aplicar_ops({'id': s['id'], 'archivo': pb['archivo']}, etq, ops[0].get('instruccion', ''), ops, reg, pb.get('paginas'), True)

    # sentencias de la Corte Constitucional con efecto en el texto: operaciones documentales, en orden cronológico con las leyes
    items = [(l['fecha'], l['id'], 'ley', l) for l in cfg['leyes']] + \
            [(s['fecha_efectos'], s['id'], 'sentencia', s) for s in cfg.get('sentencias', []) if s.get('operaciones')]
    for _f, _i, clase, ley in sorted(items, key=lambda x: (x[0], x[1])):
        if clase == 'sentencia':
            aplicar_sentencia(ley); continue
        T, metodo, pags = leer_ley(ley)
        ev = {'id': ley['id'], 'fecha': ley['fecha'], 'tipo': ley.get('tipo', 'ley'), 'titulo': ley['titulo'],
              'publicaciones': [{'archivo': ley['archivo'], 'edicion': ley['edicion'], 'fecha': ley['fecha'], 'url': ley.get('url'),
                                 'sha256': ley.get('ocr_sha256') or sha256(INTERNO / 'oficiales' / ley['archivo']), 'paginas': pags,
                                 'contenido': ley['titulo'], 'texto_por': 'ocr' if metodo == 'ocr' else 'capa_de_texto',
                                 'extremos': True, 'marca': True}]}
        if ley.get('ocr_sha256'):
            ev['publicaciones'][0]['nota'] = 'El archivo del repositorio solo conserva la capa de texto (vacía) de la edición escaneada; el OCR corresponde al PDF oficial de sha256 indicado.'
        if ley.get('vigencia_desde'): ev['vigencia_desde'] = ley['vigencia_desde']
        eventos.append(ev)
        reg = {'ley': ley['id'], 'metodo': metodo, 'instrucciones': []}
        registro.append(reg)
        if ley.get('sin_efecto'):          # p. ej., ley declarada inconstitucional en su totalidad con efecto retroactivo
            ev['tipo'] = 'ley_sin_efecto'; ev['nota'] = ley['sin_efecto']['motivo'] + '. Sus reformas no se incorporan.'
            if ley['sin_efecto'].get('requiere_decision'):
                ev['nota'] += ' Propuesta pendiente de aprobación humana.'; ev['decision_pendiente'] = True
            reg['estado'] = 'sin efecto: ' + ley['sin_efecto']['motivo']; continue
        if T is None: reg['estado'] = 'sin_texto (OCR pendiente)'; continue
        ctx = contexto(T, cfg['nombre_rx'])
        todo = ley.get('alcance') == 'toda_la_ley'
        lista_ok = False
        for etq, pos, txt in (unidades_sueltas(T) if ley.get('instrucciones_sueltas') else unidades_pos(T)):
            nucleo = txt[:txt.rfind('”') + 1] if '”' in txt else txt     # sin los encabezados que siguen a la última cita
            nombra = re.search(cfg['nombre_rx'], I.llano(re.sub(r'“[^”]*”', ' ', nucleo)[:400]))
            otra = re.search(r'\b(ley|codigo)\s+(organic|de\s|del\s|reformatori|general|para)', I.llano(re.sub(r'“[^”]*”', '', txt[:300])))
            sec = ctx(pos)
            disp = not etq.isdigit() and not etq.startswith('n')       # PRIMERA.-, ÚNICA.-: disposiciones (a veces de otras leyes)
            if ley.get('solo_disposiciones') and not disp:            # la ley reforma otra norma en su articulado y el COIP solo en disposiciones
                reg['instrucciones'].append({'etiqueta': etq, 'resultado': 'otra_norma', 'instruccion': txt[:160]}); continue
            if disp and todo and not nombra and not sec: todo_aqui = False
            else: todo_aqui = todo
            # «En el Código Orgánico Integral Penal … refórmense las siguientes disposiciones:» seguido de «1.- …», «2.- …»
            if etq.startswith('n') and lista_ok: nombra = True
            elif not etq.startswith('n'):
                lista_ok = bool(nombra) and '“' not in txt and txt.rstrip().endswith(':')
                if lista_ok:
                    reg['instrucciones'].append({'etiqueta': etq, 'resultado': 'encabezado', 'instruccion': txt[:160]}); continue
            # decisión documental para esta unidad: se aplica aunque la detección la haya tomado por otra norma
            # («unidad_contiene» distingue unidades con la misma etiqueta, p. ej. PRIMERA de disposiciones distintas)
            # (la comparación no distingue espacios de saltos de línea: un corte de párrafo detectado después no cambia la unidad)
            esp = lambda x: re.sub(r'\s+', ' ', x)
            man = [o for o in manuales.get((ley['id'], etq), []) if not o.get('unidad_contiene') or esp(o['unidad_contiene']) in esp(txt)]
            # «corregir_lectura»: lecturas del OCR (o de la capa de texto) cotejadas con la imagen de la página ({leído: imagen});
            # corrigen el texto de la unidad antes de interpretarla y las operaciones automáticas siguen sujetas a los controles.
            # Cada lectura debe aparecer exactamente una vez; si no, la unidad no se aplica. Si la lectura ya no aparece porque el
            # flujo trae exactamente una vez el texto de la imagen (p. ej., un corte de párrafo que ahora se detecta por la
            # geometría), la corrección ya está hecha y se da por cumplida.
            lect = [o for o in man if o.get('accion') == 'corregir_lectura']
            man = [o for o in man if o.get('accion') != 'corregir_lectura']
            fallo = None
            for o in lect:
                for a, b in o['corregir'].items():
                    if txt.count(a) == 0 and a not in b and txt.count(b) == 1: continue
                    if txt.count(a) != 1: fallo = 'decisión documental: la lectura «%s» aparece %d veces en la unidad' % (a, txt.count(a)); break
                    txt = txt.replace(a, b)
                reg.setdefault('lecturas_corregidas', []).append({'etiqueta': etq, 'pagina': o.get('pagina'), 'corregir': o['corregir'],
                                                                   'evidencia': o.get('evidencia', ''), 'error': fallo})
            if fallo:
                reg['instrucciones'].append({'etiqueta': etq, 'resultado': 'no_aplicada', 'instruccion': txt[:160], 'motivo': fallo}); continue
            # «texto_cita»: n.º de la cita de la unidad («…») que da el texto, tomado de la publicación oficial y no transcrito a mano
            # («quitar»: encabezado que la cita repite y que no forma parte del texto, p. ej. «Disposición General Sexta.-»)
            def cita(o, k):
                cs = I.citas(txt)[1]
                if k >= len(cs): return None
                return re.sub(r'^\s*' + r'\s+'.join(map(re.escape, o.get('quitar', '').split())) + r'\s*', '', cs[k])
            man = [(dict(o, texto=cita(o, o['texto_cita'])) if cita(o, o['texto_cita']) is not None else
                    dict(o, accion='no_interpretada', advertencias=['decisión documental: la unidad no tiene la cita %d' % o['texto_cita']]))
                   if o.get('texto_cita') is not None and 'texto' not in o else o for o in man]
            # «texto_cita_poner»: la frase nueva de un sustituir_frase sale de la cita k; «corregir»: lecturas OCR cotejadas
            # con la imagen de la página ({ocr: imagen}); «partir_numerales»: numerales consecutivos que la capa de texto
            # dejó en el mismo renglón pasan a párrafos propios (sin tocar el texto)
            man = [(dict(o, poner=cita(o, o['texto_cita_poner'])) if cita(o, o['texto_cita_poner']) is not None else
                    dict(o, accion='no_interpretada', advertencias=['decisión documental: la unidad no tiene la cita %d' % o['texto_cita_poner']]))
                   if o.get('texto_cita_poner') is not None else o for o in man]
            for o in man:
                for k in ('texto', 'poner'):
                    if o.get(k) and o.get('corregir'):
                        for a, b in o['corregir'].items(): o[k] = re.sub(r'(?<!\w)%s(?!\w)' % re.escape(a), b, o[k])
                if o.get('texto') and o.get('partir_numerales'): o['texto'] = partir_numerales(o['texto'])
            man = [dict(o, lugar=[tuple(x) for x in o.get('lugar') or []],
                        ancla=o['ancla'] if isinstance(o.get('ancla'), str) else [tuple(x) for x in o.get('ancla') or []]) for o in man]   # agregar_frase: el ancla es una frase
            if man:
                # «omitir_auto»: la decisión solo corrige parte de la unidad; las demás operaciones automáticas se conservan
                omit = [o['omitir_auto'] for o in man if o.get('omitir_auto')]
                if omit:
                    auto = [a for a in I.operaciones(etq, txt, cfg['nombre_rx'])
                            if not any(all(a.get(k) == v for k, v in m.items()) for m in omit)]
                    aplicar_ops(ley, etq, txt, auto, reg, pags, False)
                aplicar_ops(ley, etq, txt, man, reg, pags, True); continue
            if not (todo_aqui or nombra or sec or (sec is None and not otra and ley.get('alcance') == 'secciones_y_sin_encabezado')):
                reg['instrucciones'].append({'etiqueta': etq, 'resultado': 'otra_norma', 'instruccion': txt[:160]}); continue
            aplicar_ops(ley, etq, txt, I.operaciones(etq, txt, cfg['nombre_rx']), reg, pags, False)
    # notas editoriales (decisión documental aprobada): no cambian el texto; advierten de una anomalía de la publicación oficial
    # (errata, signo, repetición) o de un efecto que se anota sin aplicarlo. «texto_presente» debe seguir en la parte, para que
    # la nota no quede huérfana si una reforma posterior cambia el pasaje.
    notas_ed = {'ley': 'notas-editoriales', 'metodo': 'documental', 'instrucciones': []}
    for o in [o for o in dec['operaciones'] if o.get('accion') == 'nota_editorial']:
        cand = [q for q in partes if q.get('tipo') == 'art' and (q['id'] == o.get('parte') or (not o.get('parte') and q['num'] == o.get('articulo')))]
        fila = {'etiqueta': o.get('clave', ''), 'accion': 'nota_editorial', 'articulo': o.get('articulo') or o.get('parte'), 'lugar': [],
                'instruccion': o['nota'][:300], 'decision_documental': True, 'origen': o.get('origen') or 'sin_clasificar'}
        if len(cand) != 1:
            fila.update(resultado='no_aplicada', detalle='parte hallada %d veces' % len(cand))
        elif o.get('texto_presente') and not any(o['texto_presente'] in x for x in cand[0]['p']):
            fila.update(resultado='no_aplicada', detalle='«%s» ya no está en la parte: revisar la nota' % o['texto_presente'])
        else:
            fila.update(resultado='aplicada', detalle='nota editorial')
            ops_ap.append({'evento': o.get('evento') or 'notas-editoriales', 'parte': cand[0]['id'], 'accion': 'nota_informativa',
                           'texto': [], 'instruccion': '', 'nota': o['nota'], **({'fuente': o['fuente']} if o.get('fuente') else {})})
        notas_ed['instrucciones'].append(fila)
    if notas_ed['instrucciones']: registro.append(notas_ed)
    # una instrucción no aplicada queda superada cuando una ley posterior sustituye o deroga el artículo entero: el texto vigente
    # ya no depende de ella (sigue en el registro y en el historial). No se usa para instrucciones que crean artículos nuevos.
    for k, r in enumerate(registro):
        for f in r['instrucciones']:
            if f['resultado'] != 'no_aplicada' or not f.get('articulo'): continue
            if f.get('accion') in (None, 'no_interpretada', 'otra_norma') or (f.get('accion', '').startswith('agregar') and not f.get('lugar')): continue
            for r2 in registro[k + 1:]:
                g = next((g for g in r2['instrucciones'] if g.get('resultado') == 'aplicada' and str(g.get('articulo')) == str(f['articulo'])
                          and g.get('accion') in ('sustituir', 'derogar') and not g.get('lugar')), None)
                if g:
                    f['superada_por'] = {'ley': r2['ley'], 'accion': g['accion'], 'instruccion': g.get('instruccion', '')[:200]}; break
    doc = {'norma': norma, 'titulo': cfg['titulo'], 'nota': 'GENERADO por reformar.py: no editar a mano (las decisiones van en '
           'trabajo/reformas-auto/%s-decisiones.json).' % norma, 'base': cfg['base'], 'publicacion': cfg['publicacion'],
           'original': cfg['original'], 'consulta_auxiliar': cfg.get('consulta_auxiliar'), 'busqueda': cfg.get('busqueda'),
           'eventos': eventos, 'operaciones': ops_ap, 'sentencias': cfg.get('sentencias', []),
           'resoluciones_cnj': cfg.get('resoluciones_cnj', []),
           # instrucciones que no se aplicaron: sus artículos quedan pendientes en el borrador (no se presentan como vigentes)
           'no_aplicadas': [{'parte': 'art-' + str(f['articulo']).replace('.', '-').lower(), 'evento': r['ley'],
                             'instruccion': f.get('instruccion', '')[:200], 'detalle': (f.get('detalle') or '')[:160]}
                            for r in registro for f in r['instrucciones'] if f['resultado'] == 'no_aplicada' and f.get('articulo')
                            and not f.get('superada_por')]}
    escribir_json(INTERNO / 'trabajo' / 'operaciones' / ('%s.json' % norma), doc)
    escribir_json(INTERNO / 'trabajo' / 'reformas-auto' / ('%s-registro.json' % norma), {'norma': norma, 'estructura_base': estructura, 'leyes': registro})
    c = Counter(f['resultado'] for r in registro for f in r['instrucciones'])
    print('%s · %d leyes · instrucciones: %s · operaciones para aplicar.py: %d' % (norma, len(registro), dict(c), len(ops_ap)))
    sin = [r['ley'] for r in registro if r.get('estado', '').startswith('sin_texto')]
    if sin: print('sin texto (OCR pendiente):', sin)
    return partes


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('norma')
    principal(ap.parse_args().norma)
