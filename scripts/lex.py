"""Lex Studium · herramienta de administración (Windows y Linux; Python 3.10 o superior, sin dependencias para el panel).

    python scripts/lex.py ayuda                 lista de órdenes
    python scripts/lex.py instalar              comprueba el equipo y activa las guardias de Git
    python scripts/lex.py panel                 sincroniza con GitHub y abre el panel local (solo 127.0.0.1)
    python scripts/lex.py estado                resumen en la consola
    python scripts/lex.py sincronizar           trae y envía los cambios del repositorio privado; actualiza el público
    python scripts/lex.py vigilar [--desde AAAA-MM-DD] [--documentos]
    python scripts/lex.py procesar <norma> [--consulta archivo.pdf]   extraer · contrastar · Registro Oficial · reformas · compilar · PDF
    python scripts/lex.py compilar <norma> | pdf <norma>
    python scripts/lex.py publicar <norma> | restaurar <norma> <versión> | retirar <norma>   (piden confirmación escrita)
    python scripts/lex.py guardia               revisa que el repositorio privado no contenga nada prohibido
    python scripts/lex.py pruebas               pruebas del sitio y de las compilaciones
    python scripts/lex.py respaldo [--destino carpeta]   copia completa (git bundle) de los dos repositorios

En Windows puede escribirse «py» en lugar de «python». Ninguna orden aprueba ni publica nada sin confirmación humana.
"""
import argparse, datetime, json, os, shutil, subprocess, sys
from pathlib import Path

PUB = Path(__file__).resolve().parents[1]
COMP = PUB / 'scripts' / 'compilacion'
INT = Path(os.environ.get('LEX_INTERNO') or PUB.parent / 'lex-studium-interno').resolve()
CONSULTA = Path(os.environ.get('LEX_CONSULTA') or '~/lex-studium-consulta').expanduser().resolve()
ENV = {**os.environ, 'LEX_INTERNO': str(INT), 'LEX_PUBLICO': str(PUB), 'LEX_CONSULTA': str(CONSULTA), 'PYTHONIOENCODING': 'utf-8'}
if ENV.get('HTTPS_PROXY') or ENV.get('https_proxy'): ENV.setdefault('NODE_USE_ENV_PROXY', '1')


def fallo(msg): print('✗ ' + msg, file=sys.stderr); sys.exit(1)


def correr(args, cwd=PUB, salir=True):
    print('→ ' + ' '.join(Path(a).name if i == 0 else str(a) for i, a in enumerate(args)), flush=True)
    r = subprocess.run([str(a) for a in args], cwd=str(cwd), env=ENV)
    if r.returncode and salir: fallo('La orden terminó con errores (código %d).' % r.returncode)
    return r.returncode == 0


def programa(nombre, obligatorio=True):
    p = shutil.which(nombre)
    if not p and obligatorio: fallo('No se encuentra «%s». Instálelo siguiendo el manual (docs/manual/MANUAL.md, capítulo 2).' % nombre)
    return p


def py(script, *a): return [sys.executable, '-I', COMP / script, *a]
def nd(script, *a): return [programa('node'), script, *a]
def git(repo, *a, salir=True): return correr([programa('git'), '-C', repo, *a], cwd=repo, salir=salir)


def version(args):
    try:
        r = subprocess.run(args, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=30)
        return ((r.stdout or '').strip() or (r.stderr or '').strip()).splitlines()[0]
    except (OSError, IndexError, subprocess.SubprocessError): return None


def confirmar(frase):
    print('Para confirmar, escriba exactamente:  %s' % frase)
    if input('> ').strip() != frase: fallo('Confirmación incorrecta: no se hizo nada.')


