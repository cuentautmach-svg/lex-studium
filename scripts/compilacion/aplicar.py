"""Compilación desde una edición oficial y las publicaciones oficiales de sus reformas (vía alternativa a compilar.py).

Uso:  python3 scripts/compilacion/aplicar.py <norma> [--fecha AAAA-MM-DD]
Lee   lex-studium-interno/trabajo/operaciones/<norma>.json   eventos, operaciones de reforma con su texto oficial y su
                                                              fuente (archivo, páginas, capa de texto u OCR), sentencias
      el texto estructurado de la edición base (p. ej. biblioteca/textos/<norma>.json)
      lex-studium-interno/oficiales/   publicación original y publicaciones de las reformas (PDF del Registro Oficial)
      lex-studium-interno/ocr/resultados/<sha256>.json   OCR de las páginas escaneadas
      lex-studium-interno/trabajo/candidatos/<norma>.json   edición de consulta (solo para comparar; nunca se copia)
Escribe lex-studium-interno/borradores/<norma>/  texto.json  fuentes.json  historial.json  informe.json  informe.md
      v/<n>.json (versiones anteriores) y cotejo.json (cada párrafo con su fuente oficial y cada diferencia hallada)

Pasos, todos automáticos y todos informados:
  1. Coteja cada párrafo de la edición base con la publicación original (capa de texto del Registro Oficial) y con las
     publicaciones de las reformas ya incorporadas en ella. Cuando la base difiere del Registro Oficial solo en la
     transcripción (tildes, mayúsculas, confusión I/l, puntuación), se toma la lectura del Registro Oficial y se anota.
     Si difiere en letras o palabras, también se muestra la lectura del Registro Oficial, pero el párrafo queda
     «pendiente» con las dos lecturas a la vista. Lo que no se halla queda «pendiente» sin cambios.
  2. Comprueba las reformas que la base declara incorporadas (verificar_incorporada / verificar_suprimido).
  3. Aplica las operaciones de reforma (sustituir_articulo · sustituir_parrafos · agregar_parrafos · agregar_parte ·
     retirar_nota_editorial) y coteja cada texto nuevo con su fuente: literal en la capa de texto, o por similitud
     con el OCR de las páginas escaneadas.
  4. Compara el resultado, parte por parte, con la edición de consulta y clasifica cada diferencia (solo informe privado).
  5. Asigna las cinco dimensiones (texto, reformas, vigencia, derogación, jurisprudencia) sin dar nada por comprobado:
     la vigencia queda siempre «no_comprobada» y la confirmación es de la persona responsable (decisiones.json).
Nada se publica: publicar.py exige la aprobación editorial de esta versión y de su huella.
"""
import argparse, datetime, json, re, shutil, sys
from collections import Counter
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import RAIZ, privado, borradores, sha256, leer_json, escribir_json
from cotejo import Flujo, flujo_pdf, flujo_ocr, localizar, diferencias, comparable, solo_comillas, TIPOGRAFICAS
from huellas import buscar
from modelo import AVISO_BORRADOR, DIMENSIONES, EVIDENCIA, fecha_larga, huella

FECHA = re.compile(r'\d{4}-\d{2}-\d{2}')
INTERNO = privado().parent
EVIDENCIA_OCR = 'cotejada con el OCR del facsímil oficial escaneado; falta la confirmación de la persona responsable de Lex Studium'
UMBRAL_OCR = 0.97
ACCION = {'suprimir_parrafos': 'inciso suprimido', 'derogar_articulo': 'derogado', 'sustituir_articulo': 'sustituido', 'sustituir_parrafos': 'reformado', 'agregar_parrafos': 'agregado', 'cambiar_epigrafe': 'epígrafe sustituido',
          'agregar_parte': 'incorporado', 'agregar_encabezado': 'encabezado incorporado', 'cambiar_encabezado': 'encabezado sustituido', 'verificar_incorporada': 'reformado', 'verificar_suprimido': 'inciso suprimido'}


def error(m): sys.exit('No se compila: %s' % m)


# ---------- lecturas oficiales ----------
class Fuentes:
    """Flujos de texto de las publicaciones oficiales, por archivo y páginas, con su método (capa de texto u OCR)."""
    def __init__(self):
        self.cache, self.usadas = {}, {}

    def flujo(self, pub, paginas=None, metodo=None):
        metodo = metodo or pub.get('texto_por', 'capa_de_texto')
        pags = paginas if paginas is None or isinstance(paginas, list) else [paginas]
        ext = bool(pub.get('extremos'))      # leyes reformatorias: solo se quitan repeticiones al inicio y al final de página
        mc = bool(pub.get('marca'))          # quitar la marca de agua que -raw deja al final de página
        k = (pub['archivo'], tuple(pags or ()), metodo, ext, mc)
        if k in self.cache: return self.cache[k]
        ruta = INTERNO / 'oficiales' / pub['archivo']
        if metodo == 'ocr':
            res = INTERNO / 'ocr' / 'resultados' / ('%s.json' % pub['sha256'])
            if not res.exists(): error('falta el OCR de %s (%s)' % (pub['archivo'], res.name))
            F = flujo_ocr(leer_json(res), pags, ext)
            self.usadas[pub['archivo']] = {'sha256': pub['sha256'], 'ocr': sha256(res)}
        else:
            if not ruta.exists() or ruta.suffix != '.pdf': error('falta el PDF oficial %s' % pub['archivo'])
            h = sha256(ruta)
            if h != pub['sha256']: error('%s no conserva el sha256 registrado' % pub['archivo'])
            F = flujo_pdf(ruta, pags, ext, marca=mc)
            self.usadas[pub['archivo']] = {'sha256': h}
        self.cache[k] = F
        return F


def leer_tipografico(base, oficial, difs):
    """Aplica a la base la lectura oficial de las diferencias de transcripción; devuelve (texto, aplicadas, retenidas)."""
    wa, wb = base.split(), oficial.split()
    import difflib
    out, aplic, ret = [], [], []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, wa, wb, autojunk=False).get_opcodes():
        x, y = wa[i1:i2], wb[j1:j2]
        if op == 'equal' or comparable(' '.join(x)) == comparable(' '.join(y)): out += x; continue
        d = {'base': ' '.join(x), 'oficial': ' '.join(y)}
        from cotejo import clase
        d['clase'] = clase(d['base'], d['oficial'])
        if es_artefacto_oficial(d, i1, i2, len(wa)): out += x; ret.append(d); continue
        out += y; aplic.append(d)
    return ' '.join(out), aplic, ret


def publicacion(ev, o):
    """Publicación del evento de la que se toma el texto de una operación («fuente»: su archivo)."""
    return next((pb for pb in ev['publicaciones'] if pb['archivo'] == o.get('fuente')), None) or error(
        'la operación de %s no indica una publicación válida del evento %s' % (o['parte'], ev['id']))


