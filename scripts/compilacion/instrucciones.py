"""Lee las instrucciones de una ley reformatoria y las aplica, en orden, al texto estructurado de la norma reformada.

Lo usan reformar.py (y cualquier norma: COIP, COGEP, Código Civil…). No decide nada jurídico:
  · unidades(texto)            corta la ley en instrucciones: «Artículo N.-», «Art. N.-», «PRIMERA.-»… seguidas de un
                               verbo de reforma (las que están dentro del texto citado no cumplen esa condición)
  · operaciones(unidad)        convierte cada instrucción en operaciones: qué (artículo, número, literal, inciso, frase),
                               cómo (sustituir, agregar a continuación / al final / antes, derogar, suprimir) y el texto
                               oficial citado entre comillas. Lo que no se entiende con certeza queda «no_interpretada».
  · Motor(partes).aplicar(op)  aplica una operación y devuelve si se pudo; si el lugar no existe o es ambiguo, no toca nada
                               y lo informa. El texto nuevo es siempre el que imprime la publicación oficial.
"""
import difflib
import re, unicodedata

ORD = {'primer': 1, 'primero': 1, 'primera': 1, 'segundo': 2, 'segunda': 2, 'tercer': 3, 'tercero': 3, 'tercera': 3, 'cuarto': 4,
       'cuarta': 4, 'quinto': 5, 'quinta': 5, 'sexto': 6, 'sexta': 6, 'séptimo': 7, 'septimo': 7, 'séptima': 7, 'octavo': 8,
       'octava': 8, 'noveno': 9, 'novena': 9, 'décimo': 10, 'decimo': 10, 'décima': 10, 'undécimo': 11, 'duodécimo': 12}
VERBO = (r'(?:Sustit[uú]y|Sustit[uú]ir|Reempl[aá]c|Agr[eé]g|Incorp[oó]r|A[nñ]ád|Ins[eé]rt|Der[oó]g|Supr[ií]m|Elim[ií]n|Incl[uú]y|'
         r'Ref[oó]rm|Modif[ií](?:c|qu)|Renumer|Efect[uú]|Real[ií]c|En\s+el|En\s+la|En\s+los|En\s+las|Al\s+final|A\s+continuaci[oó]n|'
         r'Luego\s+de|Despu[eé]s\s+de|Antes\s+de|C[aá]mbi|P[oó]n|Ub[ií]qu)')
ORDINALES = (r'(?:(?:D[EÉ]CIMA|VIG[EÉ]SIMA|TRIG[EÉ]SIMA|CUADRAG[EÉ]SIMA)\s*)?(?:PRIMERA|SEGUNDA|TERCERA|CUARTA|QUINTA|SEXTA|S[EÉ]PTIMA|OCTAVA|NOVENA)'
             r'|D[EÉ]CIMA|UND[EÉ]CIMA|DUOD[EÉ]CIMA|VIG[EÉ]SIMA|TRIG[EÉ]SIMA|[ÚU]NICA')
HEAD = re.compile(r'(?:(?<![“"«])\b(?:Art[ií]culo|Art)\.?\s*(\d{1,3}|[ÚU]nico|innumerado)\s*\.?\s*[-–—]+\s*|'
                  r'\b(?i:(' + ORDINALES + r'))(?:\s+(?i:disposici[oó]n\s+reformatoria))?\s*(?:\.?\s*[-–—]+|:-?)\s*|'
                  r'(?<![“"«\w\.])(\d{1,2})\s*\.\s*[-–—]+\s*)'
                  r'(?=' + VERBO + ')')
ABRE, CIERRA = '“"«', '”"»'
CARD = ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce',
        'quince', 'dieciseis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte'] + ['veinti' + x for x in
        ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve']] + ['treinta'] + \
       ['treinta y ' + x for x in ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve']]
# «Uno.- Agrégase…» o, sin guion, «Uno. Agrégase…» (solo con mayúscula inicial: ver operaciones)
SUBW = re.compile(r'(?:(?<=[\.:;”"»])\s+|^)((?i:[a-zñáéíóú]+(?:\s+y\s+[a-zñáéíóú]+)?))\s*\.\s*(?:[-–—]\s*)?(?=(?i:' + VERBO + '))')
MARCA = re.compile(r'(?:([A-ZÁÉÍÓÚ][a-zñáéíóú]+(?:\s+y\s+[a-zñáéíóú]+)?)\s*\.\s*(?:[-–—]\s*)?|(\d{1,2})\s*\.\s*[-–—]\s*)(?=' + VERBO + ')')
SUB99 = re.compile(r'\s+(99)\s*\.\s+(?=(?i:' + VERBO + '))')
# una instrucción de reforma dentro de un texto nuevo sin comillas («… vigente. Sustitúyase el número 4 del artículo 441 …»)
INSTR_DENTRO = re.compile(r'(?:^|[\.:;,]\s+|\n)\s*(?:\d{1,2}\s*\.\s*)?(?:Sustit[uú]y[ae]se|Sustit[uú]ir|Reempl[aá]c[ae]se|Agr[eé]gu?[ae]n?se|'
                          r'Der[oó]gu[ae]n?se|Supr[ií]m[ae]n?se|Elim[ií]n[ae]n?se|Ref[oó]rm[ae]n?se|Incorp[oó]r[ae]n?se|'
                          r'A\s+continuaci[oó]n\s+del?\s+(?:art[ií]culo|n[uú]mero|numeral|inciso|literal))\b')
SUB = re.compile(r'(?:(?<=[\.:;”"»])\s+|^)(\d{1,2}|[a-z])\s*[\.\)](?:\s*-)?\s+(?=' + VERBO + ')')


ORDINAL = (r'(?:primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|sext[oa]|septim[oa]|octav[oa]|noven[oa]|decim[oa]\w*|undecim[oa]|'
           r'duodecim[oa]|unic[oa]|innumerad[oa]|[ivxl]+|\d+)')
ENCAB = re.compile(r'(libro|titulo|capitulo|seccion|paragrafo)\s+' + ORDINAL + r'(?:\s*[.:-]?\s+[^\s].*)?$', re.I)


def llano(s):
    return unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()


def unidades(texto):
    """[(etiqueta, texto)] en el orden de la ley. Las cabeceras de la propia ley se reconocen porque las sigue un verbo."""
    ms = list(HEAD.finditer(texto))
    return [((m.group(1) or m.group(2) or 'n' + m.group(3)).strip(), texto[m.end():ms[i + 1].start() if i + 1 < len(ms) else len(texto)].strip())
            for i, m in enumerate(ms)]


def citas(s):
    """Separa la instrucción del texto citado. Devuelve (instrucción, [citas]). Las comillas internas de una cita (de
    apertura y cierre seguidas) se conservan: la cita termina en el último cierre antes de otra instrucción o del final."""
    out, ins, i = [], [], 0
    citas.reparadas = 0
    ult = 0                                    # última subinstrucción numerada vista fuera de comillas
    while i < len(s):
        c = s[i]
        m = MARCA.match(s, i) if (i == 0 or s[i - 1].isspace()) else None
        if m and c not in ABRE:
            v = valor_marca(m.group(1) or m.group(2))
            if v: ult = v
        if c in ABRE:
            # la cita llega hasta el cierre que la balancea (con comillas tipográficas) o hasta el siguiente cierre «"»
            prof, j = 0, i
            while j < len(s):
                if s[j] in '“«' or (s[j] == '"' and j == i): prof += 1
                elif s[j] in '”»' or (s[j] == '"' and j > i):
                    prof -= 1
                    if prof == 0: break
                j += 1
            # OCR: si falta la comilla de cierre, la cita absorbe la subinstrucción siguiente («… Dos.- En el artículo 443…»)
            if ult:
                for mm in MARCA.finditer(s, i + 1, j):
                    if s[mm.start() - 1].isspace() and valor_marca(mm.group(1) or mm.group(2)) == ult + 1:
                        out.append(s[i + 1:mm.start()].strip()); ins.append('«%d» ' % (len(out) - 1)); i = mm.start()
                        citas.reparadas += 1; break
                else:
                    out.append(s[i + 1:j].strip()); ins.append('«%d»' % (len(out) - 1)); i = j + 1
                continue
            out.append(s[i + 1:j].strip()); ins.append('«%d»' % (len(out) - 1)); i = j + 1
        else:
            ins.append(c); i += 1
    return ''.join(ins), out


