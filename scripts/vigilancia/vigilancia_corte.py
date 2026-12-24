"""Vigilancia complementaria de la Corte Constitucional (buscador oficial, solo lectura).

La vigilancia del Registro Oficial reconoce en el texto de las ediciones una parte de las sentencias que declaran la
inconstitucionalidad de una norma o la condicionan (18 de 31 en la evaluación del 24-XII-2026). Esta herramienta lo
complementa consultando el buscador público de la Corte Constitucional (buscador.corteconstitucional.gob.ec), el mismo
que usa su página web, sin credenciales ni costes:

- por cada norma del catálogo, las sentencias de acción pública de inconstitucionalidad (IN) y de consulta de norma (CN)
  cuyo texto menciona su nombre, de la más reciente a la más antigua;
- para la Constitución, cuyo nombre aparece en casi todas las sentencias, las de reforma constitucional (RC) y las de
  interpretación constitucional (IC) e inconstitucionalidad por omisión (IO), sin filtro de texto.

Registra cada sentencia nueva (número, causa, tipo de acción, fechas de decisión y notificación, decisión resumida y
enlace oficial al documento) en vigilancia/corte/sentencias.jsonl y la marca «conocida» si ya figura en los registros
de jurisprudencia de Lex Studium (trabajo/cc y trabajo/constitucion). No guarda nombres de jueces ni de partes, ni el resumen de la Corte. Una
sentencia nueva NO es una afectación comprobada: hay que leer su parte resolutiva (decisión humana). Cero sentencias
nuevas no prueba que no las haya: el buscador depende de cómo la Corte indexa sus documentos (véase el informe).

Reanudable y prudente: guarda el estado tras cada norma, hace una petición cada PAUSA segundos y no consulta de nuevo
antes de DIAS_ENTRE días salvo con --forzar. Cada consulta repasa una ventana de VENTANA días anteriores a la última,
porque la Corte puede indexar una sentencia días después de su fecha de decisión.

Uso (LEX_INTERNO = repositorio privado; LEX_HERRAMIENTAS = clon de las herramientas públicas, para el catálogo):
  python3 -I .github/scripts/vigilancia_corte.py [--forzar] [--desde AAAA-MM-DD] [--max-paginas N] [--evaluar]
"""
import argparse, base64, json, os, re, sys, time, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import texto_completo as tc  # noqa: E402  (catálogo de normas y normalización)

BASE = 'https://buscador.corteconstitucional.gob.ec/buscador-externo/rest/api/sentencia/100_BUSCR_SNTNCIA'
FICHA = 'https://buscador.corteconstitucional.gob.ec/buscador-externo/rest/api/sentencia/100_OBT_FCHA_SNTNCA'
# decisiones que no alteran el ordenamiento (la demanda o la consulta no prosperan); el resto puede alterarlo y se lee su
# parte resolutiva en la ficha oficial para ver si nombra la norma
NO_ALTERA = re.compile(r'^(?:DESESTIMAR|RECHAZAR|NEGAR|INADMITIR|ARCHIVAR|ABSTENERSE|DECLARAR IMPROCEDENTE|DECLARAR EL DESISTIMIENTO|'
                       r'DECLARAR LA CONSTITUCIONALIDAD$|IMPROCEDENTE)')
