"""Panel de administración local de Lex Studium (solo biblioteca estándar de Python 3.10 o superior).

Uso:   python scripts/lex.py panel                      (recomendado: sincroniza antes con GitHub)
       python scripts/panel/panel.py [--puerto 8765] [--sin-navegador]

Seguridad
  · Escucha SOLO en 127.0.0.1: no es accesible desde la red local ni desde Internet.
  · Cada arranque crea una clave aleatoria. El navegador la recibe una sola vez (enlace /entrar?clave=…) y la guarda en
    una cookie HttpOnly y SameSite=Strict; sin ella el panel no responde.
  · Comprueba la cabecera Host (protección contra «DNS rebinding»), exige una segunda clave en cada operación (CSRF),
    limita el tamaño de las peticiones y envía una política de seguridad de contenido sin recursos externos.
  · Nada se aprueba, publica, restaura ni retira sin que la persona escriba la frase de confirmación que se le indica.
  · Ninguna operación jurídica es automática: el panel solo registra decisiones humanas y ejecuta las herramientas.
"""
import argparse, datetime, difflib, hmac, json, os, re, secrets, shutil, subprocess, sys, threading, webbrowser
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs

AQUI = Path(__file__).resolve().parent
PUB = AQUI.parents[1]
COMP = PUB / 'scripts' / 'compilacion'
sys.path.insert(0, str(COMP))
from comun import interno, consulta                       # noqa: E402
from modelo import DIMENSIONES, SOLO_REVISION, EVIDENCIA  # noqa: E402
from guardia import oficial                               # noqa: E402

INT = interno()
HOST = '127.0.0.1'
NORMA = re.compile(r'n\d{1,3}|t-[a-z0-9]{2,12}')
PARTE = re.compile(r'[A-Za-z0-9_.-]{1,60}')
FECHA = re.compile(r'\d{4}-\d{2}-\d{2}')
CLAVE, CSRF = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
CANDADO = threading.Lock()
MAX_CUERPO = 2 * 1024 * 1024
UI = {'/': ('index.html', 'text/html; charset=utf-8'), '/panel.css': ('panel.css', 'text/css; charset=utf-8'),
      '/panel.js': ('panel.js', 'text/javascript; charset=utf-8')}
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; "
       "base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
CLASES = ['constitucion', 'codigo', 'ley', 'reglamento', 'tratado', 'otra']
FORMATOS = ['facsimil-pdf', 'texto-pdf', 'html']
ESTADOS_PROPUESTA = ['pendiente', 'en_estudio', 'aceptada', 'descartada', 'informativa']
NOTA_DECISIONES = ('Decisiones de la persona responsable (revisión editorial), registradas desde el panel local (python scripts/lex.py panel). Por norma: '
                   '«partes».<id> = {texto: oficial|consulta|revisado, p (si revisado), dimensiones, nota, fuente, revisado_por, fecha}; '
                   '«vigencia_corte» (AAAA-MM-DD) y «aprobacion» = {version, huella, revisado_por, aprobado_el}. '
                   'El sistema nunca rellena estas decisiones por su cuenta.')


class Aviso(Exception):
    """Error explicable a la persona usuaria (se muestra tal cual, código 400)."""


# ---------------------------------------------------------------- utilidades
def leer(ruta, defecto=None):
    try: return json.loads(Path(ruta).read_text(encoding='utf-8'))
    except (OSError, ValueError): return defecto


def hoy(): return datetime.date.today().isoformat()
def ahora(): return datetime.datetime.now().astimezone().isoformat(timespec='seconds')


def escribir(ruta, obj):
    """Escritura atómica con el mismo formato que el resto del sistema (sangría 1, UTF-8)."""
    ruta = Path(ruta); ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_name(ruta.name + '.tmp')
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    os.replace(tmp, ruta)


def config(): return leer(INT / 'datos' / 'panel.json', {})
def revisor(): return (config().get('revisor') or '').strip()


def revisor_obligatorio():
    r = revisor()
    if not r: raise Aviso('Antes de registrar decisiones, escriba su nombre en «Configuración» (se guarda como «revisado por»).')
    return r


def registrar(accion, **k):
    """Historial de modificaciones hechas desde el panel (datos/historial-panel.jsonl)."""
    f = INT / 'datos' / 'historial-panel.jsonl'; f.parent.mkdir(parents=True, exist_ok=True)
    with open(f, 'a', encoding='utf-8') as fh:
        fh.write(json.dumps({'fecha': ahora(), 'por': revisor() or None, 'accion': accion, **k}, ensure_ascii=False) + '\n')


def ejecutar(args, cwd=PUB, timeout=1200):
    env = {**os.environ, 'LEX_INTERNO': str(INT), 'LEX_PUBLICO': str(PUB), 'PYTHONIOENCODING': 'utf-8'}
    if env.get('HTTPS_PROXY') or env.get('https_proxy'): env.setdefault('NODE_USE_ENV_PROXY', '1')
    try:
        r = subprocess.run(args, cwd=str(cwd), env=env, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=timeout)
    except FileNotFoundError:
        raise Aviso('No se encontró el programa «%s». Revise la instalación (manual, capítulo 2).' % Path(args[0]).name)
    except subprocess.TimeoutExpired:
        raise Aviso('La operación tardó demasiado y se detuvo.')
    salida = (r.stdout or '') + (('\n' + r.stderr) if r.stderr else '')
    return {'ok': r.returncode == 0, 'codigo': r.returncode, 'salida': salida.strip()[-30000:]}


def python(*a): return [sys.executable, '-I', *map(str, a)]


