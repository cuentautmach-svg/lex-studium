"""Anota en los datos del lector la página del PDF original donde empieza cada artículo («pag»).

Uso (fuera de línea; requiere pdftotext de Poppler):
  python3 scripts/lector/paginar.py constitucion.pdf biblioteca/textos/n1.json

Recorre las partes en orden y busca cada encabezado («Art. 66.-», «PRIMERA.-», «DISPOSICIÓN FINAL») desde la
página del anterior en adelante (el primero, en todo el documento). Si un encabezado no aparece en las seis páginas siguientes, lo deja sin página
y lo informa. No cambia el texto.
"""
import json, re, subprocess, sys

ORD = ['PRIMERA', 'SEGUNDA', 'TERCERA', 'CUARTA', 'QUINTA', 'SEXTA', 'SÉPTIMA', 'OCTAVA', 'NOVENA', 'DÉCIMA', 'UNDÉCIMA',
       'DUODÉCIMA', 'DECIMOTERCERA', 'DECIMOCUARTA', 'DECIMOQUINTA', 'DECIMOSEXTA', 'DECIMOSÉPTIMA', 'DECIMOCTAVA',
       'DECIMONOVENA', 'VIGÉSIMA', 'VIGESIMOPRIMERA', 'VIGESIMOSEGUNDA', 'VIGESIMOTERCERA', 'VIGESIMOCUARTA',
       'VIGESIMOQUINTA', 'VIGESIMOSEXTA', 'VIGESIMOSÉPTIMA', 'VIGESIMOCTAVA', 'VIGESIMONOVENA', 'TRIGÉSIMA']
pdf, destino = sys.argv[1], sys.argv[2]
paginas = subprocess.run(['pdftotext', pdf, '-'], capture_output=True, text=True, check=True).stdout.split('\f')
d = json.load(open(destino, encoding='utf-8'))
pag, falta, primero = 1, [], True
for p in d['partes']:
    if p['tipo'] != 'art': continue
    z = p.get('zona', 'cuerpo')
    if z in ('cuerpo', 'rt'): rx = re.compile(r'A[rl]t\.\s*-?\s*%s\s*\.-' % re.escape(p['num']))
    elif z == 'dt': rx = re.compile(r'\b%s\.-' % ORD[int(p['id'].split('-')[1]) - 1])
    elif z == 'dd': rx = re.compile(r'DISPOSICIÓN DEROGATORIA')
    else: rx = re.compile(r'DISPOSICIÓN FINAL')
    for k in range(pag, len(paginas) if primero else min(len(paginas), pag + 7)):
        if rx.search(paginas[k - 1]): pag = k; p['pag'] = k; primero = False; break
    else: falta.append(p['id'])
sig = None                         # los encabezados toman la página del primer artículo que les sigue
for p in reversed(d['partes']):
    if p['tipo'] == 'art' and 'pag' in p: sig = p['pag']
    elif p['tipo'] == 'h' and sig: p['pag'] = sig
json.dump(d, open(destino, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('páginas anotadas: %d; sin página: %d %s' % (sum(1 for p in d['partes'] if p['tipo'] == 'art' and 'pag' in p), len(falta), falta[:12]))
