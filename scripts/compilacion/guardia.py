"""Guardia del repositorio privado lex-studium-interno: impide guardar en él lo que nunca debe estar en un repositorio.

Uso:  python3 scripts/compilacion/guardia.py            revisa toda la copia de trabajo de LEX_INTERNO
      python3 scripts/compilacion/guardia.py --staged   revisa solo lo preparado para el commit (gancho pre-commit)
Rechaza:
  · cualquier PDF que no sea un documento oficial registrado en oficiales/catalogo.json con su sha256 y una URL de un
    portal oficial (los PDF de los borradores se regeneran con pdf.mjs y no se guardan);
  · cualquier archivo con el sha256 de una edición comercial de consulta (sus huellas están en trabajo/candidatos);
  · nombres de archivo o textos característicos de las ediciones comerciales (huellas.json), salvo en los registros de la
    vigilancia cuyas líneas procedan todas de un portal oficial (los sumarios oficiales pueden nombrar a cualquier empresa);
  · archivos de más de 90 MB (límite de GitHub: 100 MB).
Los resultados del OCR (ocr/resultados/<sha256>.json) son texto de ediciones oficiales: no se buscan en ellos los textos
de las ediciones comerciales si su huella coincide con el nombre del archivo, con un documento oficial del catálogo
(conservado o descartado) y su URL es de un portal oficial.
Termina con código 1 si encuentra algo; no borra ni mueve nada.
"""
import argparse, json, subprocess, sys
from pathlib import Path
from urllib.parse import urlparse
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import interno, sha256, leer_json

AQUI = Path(__file__).resolve().parent
OFICIALES = ('.gob.ec', 'un.org', '.un.org', 'ohchr.org', 'oas.org', 'ilo.org', 'hcch.net', 'comunidadandina.org')
MAX = 90 * 1024 * 1024


def oficial(url):
    h = (urlparse(url or '').hostname or '').lower()
    return any(h == d.lstrip('.') or h.endswith(d if d.startswith('.') else '.' + d) for d in OFICIALES)


def registro_oficial(t):
    """Registro de la vigilancia (una publicación oficial por línea, con su URL): sus sumarios pueden nombrar a cualquier
    empresa o persona, así que no se buscan en ellos los textos de las ediciones comerciales, pero cada línea debe ser oficial."""
    try:
        lineas = [json.loads(x) for x in t.splitlines() if x.strip()]
    except ValueError:
        return False
    return bool(lineas) and all(isinstance(x, dict) and oficial(x.get('url')) for x in lineas)


def resultado_ocr(rel, t, huellas):
    """Resultado del OCR de una edición oficial registrada en el catálogo (su texto puede nombrar a cualquier empresa)."""
    if not (rel.startswith('ocr/resultados/') and rel.endswith('.json')): return False
    try: f = json.loads(t).get('fuente') or {}
    except ValueError: return False
    sha = f.get('sha256')
    return bool(sha) and rel == 'ocr/resultados/%s.json' % sha and sha in huellas and oficial(f.get('url'))


def archivos(base, staged):
    if staged:
        out = subprocess.run(['git', 'diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], cwd=base, capture_output=True)
        return [x for x in out.stdout.decode().split('\0') if x]
    try:
        out = subprocess.run(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], cwd=base, capture_output=True, check=True)
        return [x for x in out.stdout.decode().split('\0') if x]
    except (subprocess.CalledProcessError, FileNotFoundError):
        return [str(p.relative_to(base)) for p in base.rglob('*') if p.is_file() and '.git' not in p.parts]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--staged', action='store_true')
    a = ap.parse_args()
    base = interno()
    H = leer_json(AQUI / 'huellas.json')
    import re
    rx = lambda s: re.compile(s[4:], re.I) if s.startswith('(?i)') else re.compile(s)
    nombres = [rx(s) for s in H['archivos_prohibidos']['patrones_nombre']]
    textos = H['archivos_prohibidos']['texto_binario']
    consultas = {leer_json(p).get('consulta', {}).get('sha256') for p in (base / 'trabajo' / 'candidatos').glob('*.json')} - {None}
    catalogo = leer_json(base / 'oficiales' / 'catalogo.json', {'documentos': []})
    cat = {x['archivo']: x for x in catalogo['documentos']}
    huellas = ({x.get(k) for x in catalogo['documentos'] for k in ('sha256', 'sha256_pdf')} |
               {x.get(k) for x in catalogo.get('descartados', []) for k in ('sha256', 'sha256_pdf')}) - {None}
    mal = []
    lista = archivos(base, a.staged)
    for rel in lista:
        r = base / rel
        if not r.is_file(): continue
        if r.stat().st_size > MAX: mal.append('%s: más de 90 MB' % rel)
        if any(x.search(r.name) for x in nombres): mal.append('%s: nombre de una edición comercial de consulta' % rel)
        if r.suffix.lower() == '.pdf':
            c = cat.get(rel[len('oficiales/'):]) if rel.startswith('oficiales/') else None
            if not c: mal.append('%s: PDF no registrado como documento oficial en oficiales/catalogo.json' % rel); continue
            if c.get('sha256') != sha256(r): mal.append('%s: su sha256 no coincide con el catálogo' % rel)
            if not oficial(c.get('url')): mal.append('%s: la URL registrada no es de un portal oficial' % rel)
        if r.stat().st_size and sha256(r) in consultas: mal.append('%s: es una edición comercial de consulta' % rel)
        if r.suffix.lower() in ('.json', '.jsonl', '.md', '.txt', '.csv', '.html', '.yml', '.yaml'):
            t = r.read_text(encoding='utf-8', errors='ignore')
            if rel.startswith('vigilancia/') and r.suffix.lower() == '.jsonl' and registro_oficial(t): continue
            if resultado_ocr(rel, t, huellas): continue
            for b in textos:
                if b in t: mal.append('%s: contiene «%s»' % (rel, b))
        elif r.suffix.lower() == '.pdf':
            try: t = subprocess.run(['pdftotext', str(r), '-'], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=300).stdout
            except (FileNotFoundError, subprocess.TimeoutExpired): t = ''
            for b in textos:
                if b in t: mal.append('%s: contiene «%s»' % (rel, b))
    if mal:
        print('Guardia de lex-studium-interno: %d problemas; no se guarda nada:\n  · %s' % (len(mal), '\n  · '.join(mal)), file=sys.stderr)
        sys.exit(1)
    print('Guardia de lex-studium-interno: %d archivos revisados, sin problemas.' % len(lista))


if __name__ == '__main__':
    main()