def node(*a):
    n = shutil.which('node')
    if not n: raise Aviso('Node.js no está instalado o no está en el PATH (manual, capítulo 2).')
    return [n, *map(str, a)]


def git(repo, *a, timeout=180):
    g = shutil.which('git')
    if not g: raise Aviso('Git no está instalado o no está en el PATH (manual, capítulo 2).')
    return ejecutar([g, '-C', str(repo), *a], cwd=repo, timeout=timeout)


def rama(repo):
    r = git(repo, 'rev-parse', '--abbrev-ref', 'HEAD'); return r['salida'].splitlines()[-1] if r['ok'] else '?'


def estado_git(repo):
    r = git(repo, 'status', '--porcelain=v1', '-b')
    if not r['ok']: return {'ok': False, 'detalle': r['salida'][-500:]}
    lineas = r['salida'].splitlines()
    cab = lineas[0] if lineas else ''
    return {'ok': True, 'rama': cab[3:].split('...')[0], 'cambios': len(lineas) - 1,
            'adelante': int((re.search(r'ahead (\d+)', cab) or [0, 0])[1]), 'atras': int((re.search(r'behind (\d+)', cab) or [0, 0])[1])}


def registro(): return leer(INT / 'datos' / 'registro.json', {'normas': {}})
def decisiones(): return leer(INT / 'datos' / 'decisiones.json', {'normas': {}})


def norma_valida(n):
    if not isinstance(n, str) or not NORMA.fullmatch(n) or n not in registro()['normas']: raise Aviso('Norma desconocida.')
    return n


def borrador(n, version=None):
    d = INT / 'borradores' / n
    return leer(d / ('texto.json' if version is None else 'v/%d.json' % version), None)


def pdf_borrador(n):
    d = INT / 'borradores' / n
    pdfs = sorted(d.glob('%s-lex-v*-borrador.pdf' % n)) if d.exists() else []
    return pdfs[-1] if pdfs else None


def parte(t, pid):
    p = next((x for x in (t or {}).get('partes', []) if x.get('id') == pid), None)
    if p is None: raise Aviso('La parte %s no existe en el borrador.' % pid)
    return p


def texto_de(x):
    if not x: return ''
    return '\n'.join(([x['tit']] if x.get('tit') else []) + list(x.get('p') or []))


def diferencia(a, b):
    ta, tb = re.findall(r'\s+|[^\s]+', a), re.findall(r'\s+|[^\s]+', b)
    out = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, ta, tb, autojunk=False).get_opcodes():
        if op == 'equal': out.append(['=', ''.join(ta[i1:i2])]); continue
        if i2 > i1: out.append(['-', ''.join(ta[i1:i2])])
        if j2 > j1: out.append(['+', ''.join(tb[j1:j2])])
    return out


def horas_desde(iso):
    try: return round((datetime.datetime.now(datetime.timezone.utc) - datetime.datetime.fromisoformat(iso.replace('Z', '+00:00'))).total_seconds() / 3600, 1)
    except (AttributeError, ValueError): return None


def remoto_interno():
    r = git(INT, 'remote', 'get-url', 'origin')
    m = re.search(r'github\.com[/:]([^/]+)/([^/.\s]+)', r['salida']) if r['ok'] else None
    return 'https://github.com/%s/%s' % (m[1], m[2]) if m else None


# ---------------------------------------------------------------- lectura
def salud_vigilancia():
    l = leer(INT / 'vigilancia' / 'latido.json', {})
    h = horas_desde(l.get('ultima_ok'))
    nivel = 'sin_datos' if h is None else 'ok' if h < 30 else 'aviso' if h < 50 else 'alerta'
    texto = {'sin_datos': 'Todavía no hay ejecuciones registradas.',
             'ok': 'La vigilancia diaria funciona con normalidad.',
             'aviso': 'La última revisión correcta tiene más de un día. Puede ser un retraso de GitHub; si persiste, revise la tarea.',
             'alerta': 'La vigilancia lleva más de dos días sin una revisión correcta. Siga el manual: «Reactivar la vigilancia».'}[nivel]
    return {'nivel': nivel, 'texto': texto, 'horas': h, 'latido': l, 'cuota': leer(INT / 'vigilancia' / 'cuota.json', {}),
            'acciones': (remoto_interno() or '') + '/actions' if remoto_interno() else None}


def api_resumen(q):
    reg, dec = registro(), decisiones()
    normas = []
    for n, r in reg['normas'].items():
        t = borrador(n); c = (t or {}).get('compilacion', {})
        hp = leer(PUB / 'biblioteca' / 'compilaciones' / n / 'historial.json', {})
        normas.append({'id': n, 'titulo': r.get('titulo'), 'clase': r.get('clase'),
                       'borrador': {'version': c.get('version'), 'fecha': c.get('fecha'), 'resumen': c.get('resumen'),
                                    'pendientes': c.get('pendientes')} if t else None,
                       'aprobacion': (dec['normas'].get(n) or {}).get('aprobacion'), 'publicada': hp.get('vigente'),
                       'pdf': bool(pdf_borrador(n))})
    ip = leer(INT / 'vigilancia' / 'propuestas' / 'indice.json', {'propuestas': {}})['propuestas']
    cuenta = {}
    for e in ip.values(): cuenta[e['estado']] = cuenta.get(e['estado'], 0) + 1
    return {'revisor': revisor(), 'normas': normas, 'propuestas': cuenta, 'vigilancia': salud_vigilancia(),
            'git': {'publico': estado_git(PUB), 'interno': estado_git(INT)}, 'rutas': {'publico': str(PUB), 'interno': str(INT)}}