def es_artefacto_oficial(d, i1, i2, n):
    """Diferencias que vienen de la extracción del texto oficial y no del documento: se conserva la base."""
    b, o = d['base'], d['oficial']
    if re.sub(r'["“”«»]', '', o) == b: return True                            # comillas del anexo que cita el texto
    if d['clase'] == 'guion' and '-' in b and '-' not in o: return True        # guion de fin de línea unido al extraer
    if d['clase'] == 'i_l' and re.search(r'(^|\s)I[a-záéíóúñ]', o) and not re.search(r'(^|\s)I[a-záéíóúñ]', b): return True   # «Ileva»
    if not o and re.fullmatch(r'\d{1,3}\.', b) and i1 == 0: return True       # el anexo cita el numeral sin su número
    if o and b.endswith(o) and len(b) - len(o) == 1 and not b[0].isascii(): return True   # «Únicamente» → «nicamente»
    if i2 == n and re.sub(r'[.,;:]$', '', b) == o: return True                # punto final fuera del tramo hallado
    return False


CLASES_CC = {'interpretacion': 'Interpretación constitucional',
             'inconstitucionalidad_total': 'Inconstitucionalidad total', 'inconstitucionalidad_parcial': 'Inconstitucionalidad parcial',
             'inconstitucionalidad_por_omision': 'Inconstitucionalidad por omisión',
             'constitucionalidad_condicionada': 'Constitucionalidad condicionada', 'constitucionalidad_aditiva': 'Constitucionalidad aditiva',
             'regla_jurisprudencial': 'Regla jurisprudencial (precedente constitucional)',
             'dictamen_reforma': 'Dictamen sobre un procedimiento de reforma constitucional',
             'inconstitucionalidad_reforma': 'Inconstitucionalidad de una reforma constitucional'}
CLASES_CNJ = {'resolucion_obligatoria': 'Resolución general obligatoria de la Corte Nacional de Justicia (art. 180.6 del COFJ)',
              'precedente_obligatorio': 'Precedente jurisprudencial obligatorio de la Corte Nacional de Justicia (art. 185 de la Constitución; art. 182 del COFJ)'}


def _fuente(pb):
    pg = pb.get('paginas')
    return pb['edicion'] + (', págs. %s-%s' % (pg[0], pg[-1]) if pg and pg[0] != pg[-1] else ', pág. %s' % pg[0] if pg else '')


def anotaciones_cc(pid, sentencias):
    """Anotaciones de la Corte Constitucional para una parte: sentencia, fecha, causa, fuente, disposición, alcance y enlace."""
    out = []
    for s in sentencias:
        pb = s['publicacion']
        for a in s.get('anotaciones', []):
            if a['k'] not in CLASES_CC: error('%s: clase de anotación desconocida «%s»' % (s['id'], a['k']))
            disp = a['disp'].get(pid) if isinstance(a['disp'], dict) else a['disp']
            if not disp: continue
            x = {'s': s['id'], 'f': s['fecha'], 'c': s.get('causa'), 'k': a['k'], 'kn': CLASES_CC[a['k']], 'tc': a.get('tc'),
                 'disp': disp, 'al': a.get('al') or s['efecto'], 'as': a.get('as'), 'et': a.get('et'), 'tx': a.get('tx'),
                 'dec': a.get('dec'), 'fu': _fuente(pb), 'u': pb.get('url')}
            falta = [k for k in ('s', 'f', 'c', 'disp', 'al', 'as', 'et', 'fu', 'u') if not x.get(k)]
            if falta: error('%s (%s): anotación sin %s' % (s['id'], pid, ', '.join(falta)))
            out.append({k: v for k, v in x.items() if v})
    return out


def anotacion_cnj(r, pid):
    """Resolución o precedente de la Corte Nacional de Justicia: diferenciado del texto legal y de las sentencias constitucionales."""
    if r['k'] not in CLASES_CNJ: error('%s: clase desconocida «%s»' % (r['id'], r['k']))
    disp = r['disp'].get(pid) if isinstance(r['disp'], dict) else r['disp']
    x = {'r': r['id'], 'f': r['fecha'], 'k': r['k'], 'kn': CLASES_CNJ[r['k']], 'disp': disp, 'al': r['alcance'],
         'ob': r['obligatoriedad'], 'ap': r['aplicabilidad'], 'mod': r.get('modificaciones'), 'fu': _fuente(r['publicacion']),
         'u': r['publicacion'].get('url')}
    falta = [k for k in ('r', 'f', 'disp', 'al', 'ob', 'ap', 'fu', 'u') if not x.get(k)]
    if falta: error('%s (%s): resolución sin %s' % (r['id'], pid, ', '.join(falta)))
    return {k: v for k, v in x.items() if v}


