"""Paso 2 · Coteja el texto extraído con las fuentes oficiales registradas (lex-studium-interno/datos/registro.json).

Uso:  python3 scripts/compilacion/contrastar.py <norma>
Lee   $LEX_PRIVADO/candidatos/<norma>.json  (paso 1)
      fuentes «disponibles» del registro: texto del lector (biblioteca/textos/…) o facsímil PDF (se descarga a LEX_CACHE)
Escribe $LEX_PRIVADO/contraste/<norma>.json  (solo estados y cifras; ningún texto de la edición de consulta)

Cotejo literal: se comparan los párrafos después de igualar solo espacios, saltos de línea, forma de comillas,
apóstrofos y guiones, ligaduras y guiones de corte de renglón del facsímil. Letras, tildes, signos y cifras deben
coincidir. Estado de cada artículo o disposición:
  conforme_original   todos sus párrafos están, literalmente, en el texto original oficial
  reformado_pendiente difiere del original y la edición de consulta anota una reforma: falta el texto oficial de la reforma
  nuevo_pendiente     no está en el original y la edición anota que se agregó: falta el texto oficial de la reforma
  derogado_pendiente  la edición lo da por derogado: falta comprobarlo en el Registro Oficial
  discrepancia        difiere del original sin reforma anotada: revisión jurídica obligatoria
  sin_correspondencia no aparece en el original y no hay reforma anotada: revisión jurídica obligatoria
  sin_fuente_oficial  no hay texto oficial disponible para esta norma
Marcas adicionales: «reforma_sin_cambio» (anota reforma pero el texto es igual al original), «sentencia» (la edición
cita una sentencia o resolución que lo afecta), «fuera_de_orden» (un párrafo se halló lejos de su lugar).
"""
import importlib.util, json, re, subprocess, sys
from difflib import SequenceMatcher
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import RAIZ, privado, cache, datos, sha256, norm, leer_json, escribir_json

REFORMA = {'agregado', 'sustituido', 'reformado', 'derogado', 'renumerado', 'reenumerado', 'suprimido', 'eliminado',
           'incorporado', 'modificado', 'reemplazado', 'insertado', 'enmendado'}


def descargar(norma, f):
    destino = cache() / (f.get('archivo') or ('%s-%s.pdf' % (norma, f['id'])))
    destino.parent.mkdir(parents=True, exist_ok=True)
    if not destino.exists():
        r = subprocess.run(['curl', '-sSfL', '--max-time', '180', '-o', str(destino), f['url']], capture_output=True, text=True, encoding='utf-8', errors='replace')
        if r.returncode != 0 or not destino.exists(): sys.exit('No se pudo descargar %s: %s' % (f['url'], r.stderr.strip()[:200]))
    return destino


def flujo_facsimil(ruta):
    """Texto continuo del facsímil (dos columnas, sin cabeceras de página, sin cortes de palabra)."""
    spec = importlib.util.spec_from_file_location('convertir_ro', RAIZ / 'scripts/lector/convertir-ro.py')
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    import pdfplumber
    with pdfplumber.open(ruta) as pdf:
        L = m.renglones(pdf)
    L = [l for l in L if not (l['sz'] > 10 and l['top'] < 90)]
    texto = '\n'.join(l['t'] for l in L)
    texto = re.sub(r'([a-záéíóúñü])-\n([a-záéíóúñü])', r'\1\2', texto)
    return norm(texto)