def api_propuestas(q):
    estado = (q.get('estado') or ['pendiente'])[0]
    ip = leer(INT / 'vigilancia' / 'propuestas' / 'indice.json', {'propuestas': {}})['propuestas']
    out = []
    for e in sorted(ip.values(), key=lambda e: e['id'], reverse=True):
        if estado != 'todas' and e['estado'] != estado: continue
        p = leer(INT / 'vigilancia' / 'propuestas' / e['archivo'], None)
        if p: out.append(p)
        if len(out) >= 300: break
    return {'propuestas': out, 'estados': ESTADOS_PROPUESTA}


FILTROS = {
    'todas': lambda p: True,
    'conflictos': lambda p: p['d'].get('texto') == 'en_conflicto',
    'pendientes': lambda p: p['d'].get('texto') == 'pendiente',
    'reformas': lambda p: p['d'].get('reformas') in ('por_cotejar', 'coinciden_fuentes') or bool(p.get('ri')),
    'alertas': lambda p: p['d'].get('derogacion') == 'posible' or p['d'].get('jurisprudencia') == 'posible_afectacion',
    'decididas': lambda p: bool(p.get('rev')),
}


def api_norma(q):
    n = norma_valida((q.get('n') or [''])[0]); filtro = (q.get('filtro') or ['conflictos'])[0]
    t = borrador(n)
    if not t: raise Aviso('Esta norma todavía no tiene borrador: ejecute los pasos de «Procesar».')
    f = FILTROS.get(filtro) or FILTROS['todas']
    dn = decisiones()['normas'].get(n) or {}
    partes = []
    for p in t['partes']:
        if p.get('tipo') != 'art' or not f({**p, 'd': p.get('d') or {}}): continue
        ext = texto_de(p) or texto_de((p.get('alt') or {}).get('oficial'))
        partes.append({'id': p['id'], 'num': p.get('num'), 'd': p.get('d'), 'tx': p.get('tx'), 'alt': bool(p.get('alt')),
                       'rf': len(p.get('rf') or []), 'ri': len(p.get('ri') or []), 'decision': p['id'] in dn.get('partes', {}),
                       'extracto': ext[:220]})
    reg = registro()['normas'][n]
    c = {k: v for k, v in t['compilacion'].items() if k not in ('dimensiones',)}
    hp = leer(PUB / 'biblioteca' / 'compilaciones' / n / 'historial.json', {})
    versiones = sorted(int(x.stem) for x in (INT / 'borradores' / n / 'v').glob('*.json')) if (INT / 'borradores' / n / 'v').exists() else []
    return {'id': n, 'titulo': t.get('titulo'), 'compilacion': c, 'partes': partes, 'filtro': filtro, 'total': sum(1 for p in t['partes'] if p.get('tipo') == 'art'),
            'vigencia_corte': dn.get('vigencia_corte'), 'aprobacion': dn.get('aprobacion'), 'fuentes': reg.get('fuentes', []),
            'publicacion': reg.get('publicacion'), 'publicada': {'vigente': hp.get('vigente'), 'versiones': [v.get('version') for v in hp.get('versiones', [])]},
            'borradores_anteriores': versiones, 'pdf': pdf_borrador(n).name if pdf_borrador(n) else None,
            'frase_aprobar': 'APRUEBO %s v%s' % (n, c.get('version')), 'rama_publica': rama(PUB)}


def api_parte(q):
    n = norma_valida((q.get('n') or [''])[0]); pid = (q.get('id') or [''])[0]
    if not PARTE.fullmatch(pid): raise Aviso('Parte no válida.')
    t = borrador(n); p = parte(t, pid)
    textos = {'actual': {'nombre': 'Borrador actual (v%s)' % t['compilacion']['version'], 'texto': texto_de(p)}}
    if p.get('alt'):
        textos['oficial'] = {'nombre': 'Publicación oficial original', 'texto': texto_de(p['alt'].get('oficial'))}
        textos['consulta'] = {'nombre': 'Edición de consulta (no oficial)', 'texto': texto_de(p['alt'].get('consulta'))}
    pub = leer(PUB / 'biblioteca' / 'compilaciones' / n / 'texto.json', None)
    if pub:
        pp = next((x for x in pub.get('partes', []) if x.get('id') == pid), None)
        if pp: textos['publicada'] = {'nombre': 'Versión publicada (v%s)' % pub['compilacion'].get('version'), 'texto': texto_de(pp)}
    d = INT / 'borradores' / n / 'v'
    for v in sorted((int(x.stem) for x in d.glob('*.json')), reverse=True) if d.exists() else []:
        vp = next((x for x in (borrador(n, v) or {}).get('partes', []) if x.get('id') == pid), None)
        if vp: textos['v%d' % v] = {'nombre': 'Borrador anterior v%d' % v, 'texto': texto_de(vp) or texto_de((vp.get('alt') or {}).get('oficial'))}
    dn = decisiones()['normas'].get(n) or {}
    return {'norma': n, 'parte': p, 'textos': textos, 'decision': (dn.get('partes') or {}).get(pid),
            'dimensiones': DIMENSIONES, 'solo_revision': sorted('%s:%s' % x for x in SOLO_REVISION), 'evidencia': EVIDENCIA,
            'vigencia_corte': dn.get('vigencia_corte')}