def valor_marca(e):
    e = llano(e).lower().strip()
    return int(e) if e.isdigit() else (CARD.index(e) + 1 if e in CARD else None)


def num_art(s):
    m = re.search(r'art[ií1l]cu[l1i]os?\s+(\d{1,3}(?:[\.\-]\d{1,2})?(?:\s*(?:\(|\.)?\s*innumerado)?)(\s?[A-F]\b)?', s, re.I)
    if not m: return None
    return m.group(1).replace('-', '.') + (m.group(2).strip().upper() if m.group(2) and m.group(2).strip().isupper() else '')


def ordinal(s):
    m = re.match(r'\s*d[eé]cim[oa]\s+(\w+)', s or '', re.I)      # «décimo segundo» → 12
    if m and ordinal(m.group(1)) and ordinal(m.group(1)) < 10: return 10 + ordinal(m.group(1))
    s = llano(s)
    if re.search(r'\bultimo\b|\bfinal\b', s): return -1
    if re.search(r'\bpenultimo\b', s): return -2
    m = re.search(r'\b(' + '|'.join(sorted({llano(k) for k in ORD}, key=len, reverse=True)) + r')\b', s)
    return {llano(k): v for k, v in ORD.items()}[m.group(1)] if m else None


def lugar(s):
    """Dentro de un artículo: [('num', '3'), ('lit', 'b'), ('inc', 2)], de lo más externo a lo más interno."""
    t = llano(s)
    L = []
    t = re.sub(r'\b(numeral|numero)\s+(' + '|'.join(sorted(CARD, key=len, reverse=True)) + r')\b',
               lambda m: '%s %d' % (m.group(1), CARD.index(m.group(2)) + 1), t)
    for m in re.finditer(r'(?:numeral|numero|num\.)\s*(\d{1,2})|literal(?!es)\s*([a-z])\)?|'
                         r'((?:decim\w*\s+(?=(?:primer|segund|tercer|cuart|quint|sext|septim|octav|noven)))?(?:primer|segund|tercer|cuart|quint|sext|septim|octav|noven|decim|penultim|ultim)\w*|final)\s+(?:inciso|parrafo)|'
                         r'(?:inciso|parrafo)\s+((?:primer|segund|tercer|cuart|quint|sext|septim|octav|noven|decim|ultim)\w*|final)', t):
        if m.group(1): L.append(('num', m.group(1), m.start()))
        elif m.group(2): L.append(('lit', m.group(2), m.start()))
        else: L.append(('inc', ordinal(m.group(3) or m.group(4)), m.start()))
    m = re.search(r'(?:incisos|parrafos)\s+((?:\w+)(?:\s*,\s*\w+)*\s+y\s+\w+)', t)
    if m:
        ords = [ordinal(x) for x in re.split(r'\s*,\s*|\s+y\s+', m.group(1))]
        if all(o and o > 0 for o in ords) and ords == list(range(ords[0], ords[-1] + 1)):
            L = [x for x in L if not (x[0] == 'inc' and m.start() <= x[2] <= m.end())] + [('incs', (ords[0], ords[-1]), m.start())]
    m = re.search(r'literales\s+([a-z])\)?((?:\s*,\s*[a-z]\)?)*)\s+y\s+([a-z])\)?', t)
    if m:
        ls = [m.group(1)] + re.findall(r'([a-z])\)?', m.group(2) or '') + [m.group(3)]
        if [ord(x) for x in ls] == list(range(ord(ls[0]), ord(ls[-1]) + 1)): L.append(('lits', (ls[0], ls[-1]), m.start()))
    m = re.search(r'(?:numerales|numeros)\s+(\d{1,2}(?:\s*,\s*\d{1,2})*\s+y\s+\d{1,2})', t)
    if m:
        ns = [int(x) for x in re.findall(r'\d+', m.group(1))]
        if ns == list(range(ns[0], ns[-1] + 1)): L.append(('nums', (str(ns[0]), str(ns[-1])), m.start()))
        elif ns == sorted(set(ns)): L.append(('numl', tuple(str(x) for x in ns), m.start()))   # «numerales 2 y 4»
    # «el inciso segundo del numeral 3»: lo más interno se nombra primero → se ordena de externo a interno
    return [(a, b) for a, b, _ in sorted(L, key=lambda x: -x[2])]


def etq_sub(e):
    return str(CARD.index(llano(e).lower()) + 1) if not e.isdigit() and llano(e).lower() in CARD else e


