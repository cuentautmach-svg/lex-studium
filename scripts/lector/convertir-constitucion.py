"""Convierte el PDF de la Constitución publicado por la Asamblea Nacional en datos del lector.

Uso (fuera de línea; requiere pdftotext de Poppler en la computadora que convierte; el sitio no lo usa):
  python3 scripts/lector/convertir-constitucion.py constitucion.pdf biblioteca/textos/n1.json
  python3 scripts/lector/paginar.py constitucion.pdf biblioteca/textos/n1.json   (páginas del PDF)

Fuente: https://www.asambleanacional.gob.ec/sites/default/files/constituciondelarepublicadelecuador-incluyereformas-consultapopular7demayo.pdf
(texto con las reformas de la consulta popular de 7 de mayo de 2011; no incluye enmiendas posteriores).

El PDF está maquetado en pliegos de dos páginas. El orden de lectura se reconstruye con la posición
de cada renglón (media página izquierda y luego derecha, de arriba abajo). El script no corrige ni
reescribe el texto: separa títulos, capítulos, secciones, artículos y disposiciones, une los renglones
partidos por la maquetación, aparta las notas al pie y comprueba que la numeración sea continua.
Si la comprobación falla, se detiene sin escribir nada. """
import html, json, re, subprocess, sys

ORD = ['PRIMERA', 'SEGUNDA', 'TERCERA', 'CUARTA', 'QUINTA', 'SEXTA', 'SÉPTIMA', 'OCTAVA', 'NOVENA', 'DÉCIMA',
       'UNDÉCIMA', 'DUODÉCIMA', 'DECIMOTERCERA', 'DECIMOCUARTA', 'DECIMOQUINTA', 'DECIMOSEXTA', 'DECIMOSÉPTIMA',
       'DECIMOCTAVA', 'DECIMONOVENA', 'VIGÉSIMA', 'VIGESIMOPRIMERA', 'VIGESIMOSEGUNDA', 'VIGESIMOTERCERA',
       'VIGESIMOCUARTA', 'VIGESIMOQUINTA', 'VIGESIMOSEXTA', 'VIGESIMOSÉPTIMA', 'VIGESIMOCTAVA', 'VIGESIMONOVENA', 'TRIGÉSIMA']

# 1. Renglones en orden de lectura
bb = subprocess.run(['pdftotext', '-bbox-layout', sys.argv[1], '-'], capture_output=True, text=True, check=True).stdout
src = []
for pg in re.finditer(r'<page width="([\d.]+)" height="[\d.]+">(.*?)</page>', bb, re.S):
    w, filas = float(pg.group(1)), []
    for ln in re.finditer(r'<line xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>(.*?)</line>', pg.group(2), re.S):
        x, y = float(ln.group(1)), float(ln.group(2))
        filas.append((1 if x >= w / 2 - 5 else 0, round(y, 1), x, ' '.join(html.unescape(t) for t in re.findall(r'<word[^>]*>(.*?)</word>', ln.group(3)))))
    src += [f[3] for f in sorted(filas)] + ['']
ini = next(i for i, l in enumerate(src) if l.strip() == 'Título I' and i > 300)
fin = next(i for i, l in enumerate(src) if i > ini and l.strip().startswith('FERNANDO CORDERO CUEVA'))
cuerpo, apendice = src[ini:fin], src[fin:]

# 2. Notas del anexo «Evolución normativa» (reformas de 2011): «7.- El primer inciso del artículo fue sustituido…»
anexo, cur = {}, None
for l in apendice:
    t = l.strip(); m = re.match(r'^(\d{1,2})\.-\s+(.*)', t)
    if m: cur = m.group(1); anexo[cur] = m.group(2); continue
    if re.match(r'^(Artículo \d+|DISPOSICIÓN|RÉGIMEN|VIGÉSIMO|NUMERAL)', t): cur = None; continue
    if cur and t and not re.fullmatch(r'\d+', t): anexo[cur] += ' ' + t
anexo = {k: re.sub(r'\s+', ' ', v).strip() for k, v in anexo.items()}

