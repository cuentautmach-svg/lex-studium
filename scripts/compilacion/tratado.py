"""Perfil «tratado-columnas» de extraer.py: tratado en una edición ilustrada a dos columnas por página.

Conserva solo el texto del tratado (preámbulo, partes, artículos y cláusula final) compuesto en la letra del
cuerpo; descarta portada, prólogo, manifiestos y créditos de la edición, índices, pies y números de página.
· Los títulos decorativos («PREÁMBULO», «PARTE I») pueden cruzar el límite de columna: se unen por página.
· El número de cada artículo es un número suelto en cuerpo grande y debe seguir la serie. Si la edición rotula
  un artículo con un número fuera de serie y el siguiente sí la continúa, se asigna el número de la serie y se
  deja un aviso para cotejarlo con el texto oficial (no se corrige en silencio).
· Los numerales («1.», «a)») van a veces en cuerpo mayor sobre su propia línea: se unen al renglón que encabezan.
· El texto va en bandera (sin justificar): un párrafo nuevo empieza con sangría, con numeral o tras un espacio.
"""
import re, unicodedata
from collections import Counter

sin_tilde = lambda s: ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c))
RX_NUM = re.compile(r'^(\d{1,3}\.\s|[a-zñ]\)\s|[ivx]+\)\s)')
RX_NUM_SOLO = re.compile(r'^(\d{1,2}\.|[a-zñ]\))$')


def unir_titulos(L, tam):
    """Une los fragmentos de un mismo título grande repartidos entre columnas de la misma página."""
    out, hecho = [], set()
    for i, l in enumerate(L):
        if i in hecho: continue
        if l['sz'] > 3 * tam:
            grupo = [j for j, m in enumerate(L) if j not in hecho and m['p'] == l['p'] and m['sz'] > 3 * tam and abs(m['top'] - l['top']) < 4]
            hecho.update(grupo)
            frag = sorted((L[j] for j in grupo), key=lambda m: (m['col'], m['x0']))
            out.append(dict(l, t=''.join(m['t'] for m in frag), cuerpo=0.0, titulo=True))
        else: out.append(l)
    return out