# ---------------------------------------------------------------- órdenes
def instalar(a):
    print('Lex Studium · comprobación del equipo\n')
    ok = True
    if sys.version_info < (3, 10): print('✗ Python %s: se necesita 3.10 o superior.' % sys.version.split()[0]); ok = False
    else: print('✓ Python', sys.version.split()[0])
    for nombre, args, nota in [('git', ['git', '--version'], 'obligatorio'), ('node', ['node', '--version'], 'obligatorio (vigilancia, PDF y pruebas)'),
                               ('npm', ['npm', '--version'], 'para instalar Playwright'), ('pdftotext', ['pdftotext', '-v'], 'Poppler: cotejo de PDF oficiales')]:
        p = shutil.which(nombre)
        v = version([p] + args[1:]) if p else None
        print(('✓ %s · %s' % (nombre, v or '')) if p else '✗ %s no encontrado (%s)' % (nombre, nota))
        if not p and nombre in ('git', 'node'): ok = False
    try:
        import importlib.util
        falta = [m for m in ('pdfplumber', 'pypdf') if importlib.util.find_spec(m) is None]
    except Exception: falta = ['pdfplumber', 'pypdf']  # noqa: BLE001
    print('✓ pdfplumber y pypdf' if not falta else '✗ faltan módulos de Python: %s → python -m pip install --user -r scripts/requirements.txt' % ', '.join(falta))
    print('\nCarpetas')
    print('  público :', PUB)
    print('  privado :', INT, '' if (INT / 'datos' / 'registro.json').exists() else '  ✗ NO ENCONTRADO (manual, capítulo 3: clonar lex-studium-interno)')
    print('  consulta:', CONSULTA, '(PDF comerciales: fuera de los repositorios)')
    try:
        CONSULTA.relative_to(PUB); fallo('LEX_CONSULTA no puede estar dentro del repositorio público.')
    except ValueError: pass
    CONSULTA.mkdir(parents=True, exist_ok=True)
    if programa('git', False):
        git(PUB, 'config', 'core.hooksPath', 'scripts/hooks', salir=False)
        print('✓ Guardia de Git activada en el repositorio público (scripts/hooks/pre-commit)')
        if (INT / '.githooks').exists():
            git(INT, 'config', 'core.hooksPath', '.githooks', salir=False)
            print('✓ Guardia de Git activada en el repositorio privado (.githooks/pre-commit)')
    if not (PUB / 'node_modules' / 'playwright').exists():
        print('\nPara generar PDF y ejecutar las pruebas hace falta Playwright (una sola vez):\n  npm ci\n  npx playwright install chromium')
    print('\n' + ('Equipo listo.' if ok else 'Corrija lo marcado con ✗ y vuelva a ejecutar «python scripts/lex.py instalar».'))


def sincronizar(a):
    if not (INT / '.git').exists(): fallo('No se encuentra el repositorio privado en %s.' % INT)
    git(INT, 'pull', '--rebase', '--autostash', salir=False)
    git(INT, 'add', '-A')
    if subprocess.run([programa('git'), '-C', str(INT), 'diff', '--cached', '--quiet']).returncode:
        git(INT, 'commit', '-m', 'Cambios de administración (%s)' % datetime.date.today().isoformat())
    git(INT, 'push', salir=False)
    git(PUB, 'pull', '--ff-only', salir=False)


def panel(a):
    if not a.sin_sincronizar:
        print('Sincronizando con GitHub…')
        git(INT, 'pull', '--rebase', '--autostash', salir=False); git(PUB, 'pull', '--ff-only', salir=False)
    args = [sys.executable, '-I', '-u', PUB / 'scripts' / 'panel' / 'panel.py', '--puerto', str(a.puerto)] + (['--sin-navegador'] if a.sin_navegador else [])
    try: subprocess.run([str(x) for x in args], env=ENV)
    except KeyboardInterrupt: pass


def estado(a):
    leer = lambda f, d: json.loads(Path(f).read_text(encoding='utf-8')) if Path(f).exists() else d
    l = leer(INT / 'vigilancia' / 'latido.json', {}); c = leer(INT / 'vigilancia' / 'cuota.json', {})
    ip = leer(INT / 'vigilancia' / 'propuestas' / 'indice.json', {'propuestas': {}})['propuestas']
    print('Vigilancia: última revisión correcta %s · %s ediciones en la última ejecución · errores: %s' % (l.get('ultima_ok', '—'), l.get('revisadas', '—'), len(l.get('errores') or [])))
    print('Cuota de Actions: %s de %s minutos este mes' % (c.get('estimados', '—'), c.get('limite', 1500)))
    print('Propuestas pendientes: %d' % sum(1 for e in ip.values() if e['estado'] == 'pendiente'))
    dec = leer(INT / 'datos' / 'decisiones.json', {'normas': {}})['normas']
    for n, r in leer(INT / 'datos' / 'registro.json', {'normas': {}})['normas'].items():
        t = leer(INT / 'borradores' / n / 'texto.json', {}).get('compilacion', {})
        ap = (dec.get(n) or {}).get('aprobacion')
        print('  %-6s v%-3s %-45s %s' % (n, t.get('version', '—'), json.dumps((t.get('resumen') or {}).get('texto', {}), ensure_ascii=False)[:45],
                                       'aprobada v%s' % ap['version'] if ap else 'sin aprobar'))


def vigilar(a):
    correr(nd(PUB / 'scripts' / 'vigilancia' / 'vigilar-diario.mjs', '--interno', INT, *(['--desde', a.desde] if a.desde else []), *(['--documentos'] if a.documentos else [])))


def procesar(a):
    if a.consulta:
        pdf = (CONSULTA / a.consulta) if not Path(a.consulta).is_absolute() else Path(a.consulta)
        correr(py('extraer.py', a.norma, pdf))
    correr(py('contrastar.py', a.norma))
    correr(nd(COMP / 'verificar-ro.mjs', a.norma), salir=False)
    correr(py('localizar_reformas.py', a.norma, '--bajar'), salir=False)      # PDF oficiales de las ediciones citadas
    correr(py('localizar_reformas.py', a.norma, '--registrar'), salir=False)
    correr(py('localizar_reformas.py', a.norma, '--ocr'), salir=False)         # páginas que el OCR (GitHub Actions) señala
    correr(py('reformas.py', a.norma))
    correr(py('compilar.py', a.norma))
    correr(nd(COMP / 'pdf.mjs', a.norma))