def estructura_texto_pdf(ruta, paginas):
    """Partes (preámbulo, artículos, cierre) de un tratado leídas de la capa de texto de un PDF oficial, con la página de
    cada una. Pensado para las copias certificadas de la ONU, cuya capa de texto es OCR: no se corrige nada; las diferencias
    con la edición de consulta quedan para la revisión jurídica, que las compara con la imagen de la página."""
    a, b = [int(x) for x in paginas.split('-')]
    lineas = []
    for pg in range(a, b + 1):
        t = subprocess.run(['pdftotext', '-enc', 'UTF-8', '-f', str(pg), '-l', str(pg), str(ruta), '-'], capture_output=True, text=True, encoding='utf-8', errors='replace').stdout
        for l in t.splitlines():
            x = l.strip()
            if not x or re.fullmatch(r'-?\s*\d{1,3}\s*-?', x): continue
            x = re.sub(r'^-\s*\d{1,3}\s*-?\s*(?=[^\d\s])', '', x)              # marca de página («-6-») pegada al texto por el OCR
            if x: lineas.append((pg, x))
    partes, cur, sig = [], None, 1
    for pg, x in lineas:
        m = re.fullmatch(r'Art[íi]cu[l1]o\s+(\d{1,2})', x)
        if m and int(m.group(1)) == sig:
            cur = {'tipo': 'art', 'id': 'art-%d' % sig, 'num': str(sig), 'pag': pg, 'lineas': []}; partes.append(cur); sig += 1; continue
        if re.fullmatch(r'PRE[ÁA]MBULO', x):
            cur = {'tipo': 'art', 'id': 'preambulo', 'num': 'Preámbulo', 'pag': pg, 'lineas': []}; partes.append(cur); continue
        if re.fullmatch(r'PARTE\s+[IVX]+', x) or cur is None: continue
        if x.startswith('En testimonio de lo cual') and cur['id'] != 'cierre':
            cur = {'tipo': 'art', 'id': 'cierre', 'num': 'Cierre', 'pag': pg, 'lineas': []}; partes.append(cur)
        cur['lineas'].append(x)
    for p in partes:
        pars, buf = [], ''
        for x in p.pop('lineas'):
            if re.fullmatch(r'\d{1,2}\.|[a-z]\)', buf): buf += ' ' + x; continue          # «1.» solo en su renglón
            nuevo = bool(re.match(r'^(\d{1,2}\.|[a-z]\))(\s|$)', x)) or (buf and len(buf.split('\n')[-1]) < 55 and re.search(r'[.,;:]$', buf))
            if buf and nuevo: pars.append(buf); buf = ''
            if buf and re.search(r'[a-záéíóúñ]-$', buf) and re.match(r'[a-záéíóúñ]', x): buf = buf[:-1] + x
            else: buf = (buf + '\n' + x) if buf else x
        if buf: pars.append(buf)
        p['p'] = [re.sub(r'\s*\n\s*', ' ', y).strip() for y in pars]
    return partes


def anclas(S):
    """Posición de cada «Art. N.-» / «Artículo N.-» en el flujo normalizado (primera aparición en orden)."""
    out, ult = {}, -1
    for m in re.finditer(r'(?:Art\.|Artículo)(\d+(?:\.\d+)*(?:-[A-Z])?)\.?-', S):
        n = m.group(1)
        if n not in out and m.start() > ult: out[n] = m.start(); ult = m.start()
    return out


def texto_parte(p):
    return [x for x in ([p['tit']] if p.get('tit') else []) + list(p.get('p', [])) if x.strip()]