DOC = 'https://esacc.corteconstitucional.gob.ec/storage/api/v1/10_DWL_FL/'
UA = 'Mozilla/5.0 (lector academico)'
PAUSA = 2.0                 # segundos entre peticiones al buscador
DIAS_ENTRE = 6              # días mínimos entre dos vigilancias completas
VENTANA = 60                # días hacia atrás desde la última consulta que se vuelven a repasar
ACCIONES = {'IN': 13, 'CN': 2, 'RC': 23, 'IC': 12, 'IO': 14}   # identificadores del buscador (comprobados el 24-XII-2026)
FILTRO = {"numSentencia": "", "numeroCausa": "", "textoSentencia": "", "motivo": "", "metadata": "", "subBusqueda": "",
          "tipoLegitimado": 0, "legitimados": "", "tipoAcciones": [], "materias": [], "intereses": [], "decisiones": [],
          "jueces": [], "derechoDemandado": [], "derechosTratado": [], "derechosVulnerado": [], "temaEspecificos": [],
          "conceptos": [], "fechaNotificacion": "", "fechaDecision": "", "sort": "desc", "precedenteAprobado": "",
          "precedentePropuesto": "", "tipoNormas": [], "asuntos": [], "analisisMerito": "", "novedad": "", "merito": "",
          "paginacion": {"page": 1, "pageSize": 20, "total": 0, "contar": True}}


def ahora(): return datetime.now(timezone.utc)


def pedir(url, f):
    dato = base64.b64encode(urllib.parse.quote(json.dumps(f, separators=(',', ':')), safe="~()*!.'").encode()).decode()
    req = urllib.request.Request(url, data=json.dumps({'dato': dato}).encode(),
                                 headers={'Content-Type': 'application/json; charset=utf-8', 'User-Agent': UA})
    for intento in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r: return json.loads(r.read().decode('utf-8'))
        except Exception:  # noqa: BLE001 — se reintenta con espera creciente; luego se propaga
            if intento == 2: raise
            time.sleep(PAUSA * (intento + 2) * 3)


def consultar(texto, acciones, pagina):
    """Una página de resultados (20, de la más reciente a la más antigua) y el total."""
    d = pedir(BASE, dict(FILTRO, textoSentencia=texto, tipoAcciones=acciones, paginacion=dict(FILTRO['paginacion'], page=pagina)))
    return d.get('dato') or [], int(d.get('totalFilas') or 0)


def decisorio(numero, norma):
    """Parte resolutiva (ficha oficial) y, si nombra la norma, un extracto breve alrededor de la primera mención."""
    d = (pedir(FICHA, {'numSentencia': numero}).get('dato') or {}).get('decision') or {}
    texto = d.get('resumenDecision') or ''
    t = tc.N(texto); m = None
    for rx in norma['re'] if norma else []:
        m = rx.search(t)
        if m: break
    return bool(texto), (t[max(0, m.start() - 160):m.end() + 40] if m else None)


def fecha_ms(v):
    return datetime.fromtimestamp(v / 1000, timezone.utc).strftime('%Y-%m-%d') if isinstance(v, (int, float)) else None


def ficha(x, norma):
    r = x.get('resolucion') or {}
    docs = []
    for d in r.get('documento') or []:
        if d.get('uuid'):
            docs.append(DOC + base64.b64encode(("{carpeta:'%s', uuid:'%s'}" % (d.get('carpeta'), d['uuid'])).encode()).decode())
    return dict(numero=r.get('numero'), norma=norma, causas=[dict(numero=c.get('numero'), codigo=c.get('codigo'), accion=c.get('tipoaccion'))
                                                             for c in r.get('causa') or []],
                fecha_decision=fecha_ms(r.get('fechadecision')), fecha_notificacion=fecha_ms(r.get('fechanotificacion')),
                decision=[d.get('resumendecision') for d in r.get('decision') or [] if d.get('resumendecision')],
                documentos=docs)


def conocidas(interno):
    """Números de sentencia que ya figuran en los registros de jurisprudencia (trabajo/cc y anotaciones)."""
    nums = set()
    for f in list((interno / 'trabajo' / 'cc').glob('*.json')) + list((interno / 'trabajo' / 'constitucion').glob('*.json')):
        try: t = f.read_text(encoding='utf-8')
        except OSError: continue
        nums |= {clave(m) for m in re.findall(r'\b0*\d{1,4}-\d{2}-[A-Z]{2,4}(?:/\d{2}|-CC)\b', t)}
    return nums