def principal(norma, fecha):
    ops_doc = leer_json(privado() / 'operaciones' / ('%s.json' % norma))
    base_doc = leer_json(RAIZ / ops_doc['base']['ruta'])
    cand = leer_json(privado() / 'candidatos' / ('%s.json' % norma), None)
    FU = Fuentes()
    orig = ops_doc['original']; orig['texto_por'] = 'capa_de_texto'
    F0 = FU.flujo(orig)
    eventos = {e['id']: e for e in ops_doc['eventos']}
    partes = [json.loads(json.dumps(p)) for p in base_doc['partes']]
    por_id = {p['id']: p for p in partes}
    reg = {}                         # registro por parte: cotejo, reformas aplicadas, avisos
    R = lambda pid: reg.setdefault(pid, {'parrafos': [], 'reformas': [], 'av': [], 'nl': [], 'evidencia': set(), 'pend': False})
    ops = ops_doc['operaciones']

    # ---- 1. cotejo de la base con la publicación original y con las reformas que la base ya incorpora ----
    incorporadas = {}
    for o in ops:
        if o['accion'] == 'verificar_incorporada':
            for i in o['parrafos']: incorporadas[(o['parte'], i)] = o
    retirar = {(o['parte'], i) for o in ops if o['accion'] == 'retirar_nota_editorial' for i in o['parrafos']}
    decididas = {}                   # lecturas del Registro Oficial revisadas visualmente (decisiones documentadas)
    for dl in ops_doc.get('decisiones_lectura', []):
        decididas.setdefault((dl['parte'], dl['parrafo']), []).append(dl)
    resumen_cotejo = Counter()
    for p in partes:
        if p['tipo'] != 'art': continue
        nuevos = []
        for i, x in enumerate(p['p']):
            if (p['id'], i) in retirar: nuevos.append(x); continue
            o = incorporadas.get((p['id'], i))
            pub = publicacion(eventos[o['evento']], o) if o else orig
            F = FU.flujo(pub, o['pagina']) if o else F0
            r = localizar(x, F)
            if r['estado'] == 'literal':
                fila = {'i': i, 'fuente': pub['archivo'], 'estado': 'literal'}; nuevos.append(x)
            elif r['estado'] == 'aproximado':
                txt, aplic, ret = leer_tipografico(x, r['oficial'], r['diferencias'])
                sust = [d for d in aplic if d['clase'] not in TIPOGRAFICAS]
                dec = [next((dl for dl in decididas.get((p['id'], i), []) if comparable(dl['base']) == comparable(d['base'])
                             and comparable(dl['oficial']) == comparable(d['oficial'])), None) for d in sust]
                revisada = bool(sust) and all(dec)
                fila = {'i': i, 'fuente': pub['archivo'], 'similitud': r['similitud'], 'aplicadas': aplic, 'conservadas': ret,
                        'estado': 'lectura_oficial' if not sust else 'lectura_oficial_revisada' if revisada else 'lectura_oficial_por_confirmar'}
                nuevos.append(txt)
                if revisada:
                    fila['decisiones'] = dec
                    uno = [x for k, x in enumerate(dec) if x not in dec[:k]]          # una vez cada lectura (dt-18 la repite)
                    veces = ' (dos veces)' if len(dec) == 2 and len(uno) == 1 else ''
                    R(p['id'])['nl'].append('Párrafo %d: se sigue el %s (pág. %s), que dice %s%s; la edición de la Asamblea Nacional de 2011 (pág. %s) %s. '
                                            'Lectura comprobada sobre la imagen de ambas páginas.'
                                            % (i + 1, pub['edicion'], ', '.join(sorted({str(x['pagina_ro449']) for x in uno})),
                                               ', '.join('«%s»' % x['oficial'] for x in uno), veces,
                                               ', '.join(sorted({str(x['pagina_base']) for x in uno})),
                                               ', '.join(('dice «%s»' % x['base']) if x['base'] else 'lo omite' for x in uno)))
                elif sust:
                    R(p['id'])['pend'] = True
                    R(p['id'])['av'].append('Párrafo %d: se sigue el %s, que dice %s donde la edición base %s. Confirmar'
                                            % (i + 1, pub['edicion'], ', '.join('«%s»' % (d['oficial'] or '') for d in sust),
                                               ', '.join(('dice «%s»' % d['base']) if d['base'] else 'lo omite' for d in sust)))
            else:
                fila = {'i': i, 'fuente': pub['archivo'], 'estado': 'no_hallado', 'similitud': r.get('similitud', 0)}; nuevos.append(x)
                R(p['id'])['pend'] = True
            resumen_cotejo[fila['estado']] += 1
            R(p['id'])['parrafos'].append(fila)
        p['p'] = nuevos

    # ---- 2. comprobaciones de lo que la base declara incorporado ----
    comprob = []
    for o in ops:
        if o['accion'] == 'verificar_incorporada':
            filas = [f for f in reg[o['parte']]['parrafos'] if f['i'] in o['parrafos']]
            ok = all(f['estado'] in ('literal', 'lectura_oficial', 'lectura_oficial_revisada') for f in filas) and len(filas) == len(o['parrafos'])
            comprob.append({'evento': o['evento'], 'parte': o['parte'], 'accion': o['accion'], 'instruccion': o['instruccion'], 'resultado': 'ok' if ok else 'revisar'})
            R(o['parte'])['reformas'].append((o['evento'], ACCION[o['accion']], 'cotejada' if ok else 'texto_obtenido'))
            if not ok: R(o['parte'])['pend'] = True
        elif o['accion'] == 'verificar_suprimido':
            pub = publicacion(eventos[o['evento']], o)
            G = FU.flujo(pub, o['pagina'])
            en_instr = comparable(o['instruccion'].split(': ', 1)[-1][:40]).lower() in G.S.lower()
            en_orig = all(localizar(t, F0)['estado'] == 'literal' for t in o['texto'])
            en_base = any(localizar(t, Flujo(' '.join(por_id[o['parte']]['p'])))['estado'] != 'no_hallado' for t in o['texto'])
            ok = en_instr and en_orig and not en_base
            comprob.append({'evento': o['evento'], 'parte': o['parte'], 'accion': o['accion'], 'instruccion': o['instruccion'], 'resultado': 'ok' if ok else 'revisar',
                            'detalle': {'instruccion_en_la_publicacion': en_instr, 'inciso_en_el_original': en_orig, 'inciso_ausente_de_la_base': not en_base}})
            R(o['parte'])['reformas'].append((o['evento'], ACCION[o['accion']], 'cotejada' if ok else 'texto_obtenido'))
            R(o['parte'])['nl'].append(o['nota'])
            if not ok: R(o['parte'])['pend'] = True

    # ---- 3. operaciones de reforma ----
    verif_ops = []
    for n, o in enumerate(ops):
        if o['accion'] in ('verificar_incorporada', 'verificar_suprimido'): continue
        pid = o['parte']
        if o['accion'] == 'nota_informativa':
            if o.get('fuente') and not (INTERNO / 'oficiales' / o['fuente']).exists(): error('falta %s' % o['fuente'])
            R(pid)['nl'].append(o['nota'])
            verif_ops.append({'n': n, 'evento': o['evento'], 'parte': pid, 'accion': o['accion'], 'fuente': o.get('fuente'), 'resultado': 'nota'})
            continue
        if o['accion'] == 'encabezado_de_base':
            # la extracción de la base dejó un encabezado (capítulo, sección…) como últimos párrafos de un artículo: se
            # restituye como encabezado si esos párrafos están en la publicación original y tienen forma de rótulo
            p = por_id[pid]; i0 = o['desde_parrafo']
            if [comparable(x) for x in p['p'][i0:]] != [comparable(x) for x in o['parrafos']]: error('%s: los párrafos %d… no son el encabezado esperado' % (pid, i0))
            for x in o['parrafos']:
                if localizar(x, F0)['estado'] == 'no_hallado': error('%s: «%s» no está en la publicación original' % (pid, x))
            del p['p'][i0:]
            reg[pid]['parrafos'] = [f for f in reg[pid]['parrafos'] if f['i'] < i0]
            q = {'tipo': 'h', 'id': o['nuevo_id'], **o['encabezado']}
            if q['id'] in por_id: error('%s ya existe' % q['id'])
            partes.insert(partes.index(p) + 1, q); por_id[q['id']] = q
            R(pid)['nl'].append(o['nota'])
            verif_ops.append({'n': n, 'evento': o['evento'], 'parte': pid, 'accion': o['accion'], 'resultado': 'aplicada'})
            continue
        if o['accion'] == 'espaciado_de_base':
            # palabras unidas en la capa de texto de la publicación original («necesariala»): solo se restituyen espacios
            p = por_id[pid]; i = o['parrafo']
            if comparable(o['buscar']) != comparable(o['poner']) or o['buscar'].replace(' ', '') != o['poner'].replace(' ', ''):
                error('%s: la corrección de espaciado cambia el texto' % pid)
            if p['p'][i].count(o['buscar']) != 1: error('%s: «%s» no aparece una sola vez en el párrafo %d' % (pid, o['buscar'], i + 1))
            p['p'][i] = p['p'][i].replace(o['buscar'], o['poner'])
            R(pid)['nl'].append(o['nota'])
            verif_ops.append({'n': n, 'evento': o['evento'], 'parte': pid, 'accion': o['accion'], 'resultado': 'aplicada'})
            continue
        if o['accion'] == 'union_de_base':
            # párrafo partido por la extracción de la base («…al equivalente a» / «10.000 UVCs.»): se unen los dos párrafos si
            # el texto unido está literalmente en la publicación original; ninguna palabra cambia
            p = por_id[pid]; i = o['parrafo']
            if i + 1 >= len(p['p']) or not (p['p'][i].endswith(o['primero']) and p['p'][i + 1].startswith(o['segundo'])):
                error('%s: los párrafos %d y %d no son los esperados' % (pid, i + 1, i + 2))
            unido = p['p'][i] + ' ' + p['p'][i + 1]
            if localizar(unido, F0)['estado'] != 'literal': error('%s: el párrafo unido no está literalmente en la publicación original' % pid)
            p['p'][i:i + 2] = [unido]
            reg[pid]['parrafos'] = [dict(f, i=f['i'] - 1) if f['i'] > i + 1 else f for f in reg[pid]['parrafos'] if f['i'] != i + 1]
            R(pid)['nl'].append(o['nota'])
            verif_ops.append({'n': n, 'evento': o['evento'], 'parte': pid, 'accion': o['accion'], 'resultado': 'aplicada'})
            continue
        if o['accion'] == 'guion_de_base':
            # palabra cortada a fin de línea («PRIVA-» / «TIVAS») que la extracción de la base dejó como «PRIVA- TIVAS»: se retira
            # el guion de corte si la forma cortada está literalmente en la publicación original; ninguna letra cambia
            p = por_id[pid]; i = o['parrafo']
            if (o['buscar'].count('- ') != 1 or o['buscar'].replace('- ', '') != o['poner']
                    or not re.search(r'[^\W\d_]- [^\W\d_]', o['buscar'])): error('%s: la corrección del guion cambia el texto' % pid)
            if p['p'][i].count(o['buscar']) != 1: error('%s: «%s» no aparece una sola vez en el párrafo %d' % (pid, o['buscar'], i + 1))
            if localizar(p['p'][i], F0)['estado'] != 'literal': error('%s: el párrafo %d no está literalmente en la publicación original' % (pid, i + 1))
            p['p'][i] = p['p'][i].replace(o['buscar'], o['poner'])
            R(pid)['nl'].append(o['nota'])
            verif_ops.append({'n': n, 'evento': o['evento'], 'parte': pid, 'accion': o['accion'], 'resultado': 'aplicada'})
            continue
        if o['accion'] == 'nombre_de_base':
            # la extracción de la base dejó incompleto o alterado el nombre de un encabezado (solo la primera línea de un
            # nombre impreso en dos, o una errata de la edición base): se restituye el que imprime la publicación original
            q = por_id.get(pid) or error('%s no existe en la base' % pid)
            if q['tipo'] != 'h': error('%s no es un encabezado' % pid)
            if q.get('nombre') != o['base']: error('%s: el nombre de la base ya no es «%s»' % (pid, o['base']))
            if localizar('%s %s' % (q['rotulo'], o['nombre']), F0)['estado'] != 'literal':
                error('%s: «%s %s» no está en la publicación original' % (pid, q['rotulo'], o['nombre']))
            q['nombre'] = o['nombre']
            verif_ops.append({'n': n, 'evento': o['evento'], 'parte': pid, 'accion': o['accion'], 'resultado': 'aplicada', 'nota': o['nota']})
            continue
        if o['accion'] == 'retirar_nota_editorial':
            p = por_id[pid]
            for i in sorted(o['parrafos'], reverse=True):
                if not re.search(r'suprimido|reformado|sustituido|derogado', p['p'][i], re.I): error('%s párrafo %d no parece una nota editorial' % (pid, i))
                if localizar(p['p'][i], F0)['estado'] != 'no_hallado': error('%s párrafo %d está en el original: no es una nota' % (pid, i))
                del p['p'][i]
                reg[pid]['parrafos'] = [f for f in reg[pid]['parrafos'] if f['i'] != i]
            # sin comprobación documental queda pendiente; con ella, la frase debe estar literalmente en la publicación oficial
            c = o.get('comprobacion')
            ok = bool(c) and comparable(c['frase']).lower() in FU.flujo({'archivo': c['archivo'], 'texto_por': 'capa_de_texto',
                     'sha256': sha256(INTERNO / 'oficiales' / c['archivo'])}).S.lower()
            R(pid)['av'] += o.get('advertencias', [])
            if o.get('nota'): R(pid)['nl'].append(o['nota'])
            if not ok: R(pid)['pend'] = True
            verif_ops.append({'n': n, 'evento': o['evento'], 'parte': pid, 'accion': o['accion'], 'resultado': 'aplicada' if ok else 'revisar',
                              **({'comprobacion': c | {'hallada': ok}} if c else {})})
            continue
        pub = publicacion(eventos[o['evento']], o)
        G = FU.flujo(pub, o['pagina'])
        res = []
        for t in ([o['texto_publicado']] if o.get('texto_publicado') else o['texto'] or [o.get('instruccion_publicada') or '']):
            r = localizar(t, G, minimo=0.8)
            dif = [d for d in r.get('diferencias', []) if not solo_comillas(d) and comparable(d['oficial']) not in
                   {comparable(x) for x in o.get('ruido_previsto', [])}]
            est = 'literal' if r['estado'] == 'literal' or (r['estado'] == 'aproximado' and not dif and pub['texto_por'] != 'ocr') else r['estado']
            res.append({'estado': est, 'similitud': r.get('similitud', 0), 'diferencias': dif,
                        **({'ignoradas': len(r['diferencias']) - len(dif)} if r.get('diferencias') and len(dif) < len(r['diferencias']) else {})})
        if pub['texto_por'] == 'ocr':
            # las diferencias que una revisión visual documentó como ruido del OCR (ruido_previsto) no cuentan
            ok = all(r['similitud'] >= UMBRAL_OCR or (o.get('ruido_previsto') and r['similitud'] >= 0.9 and not r['diferencias']) for r in res)
            evid = 'cotejada_ocr' if ok else 'texto_obtenido'
        else:
            ok = all(r['estado'] == 'literal' for r in res); evid = 'cotejada' if ok else 'texto_obtenido'
        verif_ops.append({'n': n, 'evento': o['evento'], 'parte': pid, 'accion': o['accion'], 'fuente': pub['archivo'], 'paginas': o['pagina'],
                          'metodo': pub['texto_por'], 'resultado': 'coincide' if ok else 'revisar', 'parrafos': res})
        texto = list(o['texto'])
        if o['accion'] in ('agregar_encabezado', 'cambiar_encabezado'):     # estructura: libro, título, capítulo, sección…
            h = {k: v for k, v in o['encabezado'].items() if v is not None}
            if o['accion'] == 'agregar_encabezado':
                if pid in por_id: error('%s ya existe' % pid)
                q = {'tipo': 'h', 'id': pid, **h}; ancla = o.get('despues_de')
                if ancla not in por_id: error('%s: no existe %s para insertar a continuación' % (pid, ancla))
                partes.insert(partes.index(por_id[ancla]) + 1, q); por_id[pid] = q
            else:
                q = por_id.get(pid) or error('%s no existe en la base' % pid)
                if q['tipo'] != 'h': error('%s no es un encabezado' % pid)
                q.update(h)
            if not ok: R(pid)['pend'] = True
            continue
        if o['accion'] == 'agregar_parte':
            q = {'tipo': 'art', 'id': pid, 'num': o['nueva_parte']['num'], 'p': texto, 'zona': o['nueva_parte']['zona']}
            for k in ('et', 'tit'):
                if o['nueva_parte'].get(k): q[k] = o['nueva_parte'][k]
            if pid in por_id: error('%s ya existe' % pid)
            ancla = o['nueva_parte'].get('despues_de')
            if ancla:                     # a continuación de un artículo concreto (leyes reformatorias del COIP y similares)
                if ancla not in por_id: error('%s: no existe %s para insertar a continuación' % (pid, ancla))
                partes.insert(partes.index(por_id[ancla]) + 1, q)
            else: insertar_parte(partes, q)
            por_id[pid] = q
        else:
            p = por_id.get(pid) or error('%s no existe en la base' % pid)
            if o['accion'] == 'sustituir_articulo':
                p['p'] = texto; reg[pid]['parrafos'] = []
                if o.get('tit'): p['tit'] = o['tit']
                p.pop('derogado', None)
            elif o['accion'] == 'sustituir_parrafos':
                ix = o['parrafos']
                if ix != list(range(ix[0], ix[-1] + 1)) or ix[-1] >= len(p['p']): error('%s: párrafos %s no válidos' % (pid, ix))
                p['p'][ix[0]:ix[-1] + 1] = texto
                reg[pid]['parrafos'] = [f for f in reg[pid]['parrafos'] if not ix[0] <= f['i'] <= ix[-1]]
            elif o['accion'] == 'agregar_parrafos':
                k = o['despues_de_parrafo']
                if k >= len(p['p']): error('%s: no tiene párrafo %d' % (pid, k))
                p['p'][k + 1:k + 1] = texto
            elif o['accion'] == 'suprimir_parrafos':
                ix = o['parrafos']
                if ix != list(range(ix[0], ix[-1] + 1)) or ix[-1] >= len(p['p']): error('%s: párrafos %s no válidos' % (pid, ix))
                del p['p'][ix[0]:ix[-1] + 1]
                reg[pid]['parrafos'] = [f for f in reg[pid]['parrafos'] if not ix[0] <= f['i'] <= ix[-1]]
            elif o['accion'] == 'cambiar_epigrafe':      # el texto verificado es el epígrafe nuevo
                p['tit'] = o['tit']
            elif o['accion'] == 'derogar_articulo':
                p['p'] = []; p['derogado'] = True; reg[pid]['parrafos'] = []
            else: error('acción desconocida %s' % o['accion'])
        R(pid)['reformas'].append((o['evento'], ACCION[o['accion']], evid))
        R(pid)['av'] += o.get('advertencias', [])
        if o.get('nota'): R(pid)['nl'].append(o['nota'])
        if not ok: R(pid)['pend'] = True
        if pub['texto_por'] == 'ocr':
            R(pid)['av'].append('Texto de la reforma tomado de páginas escaneadas y cotejado con su OCR (similitud %s)'
                                % ', '.join(('%.3f' % r['similitud']).replace('.', ',') for r in res))

    # ---- 3 bis. erratas de la propia publicación oficial: solo se corrigen con aprobación humana registrada ----
    for er in ops_doc.get('erratas_oficiales', []):
        p = por_id.get(er['parte']) or error('errata: %s no existe' % er['parte'])
        x = p['p'][er['parrafo']]
        if er.get('aprobada'):
            if x.count(er['imprime']) != 1: error('errata de %s: «%s» no aparece una sola vez' % (er['parte'], er['imprime']))
            p['p'][er['parrafo']] = x.replace(er['imprime'], er['propuesta'])
            R(er['parte'])['nl'].append('Párrafo %d: el %s (pág. %s) imprime «%s»; Lex Studium corrige la errata («%s»).'
                                        % (er['parrafo'] + 1, ops_doc['original']['edicion'], er['pagina'], er['imprime'], er['propuesta']))
        elif er['imprime'] not in x:
            error('errata de %s: «%s» ya no está en el texto' % (er['parte'], er['imprime']))

    # ---- 4. comparación con la edición de consulta (solo informe privado) ----
    consulta = comparar_consulta(partes, cand) if cand else {'disponible': False}

    # ---- reformas conocidas que no se aplicaron (reformar.py): el artículo queda pendiente ----
    for x in ops_doc.get('no_aplicadas', []):
        if x['parte'] not in {p['id'] for p in partes}: continue
        g = R(x['parte']); g['pend'] = True; g['noap'] = True
        ev = eventos.get(x['evento'], {}); pb = (ev.get('publicaciones') or [{}])[0]
        g['av'].append('Reforma no aplicada automáticamente (revisión humana): %s (%s) — «%s» — motivo: %s'
                       % (ev.get('titulo', x['evento']), pb.get('edicion', ''), x['instruccion'], x['detalle']))

    # ---- 5. dimensiones, referencias y avisos ----
    sent = {}
    for s in ops_doc.get('sentencias', []):
        for pid in s['partes']: sent.setdefault(pid, []).append(s)
    cnj = {}
    for r in ops_doc.get('resoluciones_cnj', []):
        for pid in r['partes']: cnj.setdefault(pid, []).append(r)
    salida, por = [], {d: {} for d in DIMENSIONES}
    for p in partes:
        if p['tipo'] == 'h':
            salida.append({k: p[k] for k in ('tipo', 'id', 'nivel', 'rotulo', 'nombre', 'editorial') if k in p}); continue
        g = reg.get(p['id'], {'parrafos': [], 'reformas': [], 'av': [], 'nl': [], 'pend': False})
        reformada = bool(g['reformas'])
        if g['pend'] or any(f['estado'] in ('no_hallado', 'lectura_oficial_por_confirmar') for f in g['parrafos']): texto = 'pendiente'
        elif reformada: texto = 'reformado_coincide'
        else: texto = 'original_comprobado'
        dim = {'texto': texto,
               'reformas': ('coinciden_fuentes' if all(e in ('cotejada', 'cotejada_ocr') for _, _, e in g['reformas']) and not g['pend'] else 'por_cotejar')
                           if reformada else ('por_cotejar' if g.get('noap') else 'sin_reformas_registradas'),
               'vigencia': 'no_comprobada', 'derogacion': 'posible' if p.get('derogado') else 'sin_indicios',
               'jurisprudencia': 'posible_afectacion' if p['id'] in sent or p['id'] in cnj else 'sin_indicios'}
        q = {k: p[k] for k in ('tipo', 'id', 'num', 'tit', 'p', 'zona', 'et', 'pag') if k in p}
        q['d'] = dim; q['tx'] = 'oficial'
        rf = []
        for evn, acc, e in g['reformas']:
            ev = eventos[evn]; pb = ev['publicaciones'][0]
            rf.append({'a': acc, 't': '%s (%s, %s)' % (ev['titulo'], pb['edicion'], fecha_larga(pb['fecha'])), 'f': ev.get('vigencia_desde') or pb['fecha'],
                       'e': e, **({'u': pb['url']} if pb.get('url') else {})})
        for s in sent.get(p['id'], []):
            if any(evn == s['id'] for evn, _, _ in g['reformas']): continue      # su efecto en el texto ya figura entre las reformas
            pb = s['publicacion']
            rf.append({'a': 'sentencia o dictamen', 't': 'Corte Constitucional, %s: %s%s' % (s['id'], s['efecto'].rstrip('.'),
                       ' (%s, %s)' % (pb['edicion'], fecha_larga(pb['fecha'])) if pb.get('fecha') else ' (%s)' % pb['edicion']),
                       'e': 'edicion_localizada' if pb.get('sha256') else 'sin_verificar', **({'u': pb['url']} if pb.get('url') else {})})
        if rf: q['rf'] = rf
        # anotaciones jurisprudenciales (Corte Constitucional) y resoluciones de la Corte Nacional: separadas del texto
        # normativo («p») y de las notas editoriales («nl»); no cambian la letra
        jp = anotaciones_cc(p['id'], sent.get(p['id'], []))
        if jp: q['jp'] = jp
        cn = [anotacion_cnj(r, p['id']) for r in cnj.get(p['id'], [])]
        if cn: q['cnj'] = cn
        av = list(g['av'])
        if reformada and p.get('pag') and any(e != 'ref-2011' for e, _, _ in g['reformas']):
            av.append('La vista Original muestra la %s, anterior a esta reforma'
                      % ('edición oficial de 2011' if norma == 'n1' else ops_doc['base'].get('original_corto', 'edición oficial')))
        lect = [d for f in g['parrafos'] if f['estado'] == 'lectura_oficial' for d in f['aplicadas']]
        if lect:
            av.append('Se sigue la lectura del Registro Oficial donde la edición base difiere en la transcripción: %s'
                      % '; '.join('«%s» por «%s»' % (d['base'], d['oficial']) for d in lect[:6]) + (' y %d más' % (len(lect) - 6) if len(lect) > 6 else ''))
        if av: q['av'] = av
        if g['nl']: q['nl'] = ' '.join(g['nl'])
        salida.append(q)
        for k, v in dim.items(): por[k].setdefault(v, []).append(p['id'])

    # ---- integridad ----
    ids = [p['id'] for p in salida]
    rep = sorted({i for i in ids if ids.count(i) > 1})
    if rep: error('identificadores repetidos %s' % rep)
    hu = buscar(salida)
    if hu: error('huellas editoriales en el texto: %s' % [(a, b) for a, b, _ in hu[:20]])
    vacias = [p['id'] for p in salida if p['tipo'] == 'art' and not p['p'] and p.get('d', {}).get('derogacion') not in ('posible', 'comprobada')]
    if vacias: error('partes sin texto: %s' % vacias)

    # ---- pendientes ----
    pend = []
    for dimn, valor, txt in [('texto', 'pendiente', 'Texto por confirmar: lecturas distintas entre la edición base y el Registro Oficial, notas retiradas, reformas con advertencias o reformas conocidas que no se aplicaron'),
                             ('texto', 'reformado_coincide', 'Coinciden con el texto oficial de sus reformas: confirmar en la revisión editorial'),
                             ('reformas', 'por_cotejar', 'Reformas con advertencias o sin cotejo completo'),
                             ('jurisprudencia', 'posible_afectacion', 'Sentencias o dictámenes constitucionales relacionados: comprobar su efecto en el texto'),
                             ('vigencia', 'no_comprobada', 'Vigencia no comprobada')]:
        if por[dimn].get(valor): pend.append({'tipo': dimn, 'estado': valor, 'texto': txt, 'partes': por[dimn][valor]})
    for o in ops:
        for a in o.get('advertencias', []):
            pend.append({'tipo': 'reforma', 'parte': o['parte'], 'texto': a})
    for e in ops_doc['eventos']:
        if e.get('nota'): pend.append({'tipo': 'evento', 'texto': '%s: %s' % (e['titulo'], e['nota'])})
    for er in ops_doc.get('erratas_oficiales', []):
        if not er.get('aprobada'):
            pend.append({'tipo': 'decision', 'parte': er['parte'], 'texto': 'Errata del texto oficial: «%s» → «%s» (%s). Sin aprobar: se reproduce como lo imprime el Registro Oficial'
                         % (er['imprime'], er['propuesta'], er['motivo'])})
    for s in ops_doc.get('sentencias', []):
        if not s['partes']: pend.append({'tipo': 'jurisprudencia', 'texto': 'Corte Constitucional, %s: %s' % (s['id'], s['efecto'])})
        if s.get('decision_pendiente'):
            pend.append({'tipo': 'decision', 'parte': (s['partes'] or [None])[0],
                         'texto': 'Corte Constitucional, %s: %s' % (s['id'], s['decision_pendiente'])})
    pend.append({'tipo': 'busqueda', 'texto': 'Alcance de la búsqueda de reformas: %s. %s' % (ops_doc['busqueda']['alcance'], ops_doc['busqueda']['limite'])})

    # ---- metadatos y versiones ----
    ult = max((e.get('vigencia_desde') or e['fecha'] for e in ops_doc['eventos'] if e.get('estado') not in ('sin_cambios', 'sin_efecto', 'incorporado_en_base')), default=None)
    ult_ev = max((e for e in ops_doc['eventos'] if e.get('estado') not in ('sin_cambios', 'sin_efecto')), key=lambda e: e['publicaciones'][0]['fecha'])
    corte = ('Incorpora las reformas publicadas en el Registro Oficial hasta el %s (%s, %s); búsqueda de reformas hasta el %s'
             % (fecha_larga(ult_ev['publicaciones'][0]['fecha']), ult_ev['titulo'], ult_ev['publicaciones'][0]['edicion'], fecha_larga(ops_doc['busqueda']['fecha'])))
    base = 'biblioteca/compilaciones/%s/' % norma
    pubi = ops_doc['publicacion']
    fuente = {'tipo': 'compilacion', 'editor': 'Lex Studium (compilación no oficial)', 'documento': orig['url'],
              'publicacion': '%s, %s' % (pubi['registro'], fecha_larga(pubi['fecha'])), 'corte': corte,
              'aviso_titulo': AVISO_BORRADOR,
              'aviso': 'Borrador interno de Lex Studium para la revisión editorial. Texto de la publicación original y de las reformas '
                       'publicadas en el Registro Oficial; no sustituye al Registro Oficial. La vista Original muestra la %s. '
                       'Cada artículo indica por separado la autenticidad de su texto, sus reformas, su vigencia y las sentencias relacionadas.'
                       % ('edición oficial de la Asamblea Nacional de 2011 (sin las reformas posteriores)' if norma == 'n1'
                          else ops_doc['base'].get('original_desc', 'edición oficial de la que parte la compilación, sin sus reformas posteriores')),
              'original': ops_doc['base']['original'], 'fuentes': base + 'fuentes.json', 'informe': base + 'informe.json',
              # qué es la vista Original y el texto de la ficha (?n=): la edición oficial de la que parte la compilación, sin sus reformas posteriores
              'original_desc': ops_doc['base'].get('original_desc', 'edición oficial de la que parte la compilación, sin sus reformas posteriores'),
              'original_corto': ops_doc['base'].get('original_corto', 'edición oficial')}
    evid = dict(EVIDENCIA, cotejada_ocr=EVIDENCIA_OCR)
    fuentes = {
        'norma': norma, 'titulo': base_doc['titulo'],
        'nota': 'Fuentes de esta compilación no oficial de Lex Studium: la publicación original y las publicaciones oficiales de sus reformas, '
                'con la huella sha256 de cada documento. La edición de consulta (comercial) no se publica ni se reproduce.',
        'publicacion': pubi,
        'base': {k: ops_doc['base'][k] for k in ('descripcion', 'url', 'corte')},
        'fuentes_oficiales': [{'registro': orig['edicion'], 'fecha': orig['fecha'], 'estado': 'disponible', 'url': orig['url'], 'sha256': orig['sha256'],
                               'uso': 'publicación original: cotejo de cada párrafo'}] +
                             [{'registro': pb['edicion'], 'fecha': pb['fecha'], 'estado': 'disponible', 'url': pb['url'], 'sha256': pb['sha256'],
                               'uso': '%s · %s' % (e['titulo'], pb['contenido']), 'metodo': pb['texto_por']}
                              for e in ops_doc['eventos'] for pb in e['publicaciones']],
        'eventos': [{k: e[k] for k in ('id', 'fecha', 'tipo', 'titulo', 'estado', 'vigencia_desde', 'nota', 'partes') if k in e} for e in ops_doc['eventos']],
        'sentencias': [{k: s[k] for k in ('id', 'fecha', 'tipo', 'partes', 'efecto')} | {'publicacion': s['publicacion'].get('edicion')} for s in ops_doc.get('sentencias', [])],
        'consulta': {'descripcion': 'Edición comercial de consulta (no se publica)', 'sha256': (cand or {}).get('consulta', {}).get('sha256', '')},
        'reformas_citadas': [], 'busqueda_registro_oficial': ops_doc['busqueda'], 'evidencia': evid,
    }
    resumen = {k: {v: len(x) for v, x in sorted(vs.items())} for k, vs in por.items()}
    h = huella({'partes': salida, 'fuente': fuente, 'fuentes': fuentes, 'pendientes': pend})
    dest = borradores() / norma
    hist = leer_json(dest / 'historial.json', {'norma': norma, 'versiones': []})
    hist['nota'] = ('Cada versión del borrador se conserva: la última en texto.json; las anteriores en v/<versión>.json. '
                    'La aprobación editorial de la persona responsable (nivel A) se registra en datos/decisiones.json (revisado_por, aprobado_el, versión y huella); no equivale a una revisión jurídica profesional.')
    previa = hist['versiones'][-1] if hist['versiones'] else None
    cot = {'norma': norma, 'fecha': fecha, 'resumen_cotejo_base': dict(resumen_cotejo), 'comprobaciones_2011': comprob, 'operaciones': verif_ops,
           'base_por_parte': {k: v['parrafos'] for k, v in reg.items() if any(f['estado'] != 'literal' for f in v['parrafos'])},
           'consulta': consulta, 'fuentes_usadas': FU.usadas}
    escribir_json(dest / 'cotejo.json', cot)
    if previa and previa['huella'] == h:
        print('%s · sin cambios respecto de la versión %s' % (norma, previa['version'])); return
    version = (previa['version'] + 1) if previa else 1
    cambios = {}
    if previa:
        viejo = leer_json(dest / 'texto.json')
        (dest / 'v').mkdir(parents=True, exist_ok=True)
        shutil.copyfile(dest / 'texto.json', dest / 'v' / ('%d.json' % previa['version']))
        previa['archivo'] = 'v/%d.json' % previa['version']
        A = {p['id']: p for p in viejo['partes']}; B = {p['id']: p for p in salida}
        cambios = {'agregadas': [i for i in B if i not in A], 'eliminadas': [i for i in A if i not in B],
                   'texto_modificado': [i for i in B if i in A and A[i].get('p') != B[i].get('p')],
                   'estado_modificado': [i for i in B if i in A and A[i].get('d') != B[i].get('d')]}
    pdf = '%s-lex-v%d.pdf' % (norma, version)
    fuente['pdf'] = base + pdf
    texto = {'id': norma, 'titulo': base_doc['titulo'], 'version': version, 'fuente': fuente,
             'compilacion': {'version': version, 'fecha': fecha, 'huella': h, 'estado_revision': 'borrador', 'borrador': AVISO_BORRADOR,
                             'resumen': resumen, 'pendientes': len(pend), 'dimensiones': DIMENSIONES, 'evidencia': evid,
                             'metodo': 'edicion_oficial_mas_reformas', 'ultima_reforma_incorporada': ult},
             'partes': salida, 'notas_pie': {}, 'notas_anexo': {}}
    integ = {'huellas_editoriales': 0, 'identificadores_repetidos': 0, 'numeracion': {'ultimo': max(int(str(p['num']).split('.')[0]) for p in salida if p['tipo'] == 'art' and p.get('zona') == 'cuerpo' and str(p['num']).split('.')[0].isdigit())}}
    hist['versiones'].append({'version': version, 'fecha': fecha, 'huella': h, 'archivo': 'texto.json', 'pdf': pdf, 'corte': corte,
                              'resumen': resumen, 'pendientes': len(pend), 'cambios': cambios, 'integridad': integ,
                              'fuentes_sha256': {k: v['sha256'] for k, v in FU.usadas.items()}, 'estado_revision': 'borrador'})
    informe = {'norma': norma, 'titulo': base_doc['titulo'], 'version': version, 'fecha': fecha, 'huella': h, 'estado_revision': 'borrador',
               'aviso': AVISO_BORRADOR, 'resumen': resumen, 'integridad': integ, 'pendientes': pend,
               'cotejo': {'base': dict(resumen_cotejo), 'comprobaciones_2011': comprob,
                          'operaciones': [{k: v for k, v in o.items() if k != 'parrafos'} | {'similitud_minima': min((r['similitud'] for r in o.get('parrafos', [])), default=None)} for o in verif_ops],
                          'consulta': {k: v for k, v in consulta.items() if k != 'detalle'}}}
    escribir_json(dest / 'texto.json', texto, compacto=True)
    escribir_json(dest / 'fuentes.json', fuentes)
    escribir_json(dest / 'historial.json', hist)
    escribir_json(dest / 'informe.json', informe)
    escribir_md(dest / 'informe.md', texto, informe, fuentes, cot)
    print('%s · borrador v%d · texto: %s · %d pendientes' % (norma, version, ', '.join('%s %d' % kv for kv in resumen['texto'].items()), len(pend)))