# 3. Notas al pie de página y números de página. En el orden de lectura la nota aparece así:
#    «Numeral sustituido por la aprobación de la pregunta…» / «1» (llamada) / «Consulta Popular…» / «58» (página)
NOTA = re.compile(r'^(?:Numeral|Inciso|Artículo|Literal|Disposición|Texto|Párrafo) (?:sustituid|reformad|agregad|añadid|eliminad|derogad|incorporad|incluid|suprimid)\w* por\b')
pie, limpio, en_nota = {}, [], None
for l in cuerpo:
    t = l.strip()
    if en_nota is not None:
        if en_nota == '' and re.fullmatch(r'\d{1,2}', t): en_nota = t; pie[t] = texto_nota; continue
        if re.fullmatch(r'\d+', t) or not t: en_nota = None; continue
        if en_nota: pie[en_nota] += ' ' + t
        else: texto_nota += ' ' + t
        continue
    if NOTA.match(t): en_nota, texto_nota = '', t; continue
    if re.fullmatch(r'\d+', t) or t in ('Constitución', 'de la República del Ecuador'): continue
    limpio.append(t)
pie = {k: re.sub(r'\s+', ' ', v).strip() for k, v in pie.items()}
for i in range(len(limpio) - 1):   # «5 Art.» en un renglón y «180.- …» en el siguiente
    if re.fullmatch(r'(\d{1,2})?\s?“?A[rl]t\.', limpio[i]) and re.match(r'\d+\s*\.-', limpio[i + 1]):
        limpio[i], limpio[i + 1] = limpio[i] + ' ' + limpio[i + 1], ''
    elif re.fullmatch(r'\d{1,2}\.|[a-z]\)', limpio[i]) and limpio[i + 1]:   # «8.» en un renglón y el texto del numeral en el siguiente
        limpio[i], limpio[i + 1] = limpio[i] + ' ' + limpio[i + 1], ''

# 4. Estructura
H1 = re.compile(r'^(?:TÍTULO|Título)\s+[IVXL]+$')
H2 = re.compile(r'^(?:CAPÍTULO|Capítulo)\s+\w+$')
H3 = re.compile(r'^(?:SECCIÓN|Sección)\s+\w+$')
H4 = re.compile(r'^(?:PARÁGRAFO|Parágrafo)\s+\w+$')
HE = {'DISPOSICIONES TRANSITORIAS': 'dt', 'DISPOSICIÓN DEROGATORIA': 'dd', 'RÉGIMEN DE TRANSICIÓN': 'rt', 'DISPOSICIÓN FINAL': 'df'}
ART = re.compile(r'^(\d{1,2})?\s?“?A[rl]t\.(?:-)?\s*(\d+)\s*\.-\s*(.*)$')  # «Alt. 426» y «Art.- 16.-» son erratas del PDF
DT = re.compile(r'^(\d{1,2})?\s?(' + '|'.join(ORD) + r')\.-\s*(.*)$')
cap = lambda s: ' '.join(w if re.fullmatch(r'[IVXL]+', w) and i else (w.capitalize() if not i else w.lower()) for i, w in enumerate(s.split()))

partes, actual, zona, nombre_de, n_h = [], None, 'cuerpo', None, 0
def nuevo_parrafo(prev, l):
    return bool(re.match(r'^(\d+\.\s|[a-z]\)\s|“)', l)) or (prev.rstrip().endswith(('.', ':', ';', '.”')) and l[:1].isupper())
def encabezado(nivel, rotulo, con_nombre=True):
    global n_h, actual, nombre_de
    n_h += 1; actual = {'tipo': 'h', 'id': 'h-%d' % n_h, 'nivel': nivel, 'rotulo': rotulo, 'nombre': ''}
    partes.append(actual); nombre_de = actual if con_nombre else None