def api_comparar(q):
    r = api_parte(q); a, b = (q.get('a') or [''])[0], (q.get('b') or [''])[0]
    if a not in r['textos'] or b not in r['textos']: raise Aviso('Elija dos textos disponibles.')
    return {'a': r['textos'][a]['nombre'], 'b': r['textos'][b]['nombre'], 'diferencias': diferencia(r['textos'][a]['texto'], r['textos'][b]['texto'])}


def api_historial(q):
    def jsonl(f, n=200):
        try: return [json.loads(x) for x in Path(f).read_text(encoding='utf-8').splitlines() if x.strip()][-n:][::-1]
        except (OSError, ValueError): return []
    lg = git(INT, 'log', '-40', '--date=iso-strict', '--pretty=format:%h%x09%ad%x09%an%x09%s')
    lp = git(PUB, 'log', '-30', '--date=iso-strict', '--pretty=format:%h%x09%ad%x09%an%x09%s', '--', 'biblioteca/compilaciones')
    partir = lambda r: [dict(zip(('commit', 'fecha', 'autor', 'mensaje'), x.split('\t', 3))) for x in r['salida'].splitlines() if r['ok'] and x.count('\t') >= 3]
    return {'panel': jsonl(INT / 'datos' / 'historial-panel.jsonl'),
            'publicaciones': list(reversed(leer(INT / 'datos' / 'publicaciones.json', {'eventos': []}).get('eventos', [])))[:200],
            'git_interno': partir(lg), 'git_publico': partir(lp)}


def api_vigilancia(q):
    s = salud_vigilancia()
    dias = {}
    for f in sorted((INT / 'vigilancia' / 'historial').glob('*.jsonl'))[-2:]:
        for x in f.read_text(encoding='utf-8').splitlines():
            try: r = json.loads(x)
            except ValueError: continue
            k = (r.get('procesado') or '')[:10]
            e = dias.setdefault(k, {'dia': k, 'ediciones': 0, 'hallazgos': 0, 'duplicadas': 0})
            e['ediciones'] += 1; e['hallazgos'] += len(r.get('hallazgos') or []); e['duplicadas'] += 1 if r.get('duplicado_de') else 0
    try: informe = (INT / 'vigilancia' / 'informe-ultimo.md').read_text(encoding='utf-8')
    except OSError: informe = ''
    est = leer(INT / 'vigilancia' / 'estado.json', {})
    return {**s, 'dias': sorted(dias.values(), key=lambda e: e['dia'], reverse=True)[:30], 'informe': informe,
            'reintentar': est.get('reintentar', {}), 'documentos': est.get('documentos', {}), 'ediciones_registradas': len(est.get('urls', {}))}


def api_consulta(q):
    try: d = consulta()
    except SystemExit as e: raise Aviso(str(e))
    return {'carpeta': str(d), 'archivos': sorted(x.name for x in d.glob('*.pdf'))}


def api_configuracion(q):
    return {'revisor': revisor(), 'publico': str(PUB), 'interno': str(INT), 'clases': CLASES, 'formatos': FORMATOS}


# ---------------------------------------------------------------- escritura (todas con CANDADO)
def api_guardar_configuracion(b):
    r = (b.get('revisor') or '').strip()
    if not (2 <= len(r) <= 120) or re.search(r'[<>{}\n\r]', r): raise Aviso('Escriba un nombre válido (2 a 120 caracteres).')
    escribir(INT / 'datos' / 'panel.json', {**config(), 'revisor': r})
    registrar('configuracion', revisor=r)
    return {'ok': True, 'mensaje': 'Configuración guardada.'}


def api_revisar_propuesta(b):
    pid, nuevo, obs = b.get('id') or '', b.get('estado'), (b.get('observacion') or '').strip()[:4000]
    if nuevo not in ('pendiente', 'en_estudio', 'aceptada', 'descartada'): raise Aviso('Estado no válido.')
    por = revisor_obligatorio()
    f = INT / 'vigilancia' / 'propuestas' / 'indice.json'
    ip = leer(f, {'propuestas': {}})
    k, e = next(((k, e) for k, e in ip['propuestas'].items() if e['id'] == pid), (None, None))
    if not e: raise Aviso('Propuesta no encontrada.')
    pf = INT / 'vigilancia' / 'propuestas' / e['archivo']
    p = leer(pf, None) or {}
    p.setdefault('revisiones', []).append({'fecha': ahora(), 'por': por, 'estado': nuevo, **({'observacion': obs} if obs else {})})
    p['estado'] = nuevo; e['estado'] = nuevo
    escribir(pf, p); escribir(f, ip)
    registrar('propuesta', id=pid, estado=nuevo, observacion=obs or None)
    return {'ok': True, 'mensaje': 'Propuesta marcada como «%s».' % nuevo.replace('_', ' ')}