def clave(n):
    """Número normalizado: «0013-18-CN» y «13-18-CN/21» → «13-18-CN»."""
    m = re.match(r'0*(\d+)-(\d{2})-([A-Z]+)', n or '')
    return '%s-%s-%s' % (int(m.group(1)), m.group(2), m.group(3)) if m else (n or '')


def consultas(publico):
    """(consulta, norma, texto, acciones): el nombre de cada norma y, si el catálogo la abrevia («COIP»), su abreviatura."""
    out = []
    for n in tc.normas(publico):
        nombre = re.sub(r'\s*\([^)]*\)\s*$', '', n['titulo']).strip()
        if n['id'] == 'n1':                      # reforma constitucional; interpretación y omisión constitucional
            out.append((n['id'], n['id'], '', [ACCIONES['RC']]))
            out.append((n['id'] + ':IC-IO', n['id'], '', [ACCIONES['IC'], ACCIONES['IO']])); continue
        out.append((n['id'], n['id'], nombre, [ACCIONES['IN'], ACCIONES['CN']]))
        ab = re.search(r'\(([A-ZÁÉÍÓÚ]{3,})\)\s*$', n['titulo'])
        if ab: out.append((n['id'] + ':' + ab.group(1), n['id'], ab.group(1), [ACCIONES['IN'], ACCIONES['CN']]))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--forzar', action='store_true', help='consultar aunque no hayan pasado DIAS_ENTRE días')
    ap.add_argument('--desde', help='fecha de decisión mínima (por defecto, la última consulta menos VENTANA días)')
    ap.add_argument('--max-paginas', type=int, default=5)
    ap.add_argument('--evaluar', action='store_true', help='solo medir la cobertura sobre las sentencias conocidas del COIP')
    a = ap.parse_args()
    interno = Path(os.environ.get('LEX_INTERNO') or '.')
    publico = Path(os.environ['LEX_HERRAMIENTAS']) if os.environ.get('LEX_HERRAMIENTAS') else AQUI.parent.parent
    SAL = interno / 'vigilancia' / 'corte'; SAL.mkdir(parents=True, exist_ok=True)
    est_f = SAL / 'estado.json'
    est = json.loads(est_f.read_text(encoding='utf-8')) if est_f.exists() else {}
    cuota = interno / 'vigilancia' / 'cuota.json'
    if cuota.exists() and json.loads(cuota.read_text(encoding='utf-8')).get('detener'):
        print('Cuota de GitHub Actions cerca del límite: no se consulta la Corte.'); return 0
    if a.evaluar: return evaluar(interno, SAL)
    ult = est.get('ultima_completa')
    if ult and not a.forzar and ahora() - datetime.fromisoformat(ult) < timedelta(days=DIAS_ENTRE):
        print('Última vigilancia de la Corte: %s; la siguiente, a partir de %d días.' % (ult, DIAS_ENTRE)); return 0
    desde = a.desde or ((datetime.fromisoformat(ult) - timedelta(days=VENTANA)).strftime('%Y-%m-%d') if ult else
                        (ahora() - timedelta(days=VENTANA)).strftime('%Y-%m-%d'))
    vistas = {(r['numero'], r['norma']) for r in tc.leer_jsonl(SAL / 'sentencias.jsonl')} if (SAL / 'sentencias.jsonl').exists() else set()
    cono = conocidas(interno); nuevas = []; errores = []
    NOR = {n['id']: n for n in tc.normas(publico)}
    pend = est.get('pendientes') or [q[0] for q in consultas(publico)]   # reanudable: consultas que faltan en esta vuelta
    plan = {q[0]: q for q in consultas(publico)}
    print('Corte Constitucional: %d consultas pendientes · decisiones desde %s' % (len(pend), desde))
    while pend:
        qid = pend[0]; _, nid, texto, acc = plan.get(qid, (qid, None, None, None))
        if texto is None: pend.pop(0); continue
        try:
            for pag in range(1, a.max_paginas + 1):
                datos, total = consultar(texto, acc, pag); time.sleep(PAUSA)
                antiguas = 0
                for x in datos:
                    f = ficha(x, nid)
                    if (f['fecha_decision'] or '9999') < desde: antiguas += 1; continue
                    if (f['numero'], nid) in vistas: continue
                    f.update(conocida=clave(f['numero']) in cono, registrada=ahora().isoformat(timespec='seconds'))
                    neg = bool(f['decision']) and all(NO_ALTERA.match(d or '') for d in f['decision'])
                    cod = {c.get('codigo') for c in f['causas']}
                    if nid == 'n1':
                        f['relevancia'] = ('tramite_reforma' if 'RC' in cod or not cod & {'IC', 'IO'} else
                                           'no_altera' if neg else 'interpretacion_constitucional')
                    else:
                        f['relevancia'] = 'no_altera' if neg else 'puede_afectar'
                    if f['relevancia'] == 'puede_afectar':      # ¿nombra la parte resolutiva esta norma?
                        leida, ext = decisorio(f['numero'], NOR.get(nid)); time.sleep(PAUSA)
                        f.update(decisorio_leido=leida, norma_en_decisorio=bool(ext), extracto_decisorio=ext)
                    nuevas.append(f); vistas.add((f['numero'], nid))
                    with open(SAL / 'sentencias.jsonl', 'a', encoding='utf-8') as fh: fh.write(json.dumps(f, ensure_ascii=False) + '\n')
                if antiguas or len(datos) < 20 or pag * 20 >= total: break
        except Exception as e:  # noqa: BLE001 — se anota y la norma queda para la próxima vuelta
            errores.append('%s: %s' % (qid, str(e)[:160])); pend.append(pend.pop(0))
            if len(errores) >= 5: print('Demasiados errores seguidos: se detiene y se reanuda en la próxima ejecución.'); break
            est['pendientes'] = pend; est_f.write_text(json.dumps(est, ensure_ascii=False, indent=1) + '\n', encoding='utf-8'); continue
        pend.pop(0); est['pendientes'] = pend
        est_f.write_text(json.dumps(est, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    if not pend:
        est.pop('pendientes', None); est['ultima_completa'] = ahora().isoformat(timespec='seconds'); est['desde_ultima'] = desde
    est['errores_ultima'] = errores
    est_f.write_text(json.dumps(est, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    informe(SAL)
    sin = [f for f in nuevas if not f['conocida']]
    clave_ = [f for f in sin if f.get('norma_en_decisorio') or f.get('relevancia') in ('tramite_reforma', 'interpretacion_constitucional')]
    print('Sentencias nuevas: %d (sin registrar en Lex Studium: %d; de ellas, con la norma en la parte resolutiva o de reforma '
          'constitucional: %d) · errores %d' % (len(nuevas), len(sin), len(clave_), len(errores)))
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as fh: fh.write('corte_nuevas=%d\ncorte_clave=%d\n' % (len(sin), len(clave_)))
    return 0


def informe(SAL):
    rs = tc.leer_jsonl(SAL / 'sentencias.jsonl') if (SAL / 'sentencias.jsonl').exists() else []
    rs = sorted(rs, key=lambda r: (not r.get('norma_en_decisorio'), r.get('relevancia') not in ('puede_afectar', 'interpretacion_constitucional'),
                                    r.get('conocida', False),
                                    ''.join(chr(255 - ord(c)) for c in (r.get('fecha_decision') or ''))))
    L = ['# Vigilancia de la Corte Constitucional (buscador oficial)', '',
         'Sentencias de inconstitucionalidad (IN) y consultas de norma (CN) que mencionan una norma del catálogo, y, para la '
         'Constitución, reformas (RC), interpretaciones (IC) y omisiones (IO), halladas en el buscador público de la Corte. **Una sentencia hallada no es una afectación comprobada**: '
         'hay que leer su parte resolutiva. «Sin registrar» = no figura en los registros de jurisprudencia de Lex Studium.', '',
         'Orden: primero las que nombran la norma en su parte resolutiva (ficha oficial), después las que pueden alterar el '
         'ordenamiento (no desestiman ni rechazan) y al final las que no lo alteran.', '',
         '| Decisión | Sentencia | Norma | Acción | Decisión resumida | ¿En la parte resolutiva? | Registro | Documento |',
         '|---|---|---|---|---|---|---|---|']
    REL = {'puede_afectar': 'puede afectar', 'no_altera': 'no altera', 'tramite_reforma': 'trámite de reforma',
           'interpretacion_constitucional': 'interpretación u omisión constitucional'}
    for r in rs[:400]:
        L.append('| %s | %s | %s | %s | %s | %s | %s | %s |' % (r.get('fecha_decision') or '–', r['numero'], r['norma'],
                 ', '.join(c['codigo'] or '' for c in r['causas']), ('; '.join(r['decision'])[:70] + ' (' + REL.get(r.get('relevancia'), '–') + ')').replace('|', '/'),
                 'sí' if r.get('norma_en_decisorio') else ('no' if r.get('decisorio_leido') else '–'),
                 'registrada' if r.get('conocida') else '**sin registrar**', '[PDF](%s)' % r['documentos'][0] if r['documentos'] else '–'))
    (SAL / 'informe.md').write_text('\n'.join(L) + '\n', encoding='utf-8')


def evaluar(interno, SAL):
    """Cobertura de la consulta del COIP (IN y CN) sobre dos muestras: las 116 sentencias clasificadas del COIP (obtenidas
    antes, con otra consulta del mismo buscador: muestra no independiente del portal) y las 31 de la evaluación del
    detector del Registro Oficial."""
    texto = 'Código Orgánico Integral Penal'; hall = {}
    pag = 1
    while True:
        datos, total = consultar(texto, [ACCIONES['IN'], ACCIONES['CN']], pag); time.sleep(PAUSA)
        for x in datos: f = ficha(x, 'n3'); hall[clave(f['numero'])] = f
        if len(datos) < 20 or pag * 20 >= total or pag >= 60: break
        pag += 1
    abrev = {}
    pag = 1
    while True:
        datos, total = consultar('COIP', [ACCIONES['IN'], ACCIONES['CN']], pag); time.sleep(PAUSA)
        for x in datos: f = ficha(x, 'n3'); abrev[clave(f['numero'])] = f
        if len(datos) < 20 or pag * 20 >= total or pag >= 60: break
        pag += 1
    cls = json.loads((interno / 'trabajo' / 'cc' / 'n3-sentencias-clasificacion.json').read_text(encoding='utf-8'))
    m1 = {clave(s['sentencia']) for s in cls['sentencias']}
    afect = {clave(s['sentencia']) for s in cls['sentencias'] if set(s.get('categorias') or []) - {'sin_afectacion_directa'}}
    res = dict(fecha=ahora().isoformat(timespec='seconds'), consulta_nombre=len(hall), consulta_abreviatura=len(abrev),
               union=len(set(hall) | set(abrev)),
               muestra_116=dict(total=len(m1), halladas_nombre=len(m1 & set(hall)), halladas_union=len(m1 & (set(hall) | set(abrev))),
                                no_halladas=sorted(m1 - set(hall) - set(abrev))),
               muestra_afectan=dict(total=len(afect), halladas_union=len(afect & (set(hall) | set(abrev))),
                                    no_halladas=sorted(afect - set(hall) - set(abrev))))
    (SAL / 'evaluacion.json').write_text(json.dumps(res, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(json.dumps(res, ensure_ascii=False)[:1500])
    return 0


if __name__ == '__main__':
    sys.exit(main())