def operaciones(etq, texto, norma_rx=None):
    """Una instrucción → lista de operaciones. norma_rx: si la instrucción nombra otra norma, se descarta."""
    ins, cs = citas(texto)
    citas_rep = citas.reparadas
    # rótulo de la estructura de la ley reformatoria que sigue a la última cita («… ”. CAPÍTULO II DE LAS REFORMAS AL CÓDIGO
    # ORGÁNICO DE LAS ENTIDADES…»): no forma parte de la instrucción (si se leyera, la unidad pasaría por reforma de otra norma)
    ins = re.sub(r'(«\d+»\s*[.;]?)\s+(?:CAP[IÍ]TULO|T[IÍ]TULO|SECCI[OÓ]N|LIBRO|DISPOSICIONES|REFORMAS\s+A(?:L|\s+L[AO]S?)\b|(?:AL|A\s+LAS?|A\s+LOS)\s+(?:C[OÓ]DIGO|LEY)\s+[A-ZÁÉÍÓÚÑ]{3,})\b[^«»]*$', r'\1', ins)
    partes = [p for p in SUB.split(ins)]
    # subinstrucciones «1. Sustitúyese… 2. Agrégase…» dentro de «En el artículo N efectúense las siguientes reformas»
    cab, subs = ins, []
    # «…” y agrégase…», «…”; sustitúyese…»: dos instrucciones en una
    ins = re.sub(r'(«\d+»)\s*\.?\s*[,;]?\s*[yY]\s*,?\s+(?=(?i:' + VERBO + '))', r'\1. 99. ', ins)
    # subinstrucciones numeradas (1., 2., …) y literales (a), b), …) en secuencia; se descartan números fuera de orden,
    # que suelen ser numerales del texto nuevo sin comillas
    ms, ult_n, ult_l = [], 0, None
    palabras = [m for m in SUBW.finditer(ins) if llano(m.group(1)).lower() in CARD
                and (re.search(r'\.\s*[-–—]', m.group(0)) or m.group(1)[0].isupper())]
    todas = sorted(list(SUB.finditer(ins)) + list(SUB99.finditer(ins)) + palabras, key=lambda m: m.start())
    for m in todas:
        e = m.group(1)
        if not e.isdigit() and llano(e).lower() in CARD: e = str(CARD.index(llano(e).lower()) + 1)
        if e == '99': ms.append(m); continue          # instrucción compuesta «…” y agrégase…»
        if e.isdigit():
            if int(e) == ult_n + 1: ms.append(m); ult_n = int(e); ult_l = None
        elif (ult_l is None and e == 'a') or (ult_l and ord(e) == ord(ult_l) + 1):
            ms.append(m); ult_l = e
    etqs = []
    if ms and ms[0].group(1) == '99':                 # «Sustitúyese …” y agrégase …»: la primera parte también es instrucción
        subs.append(ins[:ms[0].start()]); etqs.append('')
        cab = ''
        for i, m in enumerate(ms):
            subs.append(ins[m.end():ms[i + 1].start() if i + 1 < len(ms) else len(ins)]); etqs.append(m.group(1))
    elif len(ms) >= 2:
        cab = ins[:ms[0].start()]
        for i, m in enumerate(ms):
            subs.append(ins[m.end():ms[i + 1].start() if i + 1 < len(ms) else len(ins)]); etqs.append(etq_sub(m.group(1)))
    else: subs = [ins]; cab = ''; etqs = ['']
    # texto nuevo sin comillas: «por el siguiente texto: Art. 84.- …» → se toma hasta el final de la subinstrucción
    sin_comillas_dudoso = set()
    for k, sb in enumerate(subs):
        if re.search(r'«\d+»', sb): continue
        m = re.search(r'(siguientes?(?:\s+\w+){0,6}|de conformidad con el siguiente texto|lo siguiente|que dir[aá]n?)\s*:\s*', sb)
        if m and len(sb) - m.end() > 15:
            cs.append(sb[m.end():].strip()); subs[k] = sb[:m.end()] + '«%d»' % (len(cs) - 1)
            if INSTR_DENTRO.search(cs[-1]): sin_comillas_dudoso.add(k)
    if not cs and re.match(r'\s*(en el plazo|dentro del plazo|en un plazo|en el termino)', llano(ins)):
        return [dict(etiqueta=etq, instruccion=llano(ins)[:300], citas=[], accion='no_reforma')]
    cab_ll = llano(re.sub(r'«\d+»', ' ', cab or ins[:200]))
    if norma_rx and re.search(r'\b(ley|codigo|reglamento)\s+(organic|de\s|del\s|para|reformatori|general|integral|monetari|tributari|civil|penal|del\s)', cab_ll) \
            and not re.search(norma_rx, cab_ll) \
            and not re.search(r'(este|presente) codigo', cab_ll):
        return [dict(etiqueta=etq, instruccion=cab_ll[:300], citas=cs, accion='otra_norma')]
    art_cab = num_art(cab) if cab else None
    lug_cab = lugar(cab) if cab else []
    ops = []
    padre = None                    # «2. En el artículo 61 efectúese las siguientes reformas: a) … b) …»
    # varios cambios «“…” por “…”» en una misma subinstrucción (p. ej., literales que el OCR separó del texto):
    # un segmento por cambio; los segmentos siguientes heredan el artículo y el verbo del primero
    PAR = r'«\d+»\s*,?\s*por\s*,?\s*(?:una?\s+|el\s+|la\s+)?«\d+»'
    # lugares de cambio nombrados («En el segundo inciso…», «En el numeral 3…») fuera de las citas
    LUG = r'\b[Ee]n\s+el\s+(?:(?:primer|segund|tercer|cuart|quint|sext|s[eé]ptim|octav|noven|d[eé]cim|[uú]ltim)\w*\s+)+(?:inciso|p[aá]rrafo)'
    seg_e, seg_s, seg_h, seg_g = [], [], [], []
    for g, (e, s) in enumerate(zip(etqs, subs)):
        pares = list(re.finditer(PAR, s))
        if len(pares) >= 2:
            cortes = [0] + [x.end() for x in pares[:-1]] + [len(s)]
            for k in range(len(cortes) - 1):
                seg_e.append(e); seg_s.append(s[cortes[k]:cortes[k + 1]]); seg_h.append(k > 0); seg_g.append(g)
        else: seg_e.append(e); seg_s.append(s); seg_h.append(False); seg_g.append(g)
    for e, s, hereda, grupo in zip(seg_e, seg_s, seg_h, seg_g):
        s_sin = re.sub(r'«\d+»', ' ', s)
        if re.search(r'(efect|realic|introduc|hag)\w*\s+(las\s+)?siguientes\s+(reformas|modificaciones|cambios)', llano(s_sin)) \
                and not re.search(r'«\d+»', s):
            padre = (num_art(s_sin), lugar(s_sin)); continue
        if e.isdigit() and e != '99': padre = None
        art_p, lug_p = padre if (padre and e and not e.isdigit()) else (None, [])
        c = [cs[int(k)] for k in re.findall(r'«(\d+)»', s)]
        nucleo = s[:s.rfind('»') + 1] if '«' in s else s          # lo que sigue a la última cita no es parte de la instrucción
        s_llano = llano(re.sub(r'«\d+»', ' ', nucleo))
        if citas_rep: o_av = ['OCR: no se reconoció una comilla de cierre; la cita se cerró antes de la subinstrucción siguiente (por revisar)']
        else: o_av = []
        o = dict(advertencias=o_av, etiqueta=etq, grupo=grupo, instruccion=re.sub(r'«(\d+)»', lambda m: '“…”', (cab + ' ' + s).strip()).replace('. 99. ', ' y ')[:400], citas=c)
        if norma_rx and re.search(r'\b(?:en|a|de)\s+(?:(?:la|el)\s+)?(ley|codigo|reglamento)\s+(?:organic|general|reformatori|de\s|del\s|para|monetari|tributari|civil|integral)', s_llano) \
                and not re.search(norma_rx, s_llano) \
                and not re.search(r'(este|presente) codigo', s_llano):
            o['accion'] = 'otra_norma'; ops.append(o); continue
        art = num_art(s_sin) or art_p or art_cab
        o['lugar'] = lug_cab + (lug_p if not num_art(s_sin) else []) + lugar(s_sin.split(' por ')[0])
        if grupo in sin_comillas_dudoso:
            o.update(articulo=art, accion='no_interpretada')
            o['advertencias'] = o_av + ['el texto nuevo, sin comillas, parece contener otras instrucciones de reforma '
                                        '(subnúmeros que la lectura no reconoció): revisión humana']
            ops.append(o); continue
        if hereda and not num_art(s_sin) and ops: art = ops[-1].get('articulo')
        if e == '99' and not num_art(s_sin) and ops:       # «…” y agrégase…»: sigue en el mismo artículo (y lugar)
            art = ops[-1].get('articulo')
            if not o['lugar']: o['lugar'] = list(ops[-1].get('lugar') or [])
        o['articulo'] = art
        frase = re.search(r'(?<!siguiente )(?<!siguientes )(frase|palabras?|texto|expresi[oó]n|t[eé]rminos?|signos?|vocablos?|numeros?|guarismos?)\s*:?\s*«\d+»', s, re.I) \
            or (len(c) >= 2 and re.search(r'«\d+»\s*,?\s*por\s*,?\s*(una?\s+|el\s+|la\s+)?«\d+»', s))
        if re.search(r'\b(derog|suprim|elimin)', s_llano):
            o['accion'] = 'suprimir_frase' if (frase and c) else 'derogar'
            if o['accion'] == 'derogar' and not o['lugar'] and not re.search(
                    r'\b(derog|suprim|elimin)\w*\s+(?:de\s+manera\s+expresa\s+|expresamente\s+)?(?:el|los)\s+art', s_llano):
                o['accion'] = 'no_interpretada'      # «Elimínese la sanción … contenida en los artículos 388…»: no es derogar el artículo
            if o['accion'] == 'suprimir_frase': o['buscar'] = c[0]
        elif re.search(r'\b(sustitu|reempla[zc]|cambi)', s_llano) or (re.search(r'\b(modifi[cq]|reform)', s_llano)
                and not re.search(r'\b(agreg|incorpor|anad|insert|añad)', s_llano)):
            if frase and len(c) >= 2: o.update(accion='sustituir_frase', buscar=c[0], poner=c[1])
            elif len(c) == 1 and not frase: o.update(accion='sustituir', texto=c[0])
            elif len(c) >= 2 and not frase and re.search(r'por\s+el\s+siguiente|por\s+los\s+siguientes', s_llano):
                o.update(accion='sustituir', texto='\n'.join(c))
            else: o['accion'] = 'no_interpretada'
        elif re.search(r'\b(agreg|incorpor|anad|insert|pon|ubiqu|inclu)', s_llano):
            if not c: o['accion'] = 'no_interpretada'
            else:
                desp = re.search(r'(a continuacion|luego|despues)\s+del?\s+(.{0,80}?)(,|\s+(el|la|los|las|un|una)\s+(siguiente|nuevo|numeral|numero|literal|inciso|parrafo|articulo|texto|frase|palabra|disposicion))', s_llano)
                ante = re.search(r'\bantes\s+del?\s+', s_llano)
                if frase and re.search(r'(a continuacion|luego|despues|antes)\s+de\s+la[s]?\s+(frase|palabra|expresion|texto)', s_llano) and len(c) >= 2:
                    o.update(accion='agregar_frase', ancla=c[0], poner=c[1], antes=bool(ante))
                elif desp:
                    o.update(accion='agregar_despues', ancla=lugar(desp.group(2)), texto='\n'.join(c),
                             ancla_articulo=('articulo' in desp.group(2) and not lugar(desp.group(2))))
                elif re.search(r'al\s+final|como\s+(ultimo|parrafo\s+final|inciso\s+final)|final\s+del', s_llano):
                    o.update(accion='agregar_al_final', texto='\n'.join(c))
                elif re.search(r'\bcomo\s+(\w+\s+(inciso|parrafo)|(numero|numeral)\s+\d+)', s_llano):
                    o.update(accion='agregar_al_final', texto='\n'.join(c), como=True)
                elif ante: o.update(accion='agregar_antes', texto='\n'.join(c))
                else: o.update(accion='agregar_al_final', texto='\n'.join(c), supuesto='sin lugar expreso: al final')
        else: o['accion'] = 'no_interpretada'
        # «agrégase al final del número 4 el siguiente texto»: el texto se añade al final del mismo párrafo (no es un inciso
        # nuevo); como párrafo suelto quedaría fuera del número y una reforma posterior podría separarlo de él
        if o['accion'] == 'agregar_al_final' and o['lugar'] and not o.get('como') and len(c) == 1 and '\n' not in c[0].strip() \
                and o['lugar'][-1][0] in ('num', 'lit', 'inc') \
                and re.search(r'(?:al\s+final\s+del?|en\s+el)\s+(?:numero|numeral|literal|inciso|parrafo)', s_llano) \
                and re.search(r'(?:siguiente|el)\s+(?:texto|frase|oracion)|\blo\s+siguiente', s_llano) \
                and not re.search(r'(?:siguientes?|un|una|nuevos?|nuevas?)\s+(?:incisos?|parrafos?|numeros?|numerales?|literal)', s_llano) \
                and not NUMP.match(c[0].strip()) and not LITP.match(c[0].strip()):
            o['en_linea'] = True
        if o['accion'] == 'no_interpretada' and hereda and ops and ops[-1].get('accion') == 'sustituir_frase' and frase and len(c) >= 2:
            o.update(accion='sustituir_frase', buscar=c[0], poner=c[1])
        ops.append(o)
    # control: si la instrucción trae más cambios «“…” por “…”» que operaciones interpretadas, no se aplica ninguna parte
    n_pares = max(len(re.findall(PAR, ins)), len(re.findall(LUG, ins)) if len(re.findall(PAR, ins)) >= 1 else 0)
    n_ops = sum(1 for o in ops if o.get('accion') in ('sustituir_frase', 'agregar_frase', 'suprimir_frase', 'sustituir'))
    if n_pares > n_ops and not any(o.get('accion') in ('otra_norma', 'no_reforma') for o in ops):
        for o in ops:
            o['accion'] = 'no_interpretada'
            o.setdefault('advertencias', []).append('la instrucción contiene %d cambios y solo se interpretaron %d: '
                                                    'no se aplica ninguna parte (revisión humana)' % (n_pares, n_ops))
    return ops


