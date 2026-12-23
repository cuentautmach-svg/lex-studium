"""Lista breve de decisiones humanas de una compilación hecha con reformar.py + aplicar.py.

Uso:  python3 scripts/compilacion/decisiones.py <norma>

Lee   lex-studium-interno/trabajo/reformas-auto/<norma>-leyes.json      leyes, exclusiones y sentencias registradas
      lex-studium-interno/trabajo/reformas-auto/<norma>-registro.json   cómo se interpretó cada instrucción
      lex-studium-interno/borradores/<norma>/informe.json               advertencias del borrador
      lex-studium-interno/trabajo/candidatos/<norma>.json               (opcional) edición auxiliar de consulta
Escribe lex-studium-interno/borradores/<norma>/decisiones.json y decisiones.md

Separa lo que exige una decisión jurídica (leyes con efecto dudoso, sentencias, instrucciones que la herramienta no
pudo aplicar) de lo que solo pide una comprobación de lectura. Cada punto lleva su fuente oficial, la página, el texto
de la instrucción y la explicación. No resuelve nada: solo ordena lo pendiente.
"""
import argparse, json, re, subprocess, sys
from collections import Counter, defaultdict
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import privado, leer_json, escribir_json
import instrucciones as I

INTERNO = privado().parent


def paginas_texto(ley):
    """Texto de cada página de la ley (capa de texto o, si está escaneada, su OCR guardado)."""
    if ley.get('ocr_sha256'):
        r = leer_json(INTERNO / 'ocr' / 'resultados' / ('%s.json' % ley['ocr_sha256']))
        return [p.get('texto') or '' for p in r['paginas']]
    ruta = INTERNO / 'oficiales' / ley['archivo']
    if ruta.suffix != '.pdf': return []
    t = subprocess.run(['pdftotext', '-enc', 'UTF-8', '-raw', str(ruta), '-'], capture_output=True, text=True,
                       errors='replace').stdout.split('\f')
    if sum(len(x.strip()) > 800 for x in t) < 0.6 * max(1, len(t)):
        from comun import sha256
        ocr = INTERNO / 'ocr' / 'resultados' / ('%s.json' % sha256(ruta))
        if ocr.exists(): return [p.get('texto') or '' for p in leer_json(ocr)['paginas']]
    return t


def pagina_de(textos, instruccion):
    """Página (1…) donde empieza la instrucción: se busca su comienzo (hasta la primera cita) en el texto de cada página."""
    clave = re.sub(r'\W+', ' ', I.llano(instruccion.split('“')[0])).strip()[:70]
    if len(clave) < 20: return None
    planas = [re.sub(r'\W+', ' ', I.llano(t)) for t in textos]
    for n in (70, 50, 35):
        k = clave[:n]
        hits = [i + 1 for i, t in enumerate(planas) if k in t]
        if hits: return hits[0]
    return None


MOTIVO = [
    (r'^revertida|^no se aplica: otra parte', 'Otra parte de la misma subinstrucción no se pudo aplicar; para no dejar la reforma a medias, no se aplicó ninguna parte.'),
    (r'inciso ambiguo', 'El artículo tiene números y la instrucción señala un inciso por su orden: no se puede saber con certeza si los números cuentan como incisos.'),
    (r'no existe el art', 'El artículo que la instrucción reforma no existe en el texto compilado hasta esa fecha (puede depender de otra reforma no incorporada o de una numeración distinta).'),
    (r'no existe', 'El número, literal o inciso que señala la instrucción no existe en el artículo compilado hasta esa fecha.'),
    (r'no se halla', 'La frase que la instrucción manda sustituir o suprimir no aparece en el artículo compilado (otra reforma pudo cambiarla antes, o el OCR la leyó mal).'),
    (r'sin artículo', 'La instrucción no se refiere a un artículo (disposiciones generales o transitorias, títulos, capítulos o secciones) o no lo nombra.'),
    (r'no_interpretada', 'La redacción de la instrucción no permite determinar de forma inequívoca la operación; no se adivina.'),
    (r'sin cabecera', 'El texto que se agrega no empieza con una cabecera de artículo reconocible (puede ser una sección o parágrafo).'),
    (r'ya existe', 'La instrucción agrega un artículo con un número que ya existe en el texto compilado.'),
    (r'sustituto es del art', 'El texto sustituto lleva la cabecera de otro artículo: posible error de la publicación o del OCR.'),
]


def motivo(detalle):
    for rx, m in MOTIVO:
        if re.search(rx, detalle or ''): return m
    return 'No se pudo aplicar automáticamente: %s.' % (detalle or 'sin detalle')