def analizar(pdf, lineas):
    L, (fuente, tam) = lineas(pdf)
    L = [l for l in L if l['top'] < l['alto'] - 30]                    # pie: nombre de la edición y número de página
    L = unir_titulos(L, tam)
    interlinea = {}                                            # distancia habitual entre líneas base de una columna
    for k in {(l['p'], l['col']) for l in L}:
        bs = sorted(l['base'] for l in L if (l['p'], l['col']) == k and l['cuerpo'] > .8)
        ds = sorted(b - a for a, b in zip(bs, bs[1:]) if 0 < b - a < 3 * tam)
        interlinea[k] = ds[len(ds) // 2] if ds else 1.5 * tam
    grandes = [i for i, l in enumerate(L) if re.fullmatch(r'\d{1,3}', l['t']) and 1.6 * tam < l['sz'] <= 3 * tam]
    partes, elim, avisos, huerfanos, descartados = [], Counter(), [], [], []
    esperado, actual, estado, n_h, prev, num_pend, decorado, tit_pag, tit_mitad, h_pend = 1, None, 'antes', 0, None, None, [], 0, 0, None
    for i, l in enumerate(L):
        t = l['t']
        titulo = sin_tilde(t.upper()) if l.get('titulo') else ''
        if estado == 'antes':
            if titulo == 'PREAMBULO':
                estado = 'pre'; tit_pag, tit_mitad = l['p'], l['x0'] // (l['ancho'] / 2)
                actual = {'tipo': 'art', 'id': 'preambulo', 'num': 'Preámbulo', 'et': 'Preámbulo', 'zona': 'pre', 'p': [], 'pag': l['p']}
                partes.append(actual)
            continue
        if estado == 'fin':
            continue
        if titulo:
            m = re.fullmatch(r'PARTE\s*([IVX]+)', titulo)
            if m:
                n_h += 1; h = {'tipo': 'h', 'id': 'h-%d' % n_h, 'nivel': 1, 'rotulo': 'Parte ' + m.group(1), 'nombre': '', 'pag': l['p']}
                if estado == 'pre': h_pend = h          # el final del preámbulo puede leerse después del título
                else: partes.append(h); actual = None; prev = None
            elif estado == 'arts':
                estado = 'fin'                                          # índice de ilustraciones, manifiestos…
            continue
        if i in grandes:
            n = int(t)
            sig = next((int(L[j]['t']) for j in grandes if j > i), None)
            if n != esperado and sig == esperado + 1:
                avisos.append('art-%d: la edición rotula «%s» el artículo que por su posición corresponde al %d (p. %d): cotejar con el texto oficial' % (esperado, t, esperado, l['p']))
                n = esperado
            if n == esperado:
                if h_pend: partes.append(h_pend); h_pend = None
                actual = {'tipo': 'art', 'id': 'art-%d' % n, 'num': str(n), 'zona': 'cuerpo', 'p': [], 'pag': l['p']}
                partes.append(actual); esperado += 1; prev = None; estado = 'arts'
            else: elim['numeros_fuera_de_serie'] += 1
            continue
        if l['cuerpo'] < .4:
            if RX_NUM_SOLO.match(t) and l['sz'] < 1.8 * tam:
                # el numeral va en la línea del primer renglón de su párrafo: si ese renglón ya se leyó, se le antepone
                if prev is not None and actual is not None and (prev['p'], prev['col']) == (l['p'], l['col']) and abs(l['top'] - prev['top']) < 6:
                    p = actual['p']
                    if p[-1] == prev['t']: p[-1] = t + ' ' + p[-1]
                    elif p[-1].endswith(' ' + prev['t']): p[-1] = p[-1][:-len(prev['t']) - 1]; p.append(t + ' ' + prev['t'])
                    else: avisos.append('numeral «%s» sin renglón claro (p. %d)' % (t, l['p']))
                else: num_pend = (l['p'], l['col'], t)
                continue
            elim['texto_de_la_edicion'] += 1; descartados.append((l['p'], t[:60]))
            if actual is not None and actual['id'] == 'preambulo' and l['sz'] > 1.6 * tam: decorado.append(l['p'])
            continue
        if t.startswith('EN TESTIMONIO DE LO CUAL'):
            actual = {'tipo': 'art', 'id': 'cierre', 'num': 'Cláusula final', 'et': 'Cláusula final', 'zona': 'cierre', 'p': [], 'pag': l['p']}
            partes.append(actual); prev = None
        if actual is not None and actual['id'] == 'preambulo' and not actual['p'] and l['p'] == tit_pag and l['x0'] // (l['ancho'] / 2) != tit_mitad:
            elim['texto_de_la_edicion'] += 1; descartados.append((l['p'], t[:60])); continue   # la otra página del pliego (prólogo)
        if actual is None:
            huerfanos.append({'pag': l['p'], 'texto': t[:80]}); continue
        con_num = num_pend is not None and num_pend[:2] == (l['p'], l['col'])
        if con_num: t = num_pend[2] + ' ' + t
        num_pend = None
        p = actual['p']
        misma = prev is not None and (prev['p'], prev['col']) == (l['p'], l['col'])
        nuevo = (not p) or prev is None or con_num or bool(RX_NUM.match(t)) \
            or (actual['id'] == 'preambulo' and bool(re.match(r'^[A-ZÁÉÍÓÚÑ]{4,}\b', t))) \
            or (misma and l['x0'] - prev['x0'] > 6) \
            or (misma and l['base'] - prev['base'] > 1.15 * interlinea[(l['p'], l['col'])])
        if nuevo: p.append(t)
        elif re.search(r'[a-záéíóúñ]-$', p[-1]) and t[:1].islower(): p[-1] = p[-1] + t; elim['guion_fin_de_renglon_conservado'] += 1
        else: p[-1] += ' ' + t
        prev = l
    if elim.get('guion_fin_de_renglon_conservado'):
        avisos.append('%d renglones terminan en guion entre minúsculas: se conservó el guion; cotejar con el texto oficial' % elim['guion_fin_de_renglon_conservado'])
    if esperado == 1: avisos.append('no se encontró ningún artículo')
    if decorado:
        avisos.append('preambulo: el preámbulo tiene frases compuestas como títulos decorativos (p. %s) que no se extrajeron (su comienzo y su cierre): completar con el texto oficial'
                      % ', '.join(str(x) for x in sorted(set(decorado))))
    pre = next((p for p in partes if p['id'] == 'preambulo'), None)
    if pre and sum(1 for x in pre['p'] if re.match(r'^[A-ZÁÉÍÓÚÑ]{4,}', x)) > 2:
        avisos.append('preambulo: las palabras iniciales de los párrafos del preámbulo están en mayúsculas (estilo de la edición): cotejar con el texto oficial')
    return {'partes': partes, 'eliminados': dict(elim), 'avisos': avisos, 'huerfanos': huerfanos, 'descartados': descartados}