def api_decision(b):
    n = norma_valida(b.get('n')); pid = b.get('id') or ''
    if not PARTE.fullmatch(pid): raise Aviso('Parte no válida.')
    t = borrador(n); p = parte(t, pid)
    por = revisor_obligatorio()
    dn = decisiones()['normas'].get(n) or {}
    texto = b.get('texto') or None
    if texto not in (None, 'oficial', 'consulta', 'revisado'): raise Aviso('Elija el texto: oficial, consulta o revisado.')
    if texto == 'oficial' and not ((p.get('alt') or {}).get('oficial') or p.get('tx') == 'oficial'):
        raise Aviso('Esta parte no tiene un texto oficial cotejado. Use «texto revisado» con la fuente oficial que consultó.')
    fuente, nota = (b.get('fuente') or '').strip()[:1000], (b.get('nota') or '').strip()[:2000]
    parrafos = [x.strip() for x in (b.get('p') or []) if isinstance(x, str) and x.strip()]
    if texto == 'revisado' and (not parrafos or not fuente):
        raise Aviso('Un texto revisado necesita sus párrafos y la fuente oficial con la que se comprobó.')
    dims = {}
    for k, v in (b.get('dimensiones') or {}).items():
        if not v: continue
        if k not in DIMENSIONES or v not in DIMENSIONES[k]: raise Aviso('Valor no válido: %s = %s' % (k, v))
        if (k, v) == ('texto', 'en_conflicto'): raise Aviso('«En conflicto» lo determina el cotejo; no se marca a mano.')
        dims[k] = v
    if any((k, v) in SOLO_REVISION for k, v in dims.items()) and not fuente:
        raise Aviso('Para confirmar una dimensión como comprobada, indique la fuente oficial que consultó.')
    if dims.get('vigencia') == 'comprobada' and not dn.get('vigencia_corte'):
        raise Aviso('Registre primero la fecha de corte de la vigencia de esta norma (pestaña de la norma).')
    if dims.get('texto') == 'original_comprobado' and texto not in ('oficial', None):
        raise Aviso('«Texto original comprobado» solo es posible con el texto oficial.')
    if not texto and not dims and not nota: raise Aviso('No hay ninguna decisión que guardar.')
    entrada = {k: v for k, v in {'texto': texto, 'p': parrafos if texto == 'revisado' else None,
                                 'tit': (b.get('tit') or '').strip()[:300] if texto == 'revisado' else None,
                                 'dimensiones': dims or None, 'nota': nota or None, 'fuente': fuente or None,
                                 'revisado_por': por, 'fecha': hoy()}.items() if v}
    D = decisiones(); D['nota'] = NOTA_DECISIONES
    nn = D['normas'].setdefault(n, {}); antes = nn.setdefault('partes', {}).get(pid)
    nn['partes'][pid] = entrada
    escribir(INT / 'datos' / 'decisiones.json', D)
    registrar('decision', norma=n, parte=pid, antes=antes, despues=entrada)
    return {'ok': True, 'mensaje': 'Decisión guardada. Pulse «Compilar» para generar el nuevo borrador con ella.'}


def api_borrar_decision(b):
    n = norma_valida(b.get('n')); pid = b.get('id') or ''
    revisor_obligatorio()
    D = decisiones(); nn = D['normas'].get(n) or {}
    antes = (nn.get('partes') or {}).pop(pid, None)
    if antes is None: raise Aviso('Esa parte no tiene decisión registrada.')
    escribir(INT / 'datos' / 'decisiones.json', D)
    registrar('decision_borrada', norma=n, parte=pid, antes=antes)
    return {'ok': True, 'mensaje': 'Decisión eliminada (queda en el historial). Recompile la norma.'}


def api_vigencia(b):
    n = norma_valida(b.get('n')); f = (b.get('fecha') or '').strip()
    revisor_obligatorio()
    if f and not FECHA.fullmatch(f): raise Aviso('Use el formato AAAA-MM-DD.')
    D = decisiones(); D['nota'] = NOTA_DECISIONES; nn = D['normas'].setdefault(n, {})
    antes = nn.get('vigencia_corte')
    if f: nn['vigencia_corte'] = f
    else: nn.pop('vigencia_corte', None)
    escribir(INT / 'datos' / 'decisiones.json', D)
    registrar('vigencia_corte', norma=n, antes=antes, despues=f or None)
    return {'ok': True, 'mensaje': 'Fecha de corte de vigencia guardada.' if f else 'Fecha de corte eliminada.'}


def api_aprobar(b):
    n = norma_valida(b.get('n')); t = borrador(n)
    if not t: raise Aviso('No hay borrador.')
    c = t['compilacion']; frase = 'APRUEBO %s v%s' % (n, c['version'])
    if (b.get('confirmacion') or '').strip() != frase: raise Aviso('Para aprobar, escriba exactamente: %s' % frase)
    conflictos = [p['id'] for p in t['partes'] if (p.get('d') or {}).get('texto') == 'en_conflicto' or p.get('alt')]
    if conflictos:
        raise Aviso('Quedan %d partes en conflicto (%s…). Decida cada una y vuelva a compilar antes de aprobar.' % (len(conflictos), ', '.join(conflictos[:5])))
    por = revisor_obligatorio()
    D = decisiones(); D['nota'] = NOTA_DECISIONES; nn = D['normas'].setdefault(n, {})
    nn['aprobacion'] = {'version': c['version'], 'huella': c['huella'], 'revisado_por': por, 'aprobado_el': hoy(),
                         'tipo': 'aprobacion_editorial', 'nivel': 'A'}  # no es una revisión jurídica profesional (nivel B)
    escribir(INT / 'datos' / 'decisiones.json', D)
    registrar('aprobacion', norma=n, version=c['version'], huella=c['huella'])
    return {'ok': True, 'mensaje': 'Versión %s de %s aprobada por %s. Ya puede publicarse.' % (c['version'], n, por)}


def api_revocar(b):
    n = norma_valida(b.get('n')); revisor_obligatorio()
    D = decisiones(); nn = D['normas'].get(n) or {}
    antes = nn.pop('aprobacion', None)
    if not antes: raise Aviso('No hay aprobación registrada.')
    escribir(INT / 'datos' / 'decisiones.json', D)
    registrar('aprobacion_revocada', norma=n, antes=antes)
    return {'ok': True, 'mensaje': 'Aprobación revocada.'}