# ---------------------------------------------------------------- motor
NUMP = re.compile(r'^(\d{1,2})\s*[\.\)]\s*')
LITP = re.compile(r'^([a-z])\)\s*')
NUM_ART = r'\d{1,3}(?:\s*[\.\-]\s*\d{1,2}|\s*-\s*[A-Z](?![a-záéíóúñ])|\s+[A-Z](?=\s*[\.\-]))?'      # 106 · 106.1 · 106-A · 208 A
# epígrafe: corto (hasta 160) cerrado por «.-», «:» o un punto seguido de mayúscula; largo (hasta 320) solo con «.-» o «, -»
CAB_ART = re.compile(r'^[“"]?(?:Art[ií]culo\.?|Art[\.,]?)\s*(' + NUM_ART + r')\s*(?:\(\d+\))?\s*(?:\.\s*[-–—]+|[-–—]+|:|\.)\s*'
                     r'(?:(?P<t1>[^\.:]{2,320}?)\s*(?:\.{1,2}\s*[-–—]+|,\s*[-–—]+)\s*|(?P<t2>[^\.:]{2,160}?)\s*(?::\s*[-–—]*|\.(?=\s+[A-ZÁÉÍÓÚÑ¿«“"]))\s*)?'
                     r'(?P<r>.*)$', re.S)


def parrafos(texto):
    # números y literales en línea propia: «…: 1. Texto», «…; y, 2.- Texto» (la forma «N.-» admite también una coma antes)
    return [re.sub(r'\s+', ' ', x).strip() for x in re.split(r'\n|(?<=[\.:;])\s+(?=(?:\d{1,2}\.|[a-z]\))\s+[A-ZÁÉÍÓÚÑ])'
                                                            r'|(?<=[\.:;,])\s+(?=\d{1,2}\.\s?-\s*[A-ZÁÉÍÓÚÑ])', texto) if x.strip()]


def trozos(texto):
    """Divide una cita que contiene varios artículos («Art. 106.1.- … Art. 106.2.- …») en un trozo por artículo."""
    # los saltos de línea separan párrafos (o citas distintas): solo una cabecera de artículo abre un trozo nuevo
    ts = [t.strip() for t in re.split(r'\s+(?=[“"]?(?:Art[ií]culo\.?|Art[\.,])\s*' + NUM_ART + r'\s*(?:\.\s*[-–—]|[-–—:]))', texto) if t.strip()]
    return [comillas_sueltas(t) for t in ts] if len(ts) > 1 else ts