def insertar_parte(partes, q):
    """Disposiciones generales: antes de las transitorias, con su encabezado. Otras zonas nuevas: al final, con encabezado propio.
    Esos encabezados los redacta Lex Studium (no figuran en ninguna publicación oficial): llevan la marca «editorial»."""
    z = q['zona']
    ult = max((i for i, p in enumerate(partes) if p.get('zona') == z), default=None)
    if ult is not None: partes.insert(ult + 1, q); return
    if z == 'dg':
        i = next(i for i, p in enumerate(partes) if p.get('zona') == 'dt')
        while i > 0 and partes[i - 1]['tipo'] == 'h': i -= 1
        partes[i:i] = [{'tipo': 'h', 'id': 'h-dg', 'nivel': 1, 'rotulo': 'Disposiciones generales', 'nombre': '', 'editorial': True}, q]
    else:
        partes += [{'tipo': 'h', 'id': 'h-%s' % z, 'nivel': 1, 'rotulo': 'Disposiciones de la reforma parcial de 2024 (artículo 158)',
                    'nombre': '', 'editorial': True}, q]


def comparar_consulta(partes, cand):
    """Diferencias con la edición de consulta, por parte y por clase (no se copia nada de ella)."""
    C = {p['id']: p for p in cand['partes'] if p['tipo'] != 'h'}
    det, cl, sin = {}, Counter(), []
    for p in partes:
        if p['tipo'] != 'art': continue
        c = C.get(p['id'])
        if not c: sin.append(p['id']); continue
        a, b = ' '.join(p['p']), ' '.join(c['p'])
        if comparable(a) == comparable(b): cl['identica'] += 1; continue
        d = diferencias(a, b)
        clases = Counter(x['clase'] for x in d)
        tipo = 'tipografica' if set(clases) <= TIPOGRAFICAS else 'sustantiva'
        cl[tipo] += 1
        det[p['id']] = {'tipo': tipo, 'clases': dict(clases), 'n': len(d), 'muestra': [{'compilacion': x['base'][:160], 'consulta': x['oficial'][:160], 'clase': x['clase']} for x in d[:8]]}
    solo_consulta = [i for i in C if i not in {p['id'] for p in partes}]
    return {'disponible': True, 'resumen': dict(cl), 'sin_par_en_consulta': sin, 'solo_en_consulta': solo_consulta,
            'sustantivas': sorted(k for k, v in det.items() if v['tipo'] == 'sustantiva'), 'detalle': det}