PASOS = {
    'contrastar': lambda n: python(COMP / 'contrastar.py', n),
    'verificar-ro': lambda n: node(COMP / 'verificar-ro.mjs', n),
    'reformas': lambda n: python(COMP / 'reformas.py', n),
    'compilar': lambda n: python(COMP / 'compilar.py', n),
    'pdf': lambda n: node(COMP / 'pdf.mjs', n),
}


def api_paso(b):
    n = norma_valida(b.get('n')); paso = b.get('paso')
    if paso == 'extraer':
        archivo = b.get('archivo') or ''
        d = consulta()
        if '/' in archivo or '\\' in archivo or not (d / archivo).is_file() or not archivo.lower().endswith('.pdf'):
            raise Aviso('Elija un PDF de la carpeta de consulta.')
        r = ejecutar(python(COMP / 'extraer.py', n, d / archivo))
    elif paso == 'verificar-ro':          # 3 · ediciones del Registro Oficial: verificar, localizar sus PDF oficiales y registrarlos
        r = ejecutar(PASOS[paso](n))
        if r['ok']:
            r2 = ejecutar(python(COMP / 'localizar_reformas.py', n, '--bajar'), timeout=3600)
            r3 = ejecutar(python(COMP / 'localizar_reformas.py', n, '--registrar')) if r2['ok'] else {'ok': False, 'salida': ''}
            r4 = ejecutar(python(COMP / 'localizar_reformas.py', n, '--ocr')) if r3['ok'] else {'ok': True, 'salida': ''}
            r = {'ok': r2['ok'] and r3['ok'], 'salida': '\n'.join(x['salida'] for x in (r, r2, r3, r4) if x.get('salida'))[-20000:]}
    elif paso in PASOS: r = ejecutar(PASOS[paso](n))
    else: raise Aviso('Paso desconocido.')
    registrar('paso', norma=n, paso=paso, ok=r['ok'])
    return r


def api_nueva_norma(b):
    nid = (b.get('id') or '').strip()
    if not NORMA.fullmatch(nid): raise Aviso('Identificador no válido: use n + número (n58) o t- + letras (t-cedaw).')
    reg = registro()
    if nid in reg['normas']: raise Aviso('Ya existe una norma con ese identificador.')
    titulo = (b.get('titulo') or '').strip()
    if not (5 <= len(titulo) <= 300): raise Aviso('Escriba el título oficial completo.')
    clase, formato = b.get('clase'), b.get('formato')
    if clase not in CLASES or formato not in FORMATOS: raise Aviso('Elija la clase de norma y el formato del documento oficial.')
    url, fecha, ro = (b.get('url') or '').strip(), (b.get('fecha') or '').strip(), (b.get('registro') or '').strip()[:200]
    if not url.startswith('https://') or not oficial(url): raise Aviso('La dirección debe ser HTTPS de un portal oficial (.gob.ec, Naciones Unidas, OEA, OIT…).')
    if fecha and not FECHA.fullmatch(fecha): raise Aviso('Fecha en formato AAAA-MM-DD.')
    por = revisor_obligatorio()
    reg['normas'][nid] = {'titulo': titulo, 'clase': clase,
                          'publicacion': {'registro': ro, 'fecha': fecha, 'estado': 'pendiente'},
                          'fuentes': [{'id': 'original', 'tipo': 'original', 'descripcion': (b.get('descripcion') or '').strip()[:500] or 'Publicación oficial original',
                                       'registro': ro, 'fecha': fecha, 'formato': formato, 'url': url, 'estado': 'disponible'}],
                          'incorporada': {'por': por, 'fecha': hoy(), **({'propuesta': b['propuesta']} if b.get('propuesta') else {})}}
    escribir(INT / 'datos' / 'registro.json', reg)
    registrar('norma_nueva', norma=nid, titulo=titulo, url=url)
    return {'ok': True, 'mensaje': 'Norma %s registrada. Siguiente paso: «Procesar» (extraer la edición de consulta y contrastar).' % nid}


def api_nueva_fuente(b):
    n = norma_valida(b.get('n')); reg = registro(); r = reg['normas'][n]
    url, fecha = (b.get('url') or '').strip(), (b.get('fecha') or '').strip()
    if not url.startswith('https://') or not oficial(url): raise Aviso('La dirección debe ser HTTPS de un portal oficial.')
    if not FECHA.fullmatch(fecha): raise Aviso('Fecha de publicación en formato AAAA-MM-DD.')
    if any(f.get('url') == url for f in r['fuentes']): raise Aviso('Esa fuente ya está registrada.')
    por = revisor_obligatorio()
    fid = 'reforma-%d' % (sum(1 for f in r['fuentes'] if f['tipo'] == 'reforma') + 1)
    while any(f['id'] == fid for f in r['fuentes']): fid += 'b'
    f = {'id': fid, 'tipo': 'reforma', 'registro': (b.get('registro') or '').strip()[:200], 'fecha': fecha,
         'numero': (b.get('numero') or '').strip()[:20], 'descripcion': (b.get('descripcion') or '').strip()[:500],
         'formato': b.get('formato') if b.get('formato') in FORMATOS else 'facsimil-pdf', 'url': url, 'estado': 'disponible',
         'incorporada': {'por': por, 'fecha': hoy(), **({'propuesta': b['propuesta']} if b.get('propuesta') else {})}}
    r['fuentes'].append(f)
    escribir(INT / 'datos' / 'registro.json', reg)
    registrar('fuente_nueva', norma=n, fuente=f)
    return {'ok': True, 'mensaje': 'Reforma registrada como %s. Siguiente paso: «Cotejar reformas» y «Compilar».' % fid}