def comillas_sueltas(t):
    """Quita la comilla que abre o cierra la cita de cada artículo cuando la cita contiene varios («“Art. 1.- … ”. “Art. 2.- …»)."""
    m = re.search(r'”\s*\.?\s*$', t)
    if t.startswith('“') and m and t.count('“') == t.count('”'): return t[1:m.start()].rstrip()
    if t.startswith('“') and t.count('“') > t.count('”'): t = t[1:]
    m = re.search(r'”\s*\.?\s*$', t)
    if m and t.count('”') > t.count('“'): t = t[:m.start()].rstrip()
    return t


def ruido_tipografico(t):
    """Señales de que el OCR (o la capa de texto) alteró la cita: una comilla espuria desplaza el cierre de la cita (art. 266
    de la ley antimafias: «“sus derivados, ¡productos…»; art. 685: «con “el apoyo…»), signos sin pareja («a] .», «[...)»).
    No corrige nada: devuelve el motivo para que la operación pase a revisión. None si no hay señal."""
    if not t: return None
    t = t.strip()
    if t.count('“') != t.count('”'): return 'comillas desbalanceadas en el texto citado'
    m = re.search(r'”\s*\.?$', t)
    if m:
        a = t.rfind('“')
        if a < 0 or '\n' in t[a:m.start()] or m.start() - a > 200:
            return 'el texto citado termina con una comilla de cierre sin apertura cercana (cita mal delimitada)'
    for x in parrafos(t):
        if re.search(r'¡\w', x) and '!' not in x: return 'signo «¡» sin cierre («%s»)' % x[max(0, x.find('¡') - 20):x.find('¡') + 20]
        if x.count('[') != x.count(']'):
            return 'corchetes o paréntesis sin pareja («%s»)' % x[:50]
        if re.search(r'(?:^|\s)[|]\s', x): return 'carácter «|» aislado'
    return None


# cabecera sin «Art.»: «78.1. Mecanismos de reparación….- texto» (solo número con decimal y título seguido de «.-»)
CAB_NUM = re.compile(r'^(\d{1,3}\.\d{1,2})\s*\.\s*([^\.:]{2,160}?)\s*\.\s*[-–—]+\s*(.*)$', re.S)


def articulo_nuevo(cita):
    m = CAB_ART.match(cita.strip())
    if m: tit, resto = m.group('t1') or m.group('t2'), m.group('r')
    else:
        m = CAB_NUM.match(cita.strip())
        if not m: return None
        tit, resto = m.group(2), m.group(3)
    num = re.sub(r'\s', '', m.group(1))
    num = num if re.search(r'-[A-Z]$', num) else num.replace('-', '.')
    return dict(tipo='art', id='art-' + num.replace('.', '-').lower(), num=num, tit=(tit or '').strip() or None, p=parrafos(resto))