def escribir_md(ruta, T, inf, fu, cot):
    L = ['# %s · borrador de compilación de Lex Studium' % T['titulo'], '', '**%s**' % AVISO_BORRADOR, '',
         '> Generado por `scripts/compilacion/aplicar.py`. Versión %d, %s. Huella `%s`. Estado de la revisión editorial: **borrador**.'
         % (inf['version'], inf['fecha'], inf['huella'][:16]), '',
         '- Publicación: %s' % T['fuente']['publicacion'], '- Corte: %s' % T['fuente']['corte'], '',
         '## Cotejo de la edición base con el Registro Oficial', '']
    for k, v in sorted(inf['cotejo']['base'].items()): L.append('- %s: %d párrafos' % (k, v))
    L += ['', '## Reformas incorporadas en la base (%s)' % ('2011' if cot.get('norma') == 'n1' else 'comprobaciones de la edición base'), '']
    for c in inf['cotejo']['comprobaciones_2011']: L.append('- %s · %s: %s' % (c['parte'], c['instruccion'], c['resultado']))
    L += ['', '## Operaciones de reforma', '', '| Parte | Acción | Fuente | Método | Resultado | Similitud mínima |', '|---|---|---|---|---|---|']
    for o in inf['cotejo']['operaciones']:
        L.append('| %s | %s | %s | %s | %s | %s |' % (o['parte'], o['accion'], o.get('fuente', ''), o.get('metodo', ''), o['resultado'], o.get('similitud_minima') or ''))
    L += ['', '## Estado de las partes, por dimensión', '']
    for dim, vs in inf['resumen'].items():
        L.append('- **%s**: %s' % (dim, ', '.join('%s %d' % kv for kv in vs.items())))
    c = inf['cotejo']['consulta']
    if c.get('disponible'):
        L += ['', '## Comparación con la edición de consulta (privada)', '', '- Resumen: %s' % c['resumen'],
              '- Partes sin par en la consulta: %s' % (', '.join(c['sin_par_en_consulta']) or 'ninguna'),
              '- Diferencias sustantivas: %s' % (', '.join(c['sustantivas']) or 'ninguna')]
    anot = [(q, a) for q in T['partes'] for a in q.get('jp', [])]
    if anot:
        L += ['', '## Anotaciones de la Corte Constitucional (separadas del texto normativo)', '',
              '| Parte | Sentencia | Causa | Clase | Disposición | Alcance subjetivo | Efectos en el tiempo |', '|---|---|---|---|---|---|---|']
        for q, a in anot:
            L.append('| %s | %s (%s) | %s | %s | %s | %s | %s |' % (q['id'], a['s'], a['f'], a.get('c', ''), a['kn'], a['disp'], a.get('as', ''), a.get('et', '')))
    anot = [(q, a) for q in T['partes'] for a in q.get('cnj', [])]
    if anot:
        L += ['', '## Resoluciones y precedentes de la Corte Nacional de Justicia (separados del texto legal)', '',
              '| Parte | Resolución | Clase | Disposición | Aplicabilidad actual |', '|---|---|---|---|---|']
        for q, a in anot:
            L.append('| %s | %s (%s) | %s | %s | %s |' % (q['id'], a['r'], a['f'], a['kn'], a['disp'], a['ap']))
    L += ['', '## Pendiente de verificación', '']
    for x in inf['pendientes']:
        ps = x.get('partes') or ([x['parte']] if x.get('parte') else [])
        L.append('- **%s**: %s%s' % (x['tipo'], x['texto'].rstrip('.'), '. Partes: %s' % ', '.join(ps[:30]) + (' y %d más' % (len(ps) - 30) if len(ps) > 30 else '') if ps else ''))
    L += ['', '## Fuentes oficiales', '']
    for f in fu['fuentes_oficiales']:
        L.append('- %s, %s · %s · sha256 `%s`' % (f['registro'], f['fecha'], f.get('uso', ''), (f.get('sha256') or '')[:16]))
    Path(ruta).write_text('\n'.join(L) + '\n', encoding='utf-8')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('norma'); ap.add_argument('--fecha', default=datetime.date.today().isoformat())
    a = ap.parse_args()
    if not FECHA.fullmatch(a.fecha): sys.exit('--fecha debe ser AAAA-MM-DD')
    principal(a.norma, a.fecha)