for t in limpio:
    if not t: continue
    mm = re.search(r'([.;:,”a-záéíóú])\s?(\d{1,2})$', t)
    if mm and mm.group(2) in pie and actual is not None and actual['tipo'] == 'art':   # llamada a nota al final del renglón
        actual.setdefault('pie', []).append(mm.group(2)); t = t[:mm.start(2)].rstrip()
    if nombre_de is not None:
        nombre_de['nombre'] = t; nombre_de = None; continue
    if t in HE:
        zona = HE[t]; encabezado(1, cap(t), False)
        if zona in ('dd', 'df'):
            actual = {'tipo': 'art', 'id': zona, 'num': cap(t), 'p': [], 'zona': zona}; partes.append(actual)
        continue
    if H1.match(t): encabezado(1, cap(t)); continue
    if H2.match(t): encabezado(2, cap(t)); continue
    if H3.match(t): encabezado(3, cap(t)); continue
    if H4.match(t): encabezado(4, cap(t)); continue
    m = ART.match(t) if zona in ('cuerpo', 'rt') else None
    d = DT.match(t) if zona == 'dt' else None
    if m:
        pre = 'art' if zona == 'cuerpo' else 'rt'
        actual = {'tipo': 'art', 'id': '%s-%s' % (pre, m.group(2)), 'num': m.group(2), 'p': [m.group(3)], 'zona': zona}
        if m.group(1) in pie: actual['pie'] = [m.group(1)]
        partes.append(actual); continue
    if d:
        actual = {'tipo': 'art', 'id': 'dt-%d' % (ORD.index(d.group(2)) + 1), 'num': cap(d.group(2)), 'p': [d.group(3)], 'zona': 'dt'}
        if d.group(1) in pie: actual['pie'] = [d.group(1)]
        partes.append(actual); continue
    if actual is None or actual['tipo'] != 'art': continue
    p = actual['p']
    if p and re.search(r'[a-záéíóúñ]-$', p[-1]) and t[:1].islower(): p[-1] = p[-1][:-1] + t   # palabra partida por guion
    elif p and not nuevo_parrafo(p[-1], t): p[-1] += ' ' + t
    else: p.append(t)

# 5. Llamadas a notas al pie dentro del texto («…sancionados de conformidad con la ley.2»)
for p in partes:
    if p['tipo'] != 'art': continue
    marcas = p.get('pie', [])
    def quitar(m):
        if m.group(2) in pie: marcas.append(m.group(2)); return m.group(1)
        return m.group(0)
    p['p'] = [re.sub(r'([.;:,”a-záéíóú])(\d{1,2})(?=\s|$)', quitar, re.sub(r'\s+', ' ', x).strip()) for x in p['p'] if x.strip()]
    if marcas: p['pie'] = sorted(set(marcas), key=int)

# 6. Comprobaciones
def serie(pre, n):
    nums = [int(p['id'].split('-')[1]) for p in partes if p['tipo'] == 'art' and p['id'].startswith(pre + '-')]
    return nums == list(range(1, n + 1)), nums
for pre, n in (('art', 444), ('dt', 30), ('rt', 30)):
    ok, nums = serie(pre, n)
    if not ok: sys.exit('Numeración incompleta en %s: %d elementos; saltos %s' % (pre, len(nums), [(a, b) for a, b in zip(nums, nums[1:]) if b != a + 1][:10]))
vacios = [p['id'] for p in partes if p['tipo'] == 'art' and not p['p']]
sin_nombre = [p['rotulo'] for p in partes if p['tipo'] == 'h' and not p['nombre'] and p['rotulo'] not in [cap(k) for k in HE]]
if vacios or sin_nombre: sys.exit('Artículos vacíos %s; encabezados sin nombre %s' % (vacios, sin_nombre[:10]))

out = {
    'id': 'n1', 'titulo': 'Constitución de la República del Ecuador', 'version': 1,
    'fuente': {'editor': 'Asamblea Nacional del Ecuador',
               'documento': 'https://www.asambleanacional.gob.ec/sites/default/files/constituciondelarepublicadelecuador-incluyereformas-consultapopular7demayo.pdf',
               'publicacion': 'Registro Oficial n.º 449, 20 de octubre de 2008',
               'corte': 'Incluye las reformas aprobadas en el referéndum y consulta popular de 7 de mayo de 2011',
               'tipo': 'edicion', 'original': 'biblioteca/originales/n1.pdf',
               'aviso': 'Este texto no incorpora las enmiendas publicadas en 2021 (Tercer Suplemento del Registro Oficial n.º 377) y 2024 (Tercer Suplemento n.º 568). Para citar, contrasta con el Registro Oficial.'},
    'partes': partes, 'notas_pie': pie, 'notas_anexo': anexo}
json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('artículos 444, transitorias 30, régimen de transición 30; encabezados %d; notas al pie %d; notas del anexo %d' % (n_h, len(pie), len(anexo)))