class Motor:
    def __init__(self, partes):
        self.partes = partes                       # lista ordenada de partes (art y h), se modifica en su lugar
        self.idx = lambda: {p.get('num'): i for i, p in enumerate(self.partes) if p['tipo'] == 'art'}

    def art(self, num):
        ii = [k for k, p in enumerate(self.partes) if p['tipo'] == 'art' and p.get('num') == num]
        if len(ii) > 1: return None, None     # número repetido por dos leyes distintas: solo se alcanza por su identificador
        i = ii[0] if ii else None
        if i is None:     # disposiciones (decisiones documentales): por su identificador, p. ej. «dg-1» o «dr-12»
            i = next((k for k, p in enumerate(self.partes) if p['tipo'] == 'art' and p['id'] == num), None)
        return (i, self.partes[i]) if i is not None else (None, None)

    @staticmethod
    def bloques(p):
        """Índices de párrafos por número y literal: {'num': {'3': (ini, fin)}, 'lit': {...}}; fin exclusivo."""
        out = {'num': {}, 'lit': {}}
        for clave, rx in (('num', NUMP), ('lit', LITP)):
            ini = [(i, rx.match(x).group(1)) for i, x in enumerate(p) if rx.match(x)]
            for k, (i, n) in enumerate(ini):
                fin = ini[k + 1][0] if k + 1 < len(ini) else len(p)
                # el último número de una lista (o de una de varias listas: la numeración vuelve a empezar después) tampoco
                # se extiende a los párrafos sueltos que lo siguen
                reinicia = clave == 'num' and k + 1 < len(ini) and n.isdigit() and ini[k + 1][1].isdigit() \
                    and int(ini[k + 1][1]) <= int(n) and fin > i + 1
                if clave == 'num' and (k + 1 == len(ini) or reinicia):
                    # el último número no se extiende a los párrafos finales del artículo («Si la defraudación…»),
                    # salvo sus literales o continuaciones en minúscula
                    j = i + 1
                    while j < fin and (LITP.match(p[j]) or p[j][:1].islower()): j += 1
                    fin = j
                out[clave].setdefault(n, (i, fin))
        return out

    def rango(self, p, lugar):
        """(ini, fin, aviso) del lugar; si no existe en el orden leído, se prueba el orden estructural (número › literal › inciso)."""
        r = self._rango(p, lugar)
        if r is None and len(lugar) > 1:
            rk = {'num': 0, 'nums': 0, 'lit': 1, 'lits': 1, 'inc': 2, 'incs': 2}
            alt = sorted(lugar, key=lambda x: rk.get(x[0], 3))
            if alt != list(lugar):
                r = self._rango(p, alt)
                if r: r = (r[0], r[1], ((r[2] + ' · ') if r[2] else '') + 'lugar leído en orden estructural')
        return r

    def _rango(self, p, lugar):
        """(ini, fin, aviso) del lugar dentro de los párrafos p; None si no existe."""
        ini, fin, aviso = 0, len(p), None
        for tipo, val in lugar:
            sub = p[ini:fin]
            if tipo == 'numl': return None
            if tipo in ('num', 'lit'):
                b = self.bloques(sub)[tipo].get(str(val))
                if not b: return None
                rx = NUMP if tipo == 'num' else LITP
                if sum(1 for x in sub if rx.match(x) and rx.match(x).group(1) == str(val)) > 1: self.duplicado = '%s %s' % (tipo, val)
                a, z = b
                bl = self.bloques(sub)[tipo]
                if tipo == 'num' and a == max(x[0] for x in bl.values()):
                    aviso = ('el último número llega hasta el final del artículo' if z == len(sub)
                             else 'último número: se excluyen los párrafos finales del artículo')
                ini, fin = ini + a, ini + z
            elif tipo in ('nums', 'lits'):
                bl = self.bloques(sub)['num' if tipo == 'nums' else 'lit']
                if val[0] not in bl or val[1] not in bl: return None
                ini, fin = ini + bl[val[0]][0], ini + bl[val[1]][1]
            elif tipo == 'incs':
                a0, z0 = val
                if not z0: z0 = fin - ini                  # [a, 0]: desde el párrafo a hasta el final («a partir del tercer inciso»)
                if z0 > fin - ini or a0 > z0: return None
                ini, fin = ini + a0 - 1, ini + z0
            else:
                n = fin - ini
                k = val if val and val > 0 else (n + val if val else None)
                if k is None: return None
                if val and val > 0: k -= 1
                if not (0 <= k < n): return None
                hay_num = bool(self.bloques(sub)['num'])
                # «primer inciso» / «inciso final» de un artículo con números: no hay duda cuando ese párrafo extremo no es un número
                # ni un literal (el encabezado antes de la lista o el párrafo que la cierra); en los demás casos, revisión humana
                extremo = (val == 1 and k == 0) or (val == -1 and k == n - 1)
                suelto = not (NUMP.match(sub[k]) or LITP.match(sub[k]))
                if hay_num and ini == 0 and fin == len(p) and not (extremo and suelto):
                    aviso = 'inciso contado entre todos los párrafos de un artículo con números'; self.ambiguo = True
                ini, fin = ini + k, ini + k + 1
        return ini, fin, aviso

    def rango_nuevo(self, p, lugar):
        """«Agrégase como número 6»: el número aún no existe; se ubica tras el número anterior (5), si existe."""
        if not lugar: return None
        t, v = lugar[-1]
        if t == 'inc' and isinstance(v, int) and v > 1:          # «agrégase como inciso segundo»
            r = self.rango(p, lugar[:-1] + [('inc', v - 1)])
            return (r[0], r[1], 'inciso nuevo ubicado tras el %d' % (v - 1)) if r else None
        if t != 'num' or not str(v).isdigit(): return None
        r = self.rango(p, lugar[:-1] + [('num', str(int(v) - 1))])
        return (r[0], r[1], 'número nuevo ubicado tras el %s' % (int(v) - 1)) if r else None

    def _encabezado(self, o):
        """Encabezados de la estructura (libro, título, capítulo, sección, parágrafo), solo por decisión documental.
        agregar_encabezado: {'nuevo_h': {id, nivel, rotulo, nombre}} a continuación de «articulo» (número o identificador de
        cualquier parte) o, con 'antes', delante de ella. sustituir_encabezado: {'buscar_h': {rotulo, nombre?}, 'poner_h':
        {rotulo?, nombre?, nivel?}}; el encabezado buscado debe existir una sola vez."""
        norm = lambda x: re.sub(r'\s+', ' ', x or '').strip().lower()
        if o['accion'] == 'sustituir_encabezado':
            b = o['buscar_h']
            hs = [h for h in self.partes if h['tipo'] == 'h' and norm(h.get('rotulo')) == norm(b['rotulo'])
                  and ('nombre' not in b or norm(h.get('nombre')) == norm(b['nombre']))]
            if len(hs) != 1: return False, 'encabezado «%s» hallado %d veces' % (b['rotulo'], len(hs))
            hs[0].update({k: v for k, v in o['poner_h'].items() if k in ('rotulo', 'nombre', 'nivel')})
            return True, 'encabezado sustituido'
        nv = o['nuevo_h']; num = o.get('articulo')
        if any(h['id'] == nv['id'] for h in self.partes): return False, 'ya existe %s' % nv['id']
        i = self.art(num)[0] if num else None
        if i is None: i = next((k for k, h in enumerate(self.partes) if h['id'] == num), None)
        if i is None: return False, 'no existe la parte %s' % num
        self.partes.insert(i if o.get('antes') else i + 1, {'tipo': 'h', **{k: nv[k] for k in ('id', 'nivel', 'rotulo', 'nombre') if k in nv}})
        return True, 'encabezado incorporado'

    def aplicar(self, o, control=True):
        """Las operaciones sin frase que comprobar (sustituir, agregar, derogar un inciso) no se aplican cuando el inciso se
        cuenta entre los párrafos de un artículo con números: no se sabe si los números cuentan como incisos.
        control: además del texto, se comprueban el alcance y la ubicación que la instrucción declara (control_alcance)."""
        self.ambiguo = False; self.duplicado = None
        if control:
            err = self.control_alcance(o)
            if err: return False, err
            o = self.ubicar_numero(o)
        ok, msg = self._aplicar(o)
        if ok and o.get('_aviso_ubicacion'): msg += ' · ' + o['_aviso_ubicacion']
        if ok and control and self.duplicado and o.get('accion') not in ('sustituir_frase', 'suprimir_frase', 'agregar_frase'):
            return False, ('ubicación ambigua: el %s aparece más de una vez en el artículo %s (revisión de la ubicación)'
                           % (self.duplicado.replace('num', 'número').replace('lit', 'literal'), o.get('articulo')))
        if ok and self.ambiguo and o.get('accion') not in ('sustituir_frase', 'suprimir_frase', 'agregar_frase'):
            return False, ('inciso ambiguo: el artículo %s tiene números y no se sabe si se cuentan como incisos '
                           '(revisión humana)' % o.get('articulo'))
        return ok, msg

    @staticmethod
    def cabecera(o):
        """Lo que la instrucción dice antes de la primera cita: ahí declara qué parte del artículo reforma y dónde."""
        return llano((o.get('instruccion') or '').split('“')[0].split('«')[0])

    def control_alcance(self, o):
        """Una operación no puede tocar más ni otra cosa que la que la instrucción nombra (caso del artículo 474: «sustitúyase
        los numerales 2 y 4» leído como sustitución del artículo entero). Devuelve el motivo de rechazo o None."""
        acc, cab = o.get('accion'), self.cabecera(o)
        if acc in ('sustituir', 'derogar') and not o.get('lugar'):
            m = re.search(r'\b(numerales|numeral|numeros|numero|incisos|inciso|literales|literal|parrafos|parrafo|frases?|palabras?|signos?|punto final|puntuacion)\b'
                          r'(?:(?!\bdel?\s+(?:presente\s+)?(?:codigo|ley)\b).)*?\bdel?\s+(?:nuevo\s+)?articulo', cab)
            if not m:
                m = re.search(r'\b(?:sustitu|reempla|derog|elimin|suprim)\w*\s+(?:el|la|los|las)\s+(?:\w+\s+){0,2}?'
                              r'(numerales|numeral|numeros|numero|incisos|inciso|literales|literal|parrafos|parrafo|frases?|palabras?|signos?|punto final)\b', cab)
            if m and not re.search(r'\bepigrafe\b', cab[:m.start()]):
                return ('alcance: la instrucción reforma «%s» del artículo y la operación afectaría al artículo entero '
                        '(revisión del alcance)' % m.group(1))
        if acc in ('sustituir', 'agregar_despues', 'agregar_al_final') and o.get('lugar') and o.get('texto'):
            # caso del artículo 49 (anticorrupción 2021): «sustitúyase el primer párrafo» seguido del artículo completo
            n = articulo_nuevo(trozos(o['texto'])[0])
            _, a = self.art(str(o.get('articulo')))
            r = self.rango(a['p'], o['lugar']) if (n and a and n['num'] == str(o.get('articulo'))) else None
            # la cita repite la cabecera «Art. X.- Título.-» (práctica habitual) y además párrafos del artículo que la
            # instrucción no reforma: aplicarla en esa parte los duplicaría
            fuera = [llano(x) for k, x in enumerate(a['p']) if not (r[0] <= k < r[1])] if r else []
            if r and any(difflib.SequenceMatcher(None, llano(x), y).ratio() > 0.85 for x in n['p'][1:] for y in fuera):
                return ('alcance: la instrucción reforma una parte del artículo %s pero el texto publicado es el artículo completo '
                        '(«Art. %s.-»); aplicarlo en esa parte duplicaría párrafos (revisión del alcance)' % (n['num'], n['num']))
        if acc and acc.startswith('agregar') or acc == 'sustituir':
            # caso antimafias 10-11: «agréguese antes del artículo 369 el siguiente texto: “CAPÍTULO OCTAVO …”» no es texto
            # de un artículo sino un encabezado de la estructura; solo una decisión documental lo incorpora como tal
            for x in parrafos(o.get('texto') or ''):
                m = ENCAB.match(llano(x).strip('"“” '))
                if m: return 'estructura: el texto nuevo contiene un encabezado («%s») y no texto de artículo (revisión de la estructura)' % x[:60]
        err = ruido_tipografico(o.get('texto') or '') or ruido_tipografico(o.get('poner') or '')
        if err: return 'ruido: %s (cotejo con la imagen de la página)' % err
        if acc and acc.startswith('agregar') and not o.get('lugar') and not o.get('ancla') and not o.get('ancla_articulo'):
            m = re.search(r'\b(a continuacion|despues|luego|antes)\s+del?\s+(?!(?:nuevo\s+)?articulo|presente|codigo|ley\b)(\w+(?:\s+\w+)?)', cab)
            if m and not re.match(r'(texto|frase|palabra|siguiente)', m.group(2)):
                return 'ubicación: la instrucción ubica el texto («%s») y no se interpretó dónde (revisión de la ubicación)' % m.group(0)
        return None

    def ubicar_numero(self, o):
        """«Agréguese el siguiente numeral» sin lugar: el número nuevo va tras el último número del artículo, antes de los
        párrafos finales que no pertenecen a ese número, solo si su numeración es la siguiente; si no, se deja al final."""
        if o.get('accion') != 'agregar_al_final' or o.get('lugar') or not o.get('texto'): return o
        nuevos = parrafos(o['texto'])
        m = NUMP.match(nuevos[0]) if nuevos else None
        i, a = self.art(o.get('articulo'))
        if not m or a is None: return o
        bl = self.bloques(a['p'])['num']
        if not bl: return o
        ult = max(bl, key=lambda k: bl[k][0])
        if not (ult.isdigit() and int(m.group(1)) == int(ult) + 1): return o
        fin = bl[ult][1]
        if fin >= len(a['p']): return o
        return dict(o, accion='agregar_despues', ancla=[('num', ult)], lugar=[],
                    _aviso_ubicacion='número nuevo ubicado tras el número %s, antes de los párrafos finales del artículo' % ult)

    def _aplicar(self, o):
        acc = o.get('accion')
        if acc in (None, 'no_interpretada', 'otra_norma'): return False, acc or 'sin acción'
        num = o.get('articulo')
        if acc in ('agregar_encabezado', 'sustituir_encabezado'): return self._encabezado(o)
        if not num: return False, 'sin artículo'
        # artículo nuevo agregado a continuación de otro
        if acc == 'agregar_despues' and o.get('ancla_articulo') and not o['lugar']:
            nuevos = [articulo_nuevo(c) for c in trozos(o['texto'])]
            if not all(nuevos): return False, 'texto agregado sin cabecera de artículo reconocible'
            i, _ = self.art(num)
            if i is None: i = next((k for k, q in enumerate(self.partes) if q['id'] == num), None)   # p. ej., tras un encabezado
            if i is None: return False, 'no existe el artículo %s' % num
            j = i + 1
            while j < len(self.partes) and self.partes[j]['tipo'] == 'art' and self.partes[j]['num'].startswith(num + '.'): j += 1
            if o.get('tras_id'):          # decisión documental: ubicación explícita (p. ej., tras el artículo de igual número de otra ley)
                j = next((k + 1 for k, q in enumerate(self.partes) if q['id'] == o['tras_id']), None)
                if j is None: return False, 'no existe la parte %s' % o['tras_id']
            existe = lambda n: any(q['tipo'] == 'art' and q.get('num') == n for q in self.partes)
            for k, a in enumerate(nuevos):
                if existe(a['num']):
                    # dos leyes vigentes asignan el mismo número: solo por decisión documental, con identificador interno propio;
                    # el número oficial no se cambia
                    if not o.get('numero_duplicado'): return False, 'ya existe el artículo %s' % a['num']
                    a['id'] += '--' + o['numero_duplicado']; a['numero_duplicado'] = True
                    if any(q['id'] == a['id'] for q in self.partes): return False, 'ya existe %s' % a['id']
                self.partes.insert(j + k, a)
            return True, 'incorporado'
        i, a = self.art(num)
        if a is None: return False, 'no existe el artículo %s' % num
        if acc == 'agregar_parte_nueva':   # disposición nueva (decisiones documentales): {'nuevo': {id, num, zona}}, tras «articulo»
            nv = o['nuevo']
            if self.art(nv['id'])[0] is not None: return False, 'ya existe %s' % nv['id']
            self.partes.insert(i + 1, {'tipo': 'art', 'id': nv['id'], 'num': nv['num'], 'zona': nv['zona'], 'p': parrafos(o['texto']),
                                       **({'tit': nv['tit']} if nv.get('tit') else {})})
            return True, 'incorporada como parte nueva'
        p = a['p']
        if acc == 'derogar' and not o['lugar']:
            a['p'] = []; a['derogado'] = True; return True, 'derogado'
        tz = trozos(o.get('texto') or '')
        ns = [articulo_nuevo(t) for t in tz]
        extra = [x for x in ns[1:] if x] if ns and ns[0] else []
        if acc == 'sustituir' and not o['lugar']:
            n = ns[0] if ns else None
            if n and n['num'] != num: return False, 'el texto sustituto es del artículo %s' % n['num']
            if n: a['p'], a['tit'] = n['p'], n['tit'] or a.get('tit')
            else: a['p'] = parrafos(o['texto'])
            if o.get('tit'): a['tit'] = o['tit']          # decisión documental: epígrafe que la cita trae sin «.-»
            a.pop('derogado', None)
            if extra and len(extra) == len(ns) - 1:          # la cita sigue con otros artículos completos
                a['p'] = ns[0]['p']
                j = i + 1
                for x in extra:
                    k, b = self.art(x['num'])
                    if b is not None: b['p'], b['tit'] = x['p'], x['tit'] or b.get('tit'); b.pop('derogado', None); j = k + 1
                    else: self.partes.insert(j, x); j += 1
                return True, 'sustituido (con %d artículos más en la misma cita)' % len(extra)
            return True, 'sustituido'
        if acc in ('agregar_al_final', 'agregar_despues') and ns and ns[0] and all(ns) and ns[0]['num'] != num \
                and not (o['lugar'] or o.get('ancla')):
            j = i + 1
            while j < len(self.partes) and self.partes[j]['tipo'] == 'art' and self.partes[j]['num'].startswith(num + '.'): j += 1
            for k, x in enumerate(ns):
                if self.art(x['num'])[0] is not None: return False, 'ya existe el artículo %s' % x['num']
                self.partes.insert(j + k, x)
            return True, 'incorporado como artículo nuevo'
        if ns and ns[0] and ns[0]['num'] == num and len(ns) == 1 and o['lugar']:
            o = dict(o, texto='\n'.join(ns[0]['p']))     # la cita repite la cabecera del propio artículo
            # «Sustitúyese el epígrafe e inciso primero…»: la cabecera citada trae el epígrafe nuevo
            if ns[0].get('tit') and re.search(r'ep[íi]grafe', o.get('instruccion') or '', re.I): a['tit'] = ns[0]['tit']
        if acc in ('sustituir_frase', 'suprimir_frase', 'agregar_frase'):
            r = self.rango(p, o['lugar']) if o['lugar'] else (0, len(p), None)
            if not r: return False, 'no existe %s en el artículo %s' % (o['lugar'], num)
            ini, fin, aviso = r
            busca = o['buscar'] if acc != 'agregar_frase' else o['ancla']
            tramo = '\n'.join(p[ini:fin])
            if o.get('al_final') and acc in ('sustituir_frase', 'suprimir_frase'):
                # «al final del párrafo, elimínese el punto final e incorpórese…»: solo la última aparición, al final del tramo
                t = tramo.rstrip()
                if not t.endswith(busca): return False, 'el tramo no termina en «%s»' % busca[:80]
                tramo = t[:len(t) - len(busca)] + (o['poner'] if acc == 'sustituir_frase' else '')
                a['p'] = p[:ini] + [x.strip() for x in tramo.split('\n') if x.strip()] + p[fin:]
                return True, 'ok (al final)' + (' · ' + aviso if aviso else '')
            n = tramo.count(busca)
            if n == 0:
                bl = busca.strip(' ,.;:')
                n = tramo.count(bl); busca = bl
            if n == 0: return False, 'no se halla «%s»' % busca[:80]
            if acc == 'sustituir_frase': tramo = tramo.replace(busca, o['poner'])
            elif acc == 'suprimir_frase': tramo = re.sub(r'[ \t]{2,}', ' ', tramo.replace(busca, ''))
            else: tramo = tramo.replace(busca, (o['poner'] + ' ' + busca) if o.get('antes') else (busca + ' ' + o['poner']).replace(' ,', ','))
            # un párrafo que queda vacío al suprimir la frase (la frase era el inciso entero) desaparece
            a['p'] = p[:ini] + [x.strip() for x in tramo.split('\n') if x.strip() or acc != 'suprimir_frase'] + p[fin:]
            return True, ('frase hallada %d veces' % n if n > 1 else 'ok') + (' · ' + aviso if aviso else '')
        if acc == 'suprimir_parrafo':          # el párrafo que empieza por «inicio» (decisiones documentales: un solo párrafo)
            r = self.rango(p, o['lugar']) if o.get('lugar') else (0, len(p), None)
            if not r: return False, 'no existe %s en el artículo %s' % (o['lugar'], num)
            hall = [i for i in range(r[0], r[1]) if p[i].startswith(o['inicio'])]
            if len(hall) != 1: return False, 'el párrafo que empieza «%s» aparece %d veces' % (o['inicio'][:60], len(hall))
            a['p'] = p[:hall[0]] + p[hall[0] + 1:]
            return True, 'párrafo suprimido'
        nuevos = parrafos(o.get('texto', ''))
        if acc == 'agregar_al_final' and not o['lugar']:
            a['p'] = p + nuevos; return True, 'agregado al final'
        if acc == 'agregar_al_final':
            # «incorpórese como tercer inciso»: el nuevo pasa a ser el tercero (va tras el segundo)
            r = (self.rango_nuevo(p, o['lugar']) if o.get('como') else None) or self.rango(p, o['lugar']) or self.rango_nuevo(p, o['lugar'])
            if not r: return False, 'no existe %s' % o['lugar']
            if o.get('en_linea') and len(nuevos) == 1 and r[1] > r[0] and not o.get('como'):
                q = list(p); q[r[1] - 1] = q[r[1] - 1].rstrip() + ' ' + nuevos[0].strip()
                a['p'] = q; return True, 'texto agregado al final del mismo párrafo' + (' · ' + r[2] if r[2] else '')
            a['p'] = p[:r[1]] + nuevos + p[r[1]:]; return True, 'agregado' + (' · ' + r[2] if r[2] else '')
        if acc == 'agregar_despues':
            r = self.rango(p, o['ancla'] or o['lugar']) or (None if o['ancla'] else self.rango_nuevo(p, o['lugar']))
            if not r: return False, 'no existe %s' % (o['ancla'] or o['lugar'])
            a['p'] = p[:r[1]] + nuevos + p[r[1]:]; return True, 'agregado' + (' · ' + r[2] if r[2] else '')
        if acc == 'agregar_antes':
            r = self.rango(p, o['lugar'])
            if not r: return False, 'no existe %s' % o['lugar']
            a['p'] = p[:r[0]] + nuevos + p[r[0]:]; return True, 'agregado'
        if acc in ('sustituir', 'derogar') and len(o['lugar']) == 1 and o['lugar'][0][0] == 'numl':
            lista, bl = o['lugar'][0][1], self.bloques(p)['num']
            if any(x not in bl for x in lista): return False, 'no existen los números %s en el artículo %s' % (', '.join(lista), num)
            nb = self.bloques(nuevos)['num'] if acc == 'sustituir' else {}
            if acc == 'sustituir' and (sorted(nb) != sorted(lista) or nb[lista[0]][0] != 0):
                return False, 'el texto nuevo no trae exactamente los números %s' % ', '.join(lista)
            if acc == 'sustituir':
                # todo el texto nuevo pertenece a los números sustituidos: el último se extiende hasta el final de la cita
                # (sin esto, un segundo párrafo del último número —474, n.º 4, «El acta incluirá…»— se perdía)
                ult = max(lista, key=lambda k: nb[k][0]); nb[ult] = (nb[ult][0], len(nuevos))
                if sum(z - a0 for a0, z in nb.values()) != len(nuevos):
                    return False, 'el texto nuevo tiene párrafos fuera de los números %s' % ', '.join(lista)
            q = list(p)
            for x in sorted(lista, key=lambda k: -bl[k][0]):
                a0, z0 = bl[x]
                q[a0:z0] = nuevos[nb[x][0]:nb[x][1]] if acc == 'sustituir' else []
            a['p'] = q
            return True, ('sustituidos' if acc == 'sustituir' else 'derogados') + ' los números %s' % ', '.join(lista)
        if acc in ('sustituir', 'derogar'):
            r = self.rango(p, o['lugar'])
            if not r: return False, 'no existe %s en el artículo %s' % (o['lugar'], num)
            # «sustitúyase el numeral 4 por el siguiente texto: “Las infracciones…”»: la cita trae solo el contenido; el numeral
            # sigue siendo el 4 (se conserva su ordinal tal como estaba)
            # «sin_ordinal» (decisión documental): el texto nuevo no ocupa el numeral, sino que se agrega como párrafo sin número
            # («suprímase el numeral 4 y a continuación del numeral 3 agréguese el siguiente párrafo»)
            if acc == 'sustituir' and nuevos and o['lugar'][-1][0] in ('num', 'lit') and r[1] > r[0] and not o.get('sin_ordinal'):
                rx = NUMP if o['lugar'][-1][0] == 'num' else LITP
                m0 = rx.match(p[r[0]])
                # si la cita empieza por el mismo número seguido de otro signo («3, El ente…»: lectura dudosa del punto),
                # no se antepone otro ordinal: la lectura se corrige con una decisión documental cotejada con la imagen
                mismo = re.match(r'^%s\s*[,;:]\s' % re.escape(str(o['lugar'][-1][1])), nuevos[0])
                if mismo: return False, 'la cita empieza por «%s» (¿ordinal mal leído?): cotejar con la imagen oficial' % mismo.group(0).strip()
                if m0 and m0.group(1) == str(o['lugar'][-1][1]) and not NUMP.match(nuevos[0]) and not LITP.match(nuevos[0]):
                    nuevos = [m0.group(0) + nuevos[0]] + nuevos[1:]
                    a['p'] = p[:r[0]] + nuevos + p[r[1]:]
                    return True, 'sustituido (se conserva el ordinal «%s»)' % m0.group(0).strip() + (' · ' + r[2] if r[2] else '')
            a['p'] = p[:r[0]] + (nuevos if acc == 'sustituir' else []) + p[r[1]:]
            return True, ('sustituido' if acc == 'sustituir' else 'derogado') + (' · ' + r[2] if r[2] else '')
        return False, 'acción sin aplicar: %s' % acc