def guardar_interno(mensaje):
    """Commit y envío del repositorio privado (la guardia actúa en el gancho pre-commit)."""
    pasos = [git(INT, 'add', '-A')]
    if git(INT, 'diff', '--cached', '--quiet')['codigo'] == 0: return {'ok': True, 'salida': 'Repositorio privado: sin cambios que guardar.'}
    pasos.append(git(INT, 'commit', '-q', '-m', mensaje))
    if pasos[-1]['ok']:
        pasos.append(git(INT, 'pull', '-q', '--rebase', '--autostash'))
        pasos.append(git(INT, 'push', '-q'))
    ok = all(p['ok'] for p in pasos)
    return {'ok': ok, 'salida': '\n'.join(p['salida'] for p in pasos if p['salida']) or ('Repositorio privado guardado y enviado a GitHub.' if ok else '')}


def api_sincronizar(b):
    out = [git(INT, 'pull', '-q', '--rebase', '--autostash')]
    if b.get('guardar'): out.append(guardar_interno('Panel: revisión editorial y propuestas (%s)' % hoy()))
    out.append(git(PUB, 'pull', '-q', '--ff-only'))
    ok = all(o['ok'] for o in out)
    return {'ok': ok, 'salida': '\n'.join(o['salida'] for o in out if o['salida']) or 'Sincronizado con GitHub.'}


def api_vigilar(b):
    r = ejecutar(node(PUB / 'scripts' / 'vigilancia' / 'vigilar-diario.mjs', '--interno', INT) + (['--documentos'] if b.get('documentos') else []), timeout=1800)
    registrar('vigilancia_local', ok=r['ok'])
    return r


def api_publicar(b):
    n = norma_valida(b.get('n')); accion = b.get('accion'); conf = (b.get('confirmacion') or '').strip()
    revisor_obligatorio()
    if accion == 'publicar': frase, extra = 'PUBLICAR %s' % n, []
    elif accion == 'restaurar':
        v = b.get('version')
        if not isinstance(v, int): raise Aviso('Indique la versión a restaurar.')
        frase, extra = 'RESTAURAR %s v%d' % (n, v), ['--restaurar', str(v)]
    elif accion == 'retirar': frase, extra = 'RETIRAR %s' % n, ['--retirar']
    else: raise Aviso('Acción no válida.')
    if conf != frase: raise Aviso('Para confirmar, escriba exactamente: %s' % frase)
    eg = estado_git(PUB)
    if eg.get('ok') and eg['cambios']: raise Aviso('El repositorio público tiene cambios sin guardar; resuélvalos antes de publicar (manual, capítulo 7).')
    r = ejecutar(python(COMP / 'publicar.py', n, *extra))
    if not r['ok']:
        registrar(accion, norma=n, ok=False); return r
    ruta = 'biblioteca/compilaciones/%s' % n
    pasos = [git(PUB, 'add', '-A', '--', ruta)]
    pasos.append(git(PUB, 'commit', '-q', '-m', '%s: %s (aprobado por %s)' % ({'publicar': 'Publica', 'restaurar': 'Restaura', 'retirar': 'Retira'}[accion], n, revisor())))
    if pasos[-1]['ok']: pasos.append(git(PUB, 'push', '-q', 'origin', 'HEAD'))
    gi = guardar_interno('Registro de %s de %s (%s)' % (accion, n, hoy()))
    ok = all(p['ok'] for p in pasos)
    registrar(accion, norma=n, ok=ok, rama=eg.get('rama'))
    aviso = '' if eg.get('rama') == 'main' else '\nAtención: la rama del repositorio público es «%s»; el sitio se publica desde «main».' % eg.get('rama')
    return {'ok': ok and gi['ok'], 'salida': '\n'.join([r['salida']] + [p['salida'] for p in pasos if p['salida']] + [gi['salida']]) + aviso}


GET = {'/api/resumen': api_resumen, '/api/propuestas': api_propuestas, '/api/norma': api_norma, '/api/parte': api_parte,
       '/api/comparar': api_comparar, '/api/historial': api_historial, '/api/vigilancia': api_vigilancia,
       '/api/consulta': api_consulta, '/api/configuracion': api_configuracion}
POST = {'/api/configuracion': api_guardar_configuracion, '/api/propuesta': api_revisar_propuesta, '/api/decision': api_decision,
        '/api/decision/borrar': api_borrar_decision, '/api/vigencia': api_vigencia, '/api/aprobar': api_aprobar,
        '/api/aprobar/revocar': api_revocar, '/api/paso': api_paso, '/api/norma/nueva': api_nueva_norma,
        '/api/fuente/nueva': api_nueva_fuente, '/api/sincronizar': api_sincronizar, '/api/vigilar': api_vigilar,
        '/api/publicar': api_publicar}