def principal(norma):
    reg = leer_json(datos('registro.json'))['normas'].get(norma)
    if not reg: sys.exit('La norma %s no está en registro.json' % norma)
    cand = leer_json(privado() / 'candidatos' / ('%s.json' % norma))
    arts = [p for p in cand['partes'] if p['tipo'] == 'art']
    orig = next((f for f in reg['fuentes'] if f['tipo'] == 'original' and f['estado'] == 'disponible'), None)
    usadas, res, no_recogido = [], {}, []

    # las reformas anotadas en un encabezado («El presente Título… fue agregado por…») alcanzan a todo lo que agrupa
    heredadas, pila = {}, []
    for p in cand['partes']:
        if p['tipo'] == 'h':
            while pila and pila[-1][0] >= p['nivel']: pila.pop()
            pila.append((p['nivel'], p.get('pistas', [])))
        else: heredadas[p['id']] = [x for _, ps in pila for x in ps]

    def marcas(a):
        propias, her = a.get('pistas', []), heredadas.get(a['id'], [])
        acc = {x for pi in propias + her for x in pi['acciones']}
        m = ['reforma_en_encabezado'] if {x for pi in her for x in pi['acciones']} & REFORMA else []
        if any(r['tipo'] in ('sentencia', 'resolucion') for pi in propias for r in pi['refs']): m.append('sentencia')
        return acc & REFORMA, m

    if orig is None:
        for a in arts:
            ref, m = marcas(a)
            res[a['id']] = {'estado': 'derogado_pendiente' if a.get('derogado') else 'sin_fuente_oficial',
                            'parrafos': ['?'] * len(a['p']), 'marcas': m + (['con_reforma'] if ref else [])}
    else:
        if orig['formato'] == 'texto-pdf':
            ruta = descargar(norma, orig)
            h = sha256(ruta)
            if orig.get('sha256') and orig['sha256'] != h:
                sys.exit('El documento oficial cambió (sha256 %s, registrado %s): revisar antes de cotejar.' % (h, orig['sha256']))
            usadas.append({'id': orig['id'], 'url': orig['url'], 'sha256': h})
            ofi = estructura_texto_pdf(ruta, orig['paginas'])
            escribir_json(cache() / ('%s-original.json' % norma), {'norma': norma, 'fuente': orig['url'], 'sha256': h, 'ocr': bool(orig.get('ocr')),
                                                                   'paginas': orig['paginas'], 'partes': ofi})
            oficial = {p['id']: p for p in ofi}
            region = {k: norm(''.join(texto_parte(v))) for k, v in oficial.items()}
            S = norm(''.join(''.join(texto_parte(v)) for v in ofi)); cubierto = bytearray(len(S))
        elif orig['formato'] == 'lector':
            d = leer_json(RAIZ / orig['ruta'])
            oficial = {p['id']: p for p in d['partes'] if p['tipo'] == 'art'}
            usadas.append({'id': orig['id'], 'ruta': orig['ruta'], 'sha256': sha256(RAIZ / orig['ruta'])})
            region = {k: norm(''.join(texto_parte(v))) for k, v in oficial.items()}
            S = None
        else:
            ruta = descargar(norma, orig)
            h = sha256(ruta)
            if orig.get('sha256') and orig['sha256'] != h:
                sys.exit('El documento oficial descargado cambió (sha256 %s, registrado %s): revisar antes de cotejar.' % (h, orig['sha256']))
            usadas.append({'id': orig['id'], 'url': orig['url'], 'sha256': h})
            from extraer import extraer
            ofi = extraer(str(ruta), 'ro-facsimil')[1]
            escribir_json(cache() / ('%s-original.json' % norma), {'norma': norma, 'fuente': orig['url'], 'sha256': h, 'partes': ofi})
            oficial = {p['id']: p for p in ofi if p['tipo'] == 'art'}
            region = {k: norm(''.join(texto_parte(v))) for k, v in oficial.items()}
            S = flujo_facsimil(ruta)                     # respaldo: texto continuo para lo que no case por identificador
            cubierto = bytearray(len(S))
        ptr = 0
        for a in arts:
            ref, m = marcas(a)
            pars = [norm(x) for x in texto_parte(a)]
            reg_a = region.get(a['id'])
            estados, fuera = [], False
            if a.get('tit') is None and reg_a is not None and pars:
                o = oficial.get(a['id'])
                ot = norm(o['tit']) if o and o.get('tit') else None
                mm = re.match(r'^(.{2,200}?)[.:\-]+(?=[A-ZÁÉÍÓÚÑ¿"])', pars[0])
                # epígrafe pegado al texto con «.» en la edición y separado en el original: el signo de unión no es texto
                if mm and ((ot and mm.group(1) == ot) or (S is not None and mm.group(1) + pars[0][mm.end():] in reg_a)):
                    pars = [mm.group(1), pars[0][mm.end():]] + pars[1:]; m.append('epigrafe_separado')
            for x in pars:
                if len(x) < 2: estados.append('o'); continue
                if reg_a is not None and x in reg_a:
                    estados.append('o')
                    if S is not None:
                        pos = S.find(x, ptr)
                        if pos >= 0: cubierto[pos:pos + len(x)] = b'\x01' * len(x); ptr = pos + len(x)
                elif S is not None and reg_a is None and (pos := S.find(x, ptr)) >= 0 and (len(x) > 40 or pos - ptr < 3000):
                    estados.append('o'); cubierto[pos:pos + len(x)] = b'\x01' * len(x); ptr = pos + len(x)
                elif S is not None and len(x) > 60 and S.find(x) >= 0:
                    estados.append('o'); fuera = True
                else:
                    estados.append('r')
            if 'epigrafe_separado' in m: estados = ['o' if estados[0] == estados[1] == 'o' else 'r'] + estados[2:]
            simil = round(SequenceMatcher(None, ''.join(pars), reg_a).ratio(), 3) if reg_a and len(reg_a) < 40000 else None
            if a.get('derogado'): est = 'derogado_pendiente'
            elif reg_a is None and all(e == 'r' for e in estados): est = 'nuevo_pendiente' if ref else 'sin_correspondencia'
            elif all(e == 'o' for e in estados):
                est = 'conforme_original'
                if ref: m.append('reforma_sin_cambio')
            else: est = 'reformado_pendiente' if ref else 'discrepancia'
            if fuera: m.append('fuera_de_orden')
            res[a['id']] = {'estado': est, 'parrafos': estados, 'similitud': simil, 'marcas': m}
        # texto oficial que la compilación no recoge (partes del original sin su par en la compilación)
        cand_ids = {a['id'] for a in arts}
        no_recogido = [k for k in oficial if k not in cand_ids]
    resumen = {}
    for v in res.values(): resumen[v['estado']] = resumen.get(v['estado'], 0) + 1
    out = {'norma': norma, 'fuentes_usadas': usadas, 'consulta_sha256': cand['consulta']['sha256'], 'resumen': resumen,
           'partes': res, 'oficial_no_recogido': no_recogido}
    escribir_json(privado() / 'contraste' / ('%s.json' % norma), out)
    print('%s · %s' % (norma, ', '.join('%s %d' % kv for kv in sorted(resumen.items()))))
    if no_recogido: print('  partes del original sin correspondencia en la compilación: %d (p. ej. %s)' % (len(no_recogido), no_recogido[:10]))
    return out


if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    principal(sys.argv[1])