def publicar_cli(a, accion):
    extra, frase = [], 'PUBLICAR %s' % a.norma
    if accion == 'restaurar': extra, frase = ['--restaurar', str(a.version)], 'RESTAURAR %s v%d' % (a.norma, a.version)
    if accion == 'retirar': extra, frase = ['--retirar'], 'RETIRAR %s' % a.norma
    confirmar(frase)
    correr(py('publicar.py', a.norma, *extra))
    ruta = 'biblioteca/compilaciones/%s' % a.norma
    git(PUB, 'add', '-A', '--', ruta)
    git(PUB, 'commit', '-m', '%s: %s' % ({'publicar': 'Publica', 'restaurar': 'Restaura', 'retirar': 'Retira'}[accion], a.norma))
    git(PUB, 'push', 'origin', 'HEAD')
    sincronizar(a)


def respaldo(a):
    destino = Path(a.destino).expanduser().resolve() if a.destino else Path.home() / 'lex-studium-respaldos'
    for repo in (PUB, INT):
        try: destino.relative_to(repo); fallo('El destino del respaldo no puede estar dentro de un repositorio.')
        except ValueError: pass
    destino.mkdir(parents=True, exist_ok=True)
    marca = datetime.datetime.now().strftime('%Y%m%d-%H%M')
    for nombre, repo in (('lex-studium', PUB), ('lex-studium-interno', INT)):
        f = destino / ('%s-%s.bundle' % (nombre, marca))
        git(repo, 'bundle', 'create', f, '--all')
        print('✓', f)
    print('Respaldo completo con todo el historial. Para recuperar: git clone <archivo.bundle> <carpeta> (manual, capítulo 9).')
    print('Los PDF comerciales de %s no se incluyen: consérvelos aparte.' % CONSULTA)


def pruebas(a):
    correr(nd(PUB / 'scripts' / 'verify-content.mjs'), salir=False)
    correr(nd(COMP / 'verificar.mjs'), salir=False)
    if (PUB / 'node_modules' / 'playwright').exists():
        for s in ('pruebas-vistas.mjs', 'pruebas-bloqueos.mjs', 'pruebas-globo.mjs'): correr(nd(PUB / 'scripts' / s), salir=False)
    else: print('(Playwright no instalado: se omiten las pruebas visuales; ver manual, capítulo 2)')


def main():
    ap = argparse.ArgumentParser(prog='lex.py', description='Administración de Lex Studium', add_help=False)
    sub = ap.add_subparsers(dest='orden')
    sub.add_parser('ayuda'); sub.add_parser('instalar'); sub.add_parser('estado'); sub.add_parser('sincronizar'); sub.add_parser('guardia'); sub.add_parser('pruebas')
    p = sub.add_parser('panel'); p.add_argument('--puerto', type=int, default=8765); p.add_argument('--sin-navegador', action='store_true'); p.add_argument('--sin-sincronizar', action='store_true')
    p = sub.add_parser('vigilar'); p.add_argument('--desde'); p.add_argument('--documentos', action='store_true')
    p = sub.add_parser('procesar'); p.add_argument('norma'); p.add_argument('--consulta')
    for o in ('compilar', 'pdf', 'publicar', 'retirar'): sub.add_parser(o).add_argument('norma')
    p = sub.add_parser('restaurar'); p.add_argument('norma'); p.add_argument('version', type=int)
    p = sub.add_parser('respaldo'); p.add_argument('--destino')
    a = ap.parse_args()
    if a.orden in (None, 'ayuda'): print(__doc__); return
    if a.orden != 'instalar' and not (INT / 'datos' / 'registro.json').exists():
        fallo('No se encuentra el repositorio privado en %s. Ejecute «python scripts/lex.py instalar» y siga el manual.' % INT)
    {'instalar': instalar, 'panel': panel, 'estado': estado, 'sincronizar': sincronizar, 'vigilar': vigilar, 'procesar': procesar,
     'compilar': lambda a: correr(py('compilar.py', a.norma)), 'pdf': lambda a: correr(nd(COMP / 'pdf.mjs', a.norma)),
     'publicar': lambda a: publicar_cli(a, 'publicar'), 'restaurar': lambda a: publicar_cli(a, 'restaurar'),
     'retirar': lambda a: publicar_cli(a, 'retirar'), 'guardia': lambda a: correr(py('guardia.py')),
     'pruebas': pruebas, 'respaldo': respaldo}[a.orden](a)


if __name__ == '__main__':
    main()