# ---------------------------------------------------------------- servidor
class Panel(BaseHTTPRequestHandler):
    server_version = 'LexStudiumPanel'
    sys_version = ''

    def log_message(self, fmt, *a):
        if self.server.detallado: sys.stderr.write('%s %s\n' % (self.log_date_time_string(), fmt % a))

    def _cabeceras(self, codigo, tipo, largo, extra=()):
        self.send_response(codigo)
        self.send_header('Content-Type', tipo); self.send_header('Content-Length', str(largo))
        self.send_header('Cache-Control', 'no-store'); self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer'); self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin'); self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        if not tipo.startswith('application/pdf'): self.send_header('Content-Security-Policy', CSP)
        for k, v in extra: self.send_header(k, v)
        self.end_headers()

    def _json(self, codigo, obj):
        b = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self._cabeceras(codigo, 'application/json; charset=utf-8', len(b)); self.wfile.write(b)

    def _texto(self, codigo, t):
        b = t.encode('utf-8'); self._cabeceras(codigo, 'text/plain; charset=utf-8', len(b)); self.wfile.write(b)

    def _host_valido(self):
        p = self.server.server_address[1]
        return self.headers.get('Host', '') in ('127.0.0.1:%d' % p, 'localhost:%d' % p)

    def _sesion(self):
        for parte_c in (self.headers.get('Cookie') or '').split(';'):
            k, _, v = parte_c.strip().partition('=')
            if k == 'lexpanel' and hmac.compare_digest(v, CLAVE): return True
        return False

    def _archivo(self, ruta):
        if not ruta.is_file(): return self._texto(404, 'No encontrado')
        b = ruta.read_bytes()
        self._cabeceras(200, 'application/pdf', len(b), [('Content-Disposition', 'inline; filename="%s"' % ruta.name)]); self.wfile.write(b)

    def do_GET(self):
        if not self._host_valido(): return self._texto(403, 'Host no permitido')
        u = urlparse(self.path); q = parse_qs(u.query)
        if u.path == '/entrar':
            if hmac.compare_digest((q.get('clave') or [''])[0], CLAVE):
                self._cabeceras(303, 'text/plain; charset=utf-8', 0, [('Location', '/'), ('Set-Cookie', 'lexpanel=%s; HttpOnly; SameSite=Strict; Path=/' % CLAVE)])
                return
            return self._texto(403, 'Clave no válida. Abra el panel con el enlace que muestra «python scripts/lex.py panel».')
        if not self._sesion(): return self._texto(401, 'Sesión no iniciada. Abra el panel con el enlace que muestra «python scripts/lex.py panel».')
        if u.path in UI:
            nombre, tipo = UI[u.path]; b = (AQUI / 'ui' / nombre).read_bytes()
            if nombre == 'index.html': b = b.replace(b'__CSRF__', CSRF.encode())
            self._cabeceras(200, tipo, len(b)); self.wfile.write(b); return
        if u.path == '/archivo/borrador':
            n = (q.get('n') or [''])[0]
            if not NORMA.fullmatch(n): return self._texto(400, 'Norma no válida')
            return self._archivo(pdf_borrador(n) or Path('/nonexistent'))
        if u.path == '/archivo/oficial':
            base = (INT / 'oficiales').resolve(); r = (base / (q.get('ruta') or [''])[0]).resolve()
            if base not in r.parents or r.suffix.lower() != '.pdf': return self._texto(400, 'Ruta no válida')
            return self._archivo(r)
        f = GET.get(u.path)
        if not f: return self._texto(404, 'No encontrado')
        try: self._json(200, f(q))
        except Aviso as e: self._json(400, {'ok': False, 'error': str(e)})
        except Exception as e:  # noqa: BLE001
            self._json(500, {'ok': False, 'error': 'Error interno: %s' % e})

    def do_POST(self):
        if not self._host_valido(): return self._texto(403, 'Host no permitido')
        p = self.server.server_address[1]
        if self.headers.get('Origin') not in (None, 'http://127.0.0.1:%d' % p, 'http://localhost:%d' % p): return self._texto(403, 'Origen no permitido')
        if not self._sesion() or not hmac.compare_digest(self.headers.get('X-Lex-CSRF', ''), CSRF): return self._texto(403, 'Sesión no válida')
        if not (self.headers.get('Content-Type') or '').startswith('application/json'): return self._texto(415, 'Se espera JSON')
        n = int(self.headers.get('Content-Length') or 0)
        if n > MAX_CUERPO: return self._texto(413, 'Petición demasiado grande')
        try: cuerpo = json.loads(self.rfile.read(n) or b'{}')
        except ValueError: return self._texto(400, 'JSON no válido')
        f = POST.get(urlparse(self.path).path)
        if not f or not isinstance(cuerpo, dict): return self._texto(404, 'No encontrado')
        try:
            with CANDADO: self._json(200, f(cuerpo))
        except Aviso as e: self._json(400, {'ok': False, 'error': str(e)})
        except SystemExit as e: self._json(400, {'ok': False, 'error': str(e)})
        except Exception as e:  # noqa: BLE001
            self._json(500, {'ok': False, 'error': 'Error interno: %s' % e})


def main():
    ap = argparse.ArgumentParser(description='Panel de administración local de Lex Studium (solo 127.0.0.1).')
    ap.add_argument('--puerto', type=int, default=8765); ap.add_argument('--sin-navegador', action='store_true')
    ap.add_argument('--detallado', action='store_true', help='muestra cada petición en la consola')
    a = ap.parse_args()
    if not (INT / 'datos' / 'registro.json').exists():
        sys.exit('No se encuentra el repositorio privado en %s (variable LEX_INTERNO). Consulte el manual, capítulo 3.' % INT)
    srv = ThreadingHTTPServer((HOST, a.puerto), Panel); srv.detallado = a.detallado; srv.daemon_threads = True
    url = 'http://127.0.0.1:%d/entrar?clave=%s' % (a.puerto, CLAVE)
    print('Panel de Lex Studium en http://127.0.0.1:%d (solo este equipo).' % a.puerto)
    print('Abra este enlace (es personal y cambia en cada arranque):\n  %s\nPara cerrar el panel: Ctrl+C' % url)
    if not a.sin_navegador: threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try: srv.serve_forever()
    except KeyboardInterrupt: print('\nPanel cerrado.')
    finally: srv.server_close()


if __name__ == '__main__':
    main()