def principal(norma):
    cfg = leer_json(INTERNO / 'trabajo' / 'reformas-auto' / ('%s-leyes.json' % norma))
    reg = leer_json(INTERNO / 'trabajo' / 'reformas-auto' / ('%s-registro.json' % norma))
    inf = leer_json(INTERNO / 'borradores' / norma / 'informe.json')
    leyes = {l['id']: l for l in cfg['leyes']}
    juridicas, lectura, sin_texto = [], [], []

    # 1. leyes cuyo efecto depende de una sentencia: decisión jurídica
    for l in cfg['leyes']:
        se = l.get('sin_efecto')
        if se and se.get('requiere_decision'):
            f = se.get('fuente') or {}
            juridicas.append({'tipo': 'ley_afectada_por_sentencia', 'ley': l['titulo'], 'edicion': l['edicion'], 'fecha': l['fecha'],
                              'fuente': f.get('archivo'), 'pagina': f.get('pagina_pdf'), 'texto': f.get('texto'),
                              'explicacion': se['motivo'] + '.', 'propuesta': se.get('propuesta')})

    # 2. sentencias registradas (verificadas) y sentencias que cita la edición auxiliar (sin verificar)
    # (las sentencias registradas usan «id»; las que ya tienen su efecto aplicado se listan aparte, y solo las que dejan una
    #  decisión pendiente pasan a decisiones jurídicas)
    aplicadas = []
    for s in cfg.get('sentencias', []):
        sid = s.get('id') or s.get('sentencia')
        pub = s.get('publicacion') or {}
        if s.get('decision_pendiente'):
            juridicas.append({'tipo': 'sentencia', 'sentencia': sid, 'edicion': pub.get('edicion', ''), 'fuente': pub.get('archivo'),
                              'pagina': pub.get('pagina_pdf'), 'texto': (s.get('efecto') or '')[:400],
                              'explicacion': s['decision_pendiente'], 'propuesta': s.get('nota', '')})
        else:
            aplicadas.append({'sentencia': sid, 'partes': s.get('partes', []), 'efecto': s.get('efecto', '')})
    cand = INTERNO / 'trabajo' / 'candidatos' / ('%s.json' % norma)
    citadas = defaultdict(set)
    if cand.exists():
        for p in leer_json(cand)['partes']:
            for m in re.finditer(r'\b(\d{1,4}-\d{2}-(?:IN|CN|SIN-CC|SCN-CC|SEP-CC)(?:/\d{2})?)', json.dumps(p, ensure_ascii=False)):
                citadas[m.group(1)].add(p.get('id'))
    ya = {s.get('id') or s.get('sentencia') for s in cfg.get('sentencias', [])} | {
        m.group(1) for l in cfg['leyes'] if l.get('sin_efecto') for m in [re.search(r'(\d{1,3}-\d{2}-IN/\d{2})', l['sin_efecto']['motivo'])] if m}
    cls = INTERNO / 'trabajo' / 'cc' / ('%s-sentencias-clasificacion.json' % norma)
    if cls.exists():
        ya |= {x['sentencia'] for x in leer_json(cls).get('sentencias', [])}
    pend_sent = sorted(k for k in citadas if k not in ya)

    # 3. instrucciones no aplicadas
    textos = {}
    for r in reg['leyes']:
        l = leyes.get(r['ley'])
        if not l: continue
        for i in r['instrucciones']:
            if i.get('resultado') != 'no_aplicada': continue
            if r['ley'] not in textos: textos[r['ley']] = paginas_texto(l)
            pg = pagina_de(textos[r['ley']], i.get('instruccion', ''))
            lectura.append({'ley': l['titulo'], 'edicion': l['edicion'], 'fecha': l['fecha'], 'fuente': l['archivo'],
                            'metodo': r.get('metodo'), 'pagina': pg, 'etiqueta': i.get('etiqueta'), 'articulo': i.get('articulo'),
                            'instruccion': i.get('instruccion'), 'detalle': i.get('detalle'), 'explicacion': ' '.join([motivo(i.get('detalle'))] + [x[0].upper() + x[1:] + '.' for x in i.get('advertencias') or []])})
        if r.get('estado', '').startswith('sin_texto'): sin_texto.append(l['titulo'])

    # 4. advertencias de ubicación del borrador (no son decisiones: comprobación de lectura)
    avis = Counter(); arts = defaultdict(set)
    for p in inf.get('pendientes', []):
        if p.get('tipo') == 'reforma' and p.get('parte'):
            avis[p['texto']] += 1; arts[p['texto']].add(p['parte'])

    out = {'norma': norma, 'titulo': cfg['titulo'], 'version_borrador': inf.get('version'), 'huella_borrador': inf.get('huella'),
           'decisiones_juridicas': juridicas, 'sentencias_por_verificar': [{'sentencia': k, 'partes_segun_edicion_auxiliar': sorted(citadas[k])} for k in pend_sent],
           'instrucciones_no_aplicadas': lectura, 'leyes_sin_texto': sin_texto,
           'advertencias_de_ubicacion': [{'texto': k, 'casos': v, 'partes': sorted(arts[k])} for k, v in avis.most_common()],
           'excluidas': cfg.get('excluidas', []), 'busqueda': cfg.get('busqueda')}
    escribir_json(INTERNO / 'borradores' / norma / 'decisiones.json', out)

    L = ['# %s · decisiones humanas del borrador v%s' % (cfg['titulo'], inf.get('version')), '',
         '**PRIVADO · BORRADOR · NO DIFUNDIR.** Generado por `scripts/compilacion/decisiones.py`. Nada de esta lista se ha resuelto automáticamente.', '',
         '## A. Decisiones jurídicas (%d)' % len(juridicas), '']
    for k, d in enumerate(juridicas, 1):
        L += ['### A%d. %s' % (k, d.get('ley') or d.get('sentencia')), '',
              '- Fuente: %s, página %s del PDF (`%s`)' % (d.get('edicion', ''), d.get('pagina') or '¿?', d.get('fuente')),
              '- Texto: «%s»' % d.get('texto', ''), '- Explicación: %s' % d.get('explicacion', ''),
              '- Propuesta (no aplicada como decisión: requiere aprobación): %s' % d.get('propuesta', ''), '']
    L += ['## A bis. Sentencias con efecto ya aplicado al texto (%d)' % len(aplicadas), '']
    L += ['- **%s** (%s): %s' % (x['sentencia'], ', '.join(x['partes'][:6]), x['efecto'][:220]) for x in aplicadas] + ['']
    L += ['## B. Sentencias de la Corte Constitucional por verificar (%d)' % len(pend_sent), '',
          'La edición auxiliar de consulta cita estas sentencias. Ninguna se ha aplicado: hay que localizar cada una en la Edición '
          'Constitucional del Registro Oficial, leer su decisión y determinar qué texto del COIP expulsa, modula o interpreta. '
          'Las partes indicadas son las que la edición auxiliar relaciona con la cita (sin verificar).', '',
          '| Sentencia | Partes según la edición auxiliar |', '|---|---|']
    L += ['| %s | %s |' % (k, ', '.join(sorted(citadas[k]))) for k in pend_sent]
    L += ['', '## C. Instrucciones de reforma que la herramienta no aplicó (%d)' % len(lectura), '',
          'Hay que leer cada instrucción en su fuente y decidir cómo se incorpora. Mientras tanto, el borrador conserva el texto anterior.', '']
    for k, d in enumerate(lectura, 1):
        L += ['%d. **%s** (%s, %s) · %s, p. %s%s · art. %s' % (k, d['ley'], d['edicion'], d['fecha'], d['fuente'], d['pagina'] or '¿?',
                                                               ' (OCR)' if d['metodo'] == 'ocr' else '', d['articulo'] or '—'),
              '   - Instrucción: «%s»' % (d['instruccion'] or '').replace('\n', ' '),
              '   - Explicación: %s' % d['explicacion'], '']
    if sin_texto: L += ['## D. Leyes sin texto legible', ''] + ['- %s' % x for x in sin_texto] + ['']
    L += ['## E. Comprobaciones de lectura (no son decisiones jurídicas)', '',
          'Ubicaciones que la herramienta dedujo y conviene mirar al revisar el artículo:', '']
    L += ['- %s: %d casos (%s)' % (x['texto'], x['casos'], ', '.join(x['partes'][:12]) + ('…' if len(x['partes']) > 12 else ''))
          for x in out['advertencias_de_ubicacion']]
    if cfg.get('excluidas'):
        L += ['', '## F. Ediciones descartadas tras revisarlas', ''] + ['- `%s`: %s' % (x['archivo'], x['motivo']) for x in cfg['excluidas']]
    if cfg.get('busqueda'):
        L += ['', '## Alcance y límites de la búsqueda', '', '- %s.' % cfg['busqueda']['alcance'], '- %s.' % cfg['busqueda']['limite']]
    (INTERNO / 'borradores' / norma / 'decisiones.md').write_text('\n'.join(L) + '\n', encoding='utf-8')
    print('%s · decisiones jurídicas %d · sentencias por verificar %d · instrucciones no aplicadas %d · leyes sin texto %d'
          % (norma, len(juridicas), len(pend_sent), len(lectura), len(sin_texto)))


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('norma'); principal(a.parse_args().norma)
