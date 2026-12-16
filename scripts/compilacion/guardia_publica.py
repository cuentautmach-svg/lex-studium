"""Guardia del repositorio PÚBLICO: impide que un commit publique por accidente datos privados o borradores.

Uso:  python scripts/compilacion/guardia_publica.py            revisa lo preparado para el commit (gancho pre-commit)
      python scripts/compilacion/guardia_publica.py --todo     revisa todos los archivos del repositorio (CI)
Rechaza:
  · carpetas que solo existen en el repositorio privado (borradores/, datos/, trabajo/, vigilancia/, oficiales/, respaldos/…);
  · cualquier archivo idéntico a una edición comercial de consulta (si el repositorio privado está disponible para comparar);
  · en biblioteca/ y docs/: la advertencia de borrador («BORRADOR DE COMPILACIÓN…»), nombres o textos característicos de
    las ediciones comerciales (huellas.json) y PDF fuera de biblioteca/originales/ y de las compilaciones aprobadas;
  · archivos de más de 90 MB.
Si el commit toca biblioteca/compilaciones/, ejecuta además scripts/compilacion/verificar.mjs (solo versiones aprobadas).
Termina con código 1 si encuentra algo; no borra ni mueve nada.
"""
import argparse, json, re, shutil, subprocess, sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[1]
sys.path.insert(0, str(AQUI))
from modelo import AVISO_BORRADOR  # noqa: E402

PRIVADAS = ('borradores/', 'datos/', 'trabajo/', 'vigilancia/', 'oficiales/', 'respaldos/', 'consulta/', 'lex-studium-consulta/', 'lex-studium-interno/')
PDF_PERMITIDO = re.compile(r'biblioteca/originales/[^/]+\.pdf|biblioteca/compilaciones/(n\d{1,3}|t-[a-z0-9]{2,12})/\1-lex-v\d+\.pdf')
MAX = 90 * 1024 * 1024


def sha256(p):
    import hashlib
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()


def lista(todo):
    args = ['git', 'ls-files', '-z'] if todo else ['git', 'diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']
    return [x for x in subprocess.run(args, cwd=RAIZ, capture_output=True, check=True).stdout.decode().split('\0') if x]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--todo', action='store_true')
    a = ap.parse_args()
    H = json.loads((AQUI / 'huellas.json').read_text(encoding='utf-8'))['archivos_prohibidos']
    rx = lambda s: re.compile(s[4:], re.I) if s.startswith('(?i)') else re.compile(s)
    nombres, textos = [rx(s) for s in H['patrones_nombre']], H['texto_binario']
    import os
    interno = Path(os.environ.get('LEX_INTERNO') or RAIZ.parent / 'lex-studium-interno')
    consultas = set()
    for p in (interno / 'trabajo' / 'candidatos').glob('*.json') if interno.exists() else []:
        try: consultas.add(json.loads(p.read_text(encoding='utf-8'))['consulta']['sha256'])
        except (OSError, ValueError, KeyError): pass
    archivos, mal = lista(a.todo), []
    for rel in archivos:
        r = RAIZ / rel
        if not r.is_file(): continue
        if rel.startswith(PRIVADAS): mal.append('%s: carpeta del repositorio privado' % rel); continue
        if r.stat().st_size > MAX: mal.append('%s: más de 90 MB' % rel)
        if consultas and r.stat().st_size and sha256(r) in consultas: mal.append('%s: es una edición comercial de consulta' % rel)
        if not rel.startswith(('biblioteca/', 'docs/')): continue
        if rel.startswith('docs/manual/') or rel == 'docs/compilaciones/sistema.md': continue   # documentan las advertencias
        if any(x.search(r.name) for x in nombres): mal.append('%s: nombre de una edición comercial' % rel)
        if r.suffix.lower() == '.pdf':
            if not PDF_PERMITIDO.fullmatch(rel): mal.append('%s: PDF fuera de biblioteca/originales/ y de las compilaciones aprobadas' % rel)
            continue
        if r.suffix.lower() in ('.json', '.md', '.html', '.txt', '.csv', '.js', '.xml'):
            t = r.read_text(encoding='utf-8', errors='ignore')
            if AVISO_BORRADOR in t: mal.append('%s: contiene la advertencia de BORRADOR (los borradores nunca se publican)' % rel)
            for b in textos:
                if b in t: mal.append('%s: contiene «%s»' % (rel, b))
    if any(x.startswith('biblioteca/compilaciones/') for x in archivos) and not mal:
        node = shutil.which('node')
        if not node: mal.append('Node.js no está disponible para verificar las compilaciones')
        elif subprocess.run([node, str(AQUI / 'verificar.mjs')], cwd=RAIZ).returncode: mal.append('verificar.mjs rechazó las compilaciones')
    if mal:
        print('Guardia del repositorio público: %d problemas; no se guarda nada:\n  · %s' % (len(mal), '\n  · '.join(mal[:80])), file=sys.stderr)
        sys.exit(1)
    print('Guardia del repositorio público: %d archivos revisados, sin problemas.' % len(archivos))


if __name__ == '__main__':
    main()
