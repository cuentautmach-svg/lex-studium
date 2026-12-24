"""Vigilancia por texto completo del Registro Oficial (complemento de vigilar-diario.mjs).

La vigilancia diaria lee solo el sumario de cada edición. Las leyes «reformatorias a varios cuerpos legales» y las leyes
sectoriales reforman otras normas en su articulado o en sus disposiciones reformatorias, y su título no las nombra (caso
comprobado: 6S-405 y 8S-407 de noviembre de 2026 reformaron el COIP sin mencionarlo en el sumario).

Esta herramienta toma las ediciones ya registradas por la vigilancia diaria (vigilancia/historial/*.jsonl), localiza su
PDF oficial con ro_pdf.py (la misma consulta pública que usan las páginas del Registro Oficial), extrae el texto con
pdftotext y busca, página por página, los nombres de las normas del catálogo junto a un verbo de reforma
(«Sustitúyase el artículo 92 del Código Orgánico Integral Penal…»).

Clasifica cada aparición de una norma del catálogo como instrucción de reforma, sentencia de la Corte que declara una
inconstitucionalidad, demanda de inconstitucionalidad (que no modifica el ordenamiento) o mención. Descarta, con su
motivo, las remisiones («establecido en el artículo 29 del Código…»), los considerandos, las reformas a reglamentos u
ordenanzas que solo se identifican por la norma, la norma que figura en el texto citado o sustituto y las reformas
anteriores transcritas en una sentencia. Detecta también las sustituciones generales («en todas las disposiciones
legales vigentes, sustitúyase…»). Reglas medidas el 23-XII-2026: detectan las 36 leyes reformatorias del COIP con
instrucciones (texto u OCR) y ningún falso indicio en las 160 ediciones de diciembre de 2026.

Guarda metadatos e indicios en vigilancia/texto-completo/AAAA-MM.jsonl (edición, sha256 del PDF, páginas, extracto
breve, descartes) y, de las páginas con indicios, imágenes para la comprobación visual (vigilancia/fragmentos/). El PDF
completo no se guarda: se identifica por su sha256 y su enlace oficial. Un indicio no es una reforma comprobada:
cada uno se revisa contra el texto oficial antes de cualquier cambio (decisión humana). Cero indicios no prueba que no
haya reformas: las ediciones sin capa de texto se marcan «requiere_ocr» y se añaden a la cola de OCR (prioridad 2 si su
sumario anuncia leyes, decretos-ley o sentencias; 3 en otro caso). Las no localizadas se reintentan a 1, 2, 4, 8 y
16 días.

Ediciones mixtas (autorizado el 24-XII-2026): las leídas por su capa de texto que tienen algunas páginas sin capa
(menos de SIN_TEXTO caracteres) se añaden a la cola de OCR con «solo_paginas_sin_capa», una prioridad por debajo de las
escaneadas enteras; ocr_ro.py reconoce solo esas páginas. Al terminar, se analizan las páginas reconocidas: si no
contienen ninguna norma del catálogo y ninguna página siguiente tiene hallazgos, el resultado no cambia y no se descarga
nada; si no, se descarga otra vez el PDF (con su sha256), se añade el OCR a esas páginas y se analiza la edición entera
(estado «leido_mixto»). Las fusiones sin descarga no cuentan para --max; las ediciones nuevas se leen antes que ellas.

Uso (LEX_INTERNO apunta al repositorio privado):
  python3 -I scripts/vigilancia/texto_completo.py [--desde AAAA-MM-DD] [--max N] [--minutos M] [--publico RUTA] [--reanalizar]
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile, time, unicodedata, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
# herramientas públicas (ro_pdf.py, comun.py): las de este mismo árbol o, si se ejecuta una copia desde el repositorio
# privado, las del clon indicado en LEX_HERRAMIENTAS
PUBLICO = Path(os.environ['LEX_HERRAMIENTAS']) if os.environ.get('LEX_HERRAMIENTAS') else AQUI.parent.parent
sys.path.insert(0, str(PUBLICO / 'scripts' / 'compilacion'))
import ro_pdf  # noqa: E402

# imperativos de las instrucciones de reforma («Sustitúyase», «Agréguense», «Refórmase», «Deróganse»…); las formas
# narrativas («se reformó», «modificando») no cuentan
VERBOS = re.compile(r'\b(?:SUSTITUY|AGREG|ANAD|REFORM|ELIMIN|SUPRIM|DEROG|INCORPOR|INCLUY|INTERCAL|REEMPLAC|MODIFIQU|ENMIEND)'
                    r'U?(?:ASE|ESE|ANSE|ENSE)\b')            # «Agréguese», «Deróguese» llevan «u»
# declaratoria de inconstitucionalidad: se clasifica aparte (sentencia que la declara, demanda que la pide o mención)
# «declarar la inconstitucionalidad», «declarar inconstitucional la frase…», «inconstitucionalidad sustitutiva», «declarar la
# constitucionalidad aditiva/condicionada…» (cambian el texto o su lectura); «inEonstitucionalidad»: errata de capa de texto
DECLARA = re.compile(r'\b(DECLAR\w*)\s+(?:LA\s+)?(?:IN[CE]ONSTITUCIONALIDAD|INCONSTITUCIONAL(?:ES)?|'
                     r'CONSTITUCIONALIDAD\s+(?:ADITIVA|SUSTITUTIVA|CONDICIONADA|CONDICIONAL|REDUCTORA))\b')
DESPUES = re.compile(r'\b(?:(?:EFECTU|REALIC|INTRODUZC|SUSTITUY|AGREG|REFORM|ELIMIN|SUPRIM|DEROG|INCORPOR)U?(?:ASE|ESE|ANSE|ENSE)|LAS SIGUIENTES REFORMAS)\b')
OTRO_NOMBRE = (r'(?!\s+DEL?\s+(?!(?:LA|LAS|LOS|EL|LO|SU|SUS|UN|UNA|ESTE|ESTA|ESTOS|ESTAS|DICHO|DICHA|CONFORMIDAD|ACUERDO|FECHA|'
               r'MANERA|FORMA|MODO|IGUAL|REFERENCIA|SIGUIENTE)\b|\d)[A-Z]{3,})')
# título de una ley reformatoria que nombra la norma («Ley Orgánica Reformatoria a la Ley de Seguridad Social»): sus artículos
# suelen no repetir el nombre («En el artículo 6, después del literal i), insertar…»)
TITULO = re.compile(r'\bLEY\s+(?:ORGANICA\s+)?(?:REFORMATORIA|DE\s+REFORMAS?|QUE\s+REFORMA)S?\s+(?:A|AL|DE|DEL|A\s+LOS|A\s+LAS)\s+(?:LA\s+|LOS\s+|EL\s+)?'
                    r'(?:CODIFICACION\s+DE\s+(?:LA\s+)?)?$')
ENCABEZADO = re.compile(r'(?:REFORMA[S]?|REFORMATORIA[S]?|MODIFICACIONES)\s+(?:AL|DEL|A LA|DE LA|A EL)\s*$|(?:^|[”".:]\s*)AL\s*$')
INFINITIVO = re.compile(r'\b(?:ANADIR|AGREGAR|SUSTITUIR|SUPRIMIR|ELIMINAR|DEROGAR|INCORPORAR|REFORMAR|INCLUIR|INTERCALAR|REEMPLAZAR)\b')
# encabezado o inicio de otra cláusula entre el verbo y la norma: el verbo pertenece a otra instrucción o a un
# considerando («…entiéndase como “Junta…”; QUE, el artículo 5 del Código…»)
CORTE = re.compile(r'(?:ART(?:ICULO|\.)\s*[\dIVXL.]+\s*\.?-|DISPOSICION\s+\w+\s*\.?-|\.-|\bQUE,\s|;\s*QUE\b|\bCONSIDERANDO\b)')
# el verbo recae sobre una norma de rango inferior identificada por la del catálogo («el artículo 106 del Reglamento
# General del Código…», «reforma al presupuesto… conforme al COOTAD»)
INFERIOR = re.compile(r'\b(?:REGLAMENTO|ORDENANZA|ESTATUTO|INSTRUCTIVO|DECRETO EJECUTIVO|RESOLUCION|ACUERDO MINISTERIAL|NORMA TECNICA|PRESUPUESTO|MANUAL)\b')
# remisión: la norma se cita como fundamento («establecido en el artículo 29 del Código…»), no como objeto de la reforma
REMISION = re.compile(r'(?:\b(?:ESTABLECID|PREVIST|DISPUEST|DETERMINAD|SENALAD|CONTEMPLAD|CONSAGRAD|ORDENAD|PRESCRIT|DEFINID|CONTENID|'
                      r'REGULAD|REFERID|INDICAD|MENCIONAD|NORMAD|ESTIPULAD|AMPARAD|REGID)[OA]S?\s+(?:EN|POR)\b|\bDE CONFORMIDAD (?:CON|A)\b|'
                      r'\bCONFORME (?:A|AL|LO|CON)\b|\bSEGUN\b|\bAL AMPARO DE\b|\bEN APLICACION DE\b|\bEN (?:ESTRICTA )?OBSERVANCIA DE\b|'
                      r'\bEN CONCORDANCIA CON\b|\bCON SUJECION A\b|\bCON (?:BASE|FUNDAMENTO) EN\b|\bEN LOS TERMINOS DE\b|\bEN VIRTUD DE\b|'
                      r'\bTAL COMO\b)[^.;:]{0,90}$')
# instrucción que nombra primero el lugar y la norma: «En el artículo 45 del Código…, sustitúyase…»
UBICACION = re.compile(r'(?:\b(?:EN|AL FINAL DE|A CONTINUACION DE|ANTES DE|LUEGO DE|DESPUES DE)L?\s+(?:EL|LA|LOS|LAS|TODO EL|TODA LA)?\s*'
                       r'(?:(?:PRIMER|SEGUND|TERCER|CUART|QUINT|SEXT|SEPTIM|OCTAV|NOVEN|DECIM|ULTIM|PENULTIM)[OA]?S?\s+)?(?:ARTICULOS?|ARTS?\.|NUMERAL(?:ES)?|INCISOS?|LITERAL(?:ES)?|DISPOSICION(?:ES)?|PARRAFOS?|TEXTO|ARTICULADO|'
                       r'CAPITULO|TITULO|LIBRO|SECCION)\b[^;:“"«]{0,80}\b(?:DEL|DE LA|DE)|(?:^|[.;:\-]\s*)EN (?:EL|LA))\s*$')
# último inicio de cláusula antes de la norma: si es un considerando («QUE, la Disposición Reformatoria… de la Ley…»),
# la norma se cita en la motivación, no se reforma
MARCAS = re.compile(r'\bQUE,\s|\bCONSIDERANDO\b|ART(?:ICULO|\.)\s*[\dIVXL.]+\s*\.?-|DISPOSICION\s+\w+\s*\.?-|\.-|\b(?:EXPIDE|RESUELVE|DECRETA|ACUERDA)\b')
# verbo de cita antes de una comilla abierta: la instrucción está transcrita (p. ej., una sentencia que cita una reforma de 2017)
CITA = re.compile(r'\b(?:DISPUSO|DISPONE|DISPONIA|ESTABLECE|ESTABLECIA|SENALA|SENALABA|PRESCRIBE|DICE|DECIA|ORDENA|EXPRESA|TEXTUALMENTE|PERTINENTE|TENOR)\b')
# sustitución general sin nombrar la norma («En todas las disposiciones legales o reglamentarias vigentes, sustitúyase…»):
# puede afectar a cualquier norma del catálogo
_TODAS = r'(?:EN|DE) TOD[AO]S? (?:LAS? |LOS |EL )?(?:DISPOSICIONES|NORMAS|NORMATIVA|LEGISLACION|LEYES|CUERPOS LEGALES|ORDENAMIENTO JURIDICO)'
GENERAL = re.compile(_TODAS + r'[^.;]{0,60}?(?:VIGENTES?|LEGALES|REGLAMENTARIAS|JURIDICO)[^.;]{0,120}?\b(?:SUSTITUY|REEMPLAC|ENTIEND)\w*'
                     r'|\b(?:SUSTITUY|REEMPLAC)\w*SE\b[^.;]{0,80}' + _TODAS + r'[^.;]{0,40}?(?:VIGENTES?|LEGALES|REGLAMENTARIAS|JURIDICO)')
SIN_TEXTO = 300            # caracteres por página por debajo de los cuales se considera escaneada
PAUSA_SUMARIO = 1.0        # segundos entre consultas a los sumarios oficiales al encolar ediciones para OCR
MAX_BYTES = 400 << 20       # no se descargan PDF de más de 400 MB
VENTANA = 220               # caracteres antes del nombre de la norma en los que se busca el verbo
COLA = 700                  # caracteres de la página anterior que se usan como contexto
VENTANA_CORTE = 420         # para la declaratoria de inconstitucionalidad (la frase impugnada suele ir entre comillas)
INTENTOS = 6                # localización o descarga fallida: se reintenta a 1, 2, 4, 8 y 16 días
DETECTOR = '2026-12-24.2'    # versión de las reglas (permite volver a analizar con --reanalizar)
MAX_FRAGMENTOS = 8          # páginas en imagen guardadas por edición con indicios


def N(s):
    s = unicodedata.normalize('NFD', s or '')
    s = ''.join(' ' if unicodedata.category(c) in ('Co', 'Cf', 'Cc') else c for c in s if unicodedata.category(c) != 'Mn').upper()   # símbolos privados de las fuentes del PDF
    return re.sub(r'\s+', ' ', s).strip()


def ahora(): return datetime.now(timezone.utc).isoformat(timespec='seconds')


def leer_jsonl(ruta):
    out = []
    if ruta.exists():
        for l in ruta.read_text(encoding='utf-8').splitlines():
            l = l.strip()
            if l:
                try: out.append(json.loads(l))
                except ValueError: pass
    return out


def normas(publico):
    """Patrones de búsqueda: los de biblioteca/verificacion.json (los mismos que usa la vigilancia diaria)."""
    v = json.loads((publico / 'biblioteca/verificacion.json').read_text(encoding='utf-8'))
    out = []; catalogo = []
    def patron(p): return re.compile(r'\b' + r'[\s\-/]*'.join(map(re.escape, p.split(' '))) + r'\b' + OTRO_NOMBRE)
    for n in v.get('normas', []):
        pats = [N(p) for p in (n.get('patrones') or []) if len(N(p)) >= 4]
        # variante sin «ORGÁNICO»/«ORGÁNICA», frecuente en las instrucciones («Código Integral Penal»)
        pats += [q for q in (re.sub(r' ORGANIC[OA] ', ' ', ' %s ' % p).strip() for p in pats) if q not in pats and len(q.split()) >= 3]
        if not pats: continue
        # leyes que reformaron la norma, según el inventario privado (si está disponible): una sentencia que las declara
        # inconstitucionales puede afectar a la norma aunque no la nombre (p. ej., 52-25-IN/25 sobre la LOIP y el COIP)
        leyes = []
        inv = Path(os.environ['LEX_INTERNO']) / 'trabajo' / 'reformas-auto' / ('%s-leyes.json' % n['id']) if os.environ.get('LEX_INTERNO') else None
        if inv and inv.exists():
            titulos = [N(l.get('titulo') or '') for l in json.loads(inv.read_text(encoding='utf-8')).get('leyes', [])]
            for q in titulos:
                if q.startswith('LEY ') and len(q.split()) >= 4 and q not in leyes: leyes.append(q)
            # título largo: también su comienzo, porque en el resolutivo una nota al pie puede cortar el nombre
            # (94-24-IN/25: «…COMBATE AL LAVADO DE» + notas + página siguiente). El comienzo tiene al menos 10 palabras,
            # distingue la ley de las demás del inventario y no termina antes de «de/del» (otra denominación)
            for q in titulos:
                w = q.split()
                if not q.startswith('LEY ') or len(w) < 12: continue
                for k in range(10, len(w) - 1):
                    pre = ' '.join(w[:k])
                    if w[k] in ('DE', 'DEL') or sum(1 for t in titulos if t.startswith(pre + ' ') or t == pre) > 1: continue
                    if pre not in leyes: leyes.append(pre)
                    break
        catalogo.extend(pats)
        out.append(dict(id=n['id'], titulo=n.get('titulo', ''), leyes=leyes))
        # cada espacio admite saltos de línea o guiones de partición: «CODIGO ORGANICO INTEGRAL\nPENAL»
        # el nombre no debe seguir con «de/del + sustantivo»: «Ley Orgánica del Servicio Público de Energía Eléctrica» es otra
        # ley, no la del Servicio Público (se admiten «de la», «de conformidad», «de 2014»…)
        out[-1]['re'] = [patron(p) for p in pats]
    for n in out:   # una ley del inventario que es a su vez norma del catálogo (COGEP, COMYF…) ya tiene sus propios patrones
        n['re_leyes'] = [patron(q) for q in n.pop('leyes') if q not in catalogo]
    return out


def texto_pdf(ruta):
    r = subprocess.run(['pdftotext', '-enc', 'UTF-8', str(ruta), '-'], capture_output=True)
    if r.returncode != 0: raise RuntimeError('pdftotext falló (%d)' % r.returncode)
    return r.stdout.decode('utf-8', 'replace').split('\f')


def comilla_abierta(t):
    """¿Queda abierta una cita en el tramo? (la norma está dentro del texto citado o sustituto)"""
    return t.count('“') + t.count('«') > t.count('”') + t.count('»') or t.count('"') % 2 == 1


def sin_numeros(t): return re.sub(r'\bN(?:O|RO|º)\.?\s*\d+|\b\d+\.\d+|\bART\.', ' ', t)


def clasificar(t, m):
    """Clase de una aparición de la norma en el texto normalizado t (m: coincidencia del nombre).
    Devuelve (clase, motivo): «instruccion», «sentencia», «demanda» o «mencion» con el motivo del descarte."""
    antes = t[max(0, m.start() - VENTANA_CORTE):m.start()]; cerca = antes[-VENTANA:]
    despues = t[m.end():m.end() + 250]
    # declaratoria de inconstitucionalidad (Corte Constitucional)
    for d in reversed(list(DECLARA.finditer(antes))):
        medio = antes[d.end():]
        # «…de la Resolución de 24 de febrero de 2010 … y del artículo 581 del Código…»: cuenta el último objeto enumerado
        if INFERIOR.search(re.split(r'\bY\s*(?=DEL?\b)|;', medio)[-1]) or CORTE.search(re.sub(r'\bQUE,\s', ' ', medio)): continue
        pre = antes[:d.start()][-300:]; verbo = d.group(1)
        # resolutivo de otra sentencia transcrito entre comillas («QUE la sentencia 22-18-IN/21 … decidió: "(…) 2. Declarar
        # la inconstitucionalidad…»): antecedente, no la decisión publicada en esta edición
        if comilla_abierta(antes[:d.start()][-1500:]) and re.search(r'\b(?:DECIDIO|RESOLVIO|DISPUSO|SENTENCIA|DICTAMEN)\b[^“"«]{0,200}[“"«][^”"»]*$', antes[:d.start()][-1500:]):
            return 'mencion', 'resolutivo de otra sentencia transcrito'
        # el mismo antecedente sin comillas, introducido en pasado («La sentencia 012-17-SIN-CC … decidió: 1. Aceptar…
        # 5. Declarar…», en una sentencia de incumplimiento): ningún «RESUELVE:» o «DECIDE:» propio entre ambos
        d_abs = max(0, m.start() - VENTANA_CORTE) + d.start(); previo_largo = t[max(0, d_abs - 3000):d_abs]
        pas = list(re.finditer(r'\b(?:DECIDIO|RESOLVIO|DISPUSO)\s*:', previo_largo))
        pres = list(re.finditer(r'\b(?:RESUELVE|DECIDE|DISPONE)\s*:', previo_largo))
        if pas and (not pres or pres[-1].start() < pas[-1].start()):
            return 'mencion', 'resolutivo de otra sentencia transcrito'
        # marcas de un auto o resumen de admisión; en una sentencia, las que preceden a su «RESUELVE:» son parte de la
        # motivación («al admitir a trámite la causa, adoptó como medida cautelar…», 94-24-IN/25) y no la convierten en demanda
        hdr = list(re.finditer(r'\b(?:RESUELVE|DECIDE|DISPONE)\s*:', t[:m.start()]))
        admision = re.search(r'RESUMEN DE LA CAUSA|SALA DE ADMISION|ADMIT\w+ A TRAMITE', t[hdr[-1].end():m.start()] if hdr else t)
        # numeral de la parte resolutiva («RESUELVE: 1. Aceptar parcialmente la pretensión… 2. Declarar…»): la palabra
        # «pretensión» del numeral anterior no la convierte en demanda
        if not admision and verbo == 'DECLARAR' and re.search(r'\b(?:RESUELVE|DECIDE|DISPONE)\s*:', pre) \
                and re.search(r'(?:^|\s)\d{1,2}\.\s*(?:[^.]{0,250}\bY\s+)?$', pre):
            return 'sentencia', ''
        # resumen que encabeza la sentencia publicada («Resumen: La Corte Constitucional declara la inconstitucionalidad…»)
        if not admision and verbo == 'DECLARA' and re.search(r'\bRESUMEN\W{0,3}(?:LA|ESTA)\s+CORTE(?:\s+CONSTITUCIONAL)?\s*$', pre):
            return 'sentencia', ''
        if (re.search(r'\b(?:SOLICIT|PRETENSION|PIDE|PIDIO|DEMAND|ACCIONANTE|IMPUGN|LEGITIMAD)', pre[-250:])
                or re.search(r'\bQUE\s+(?:LA CORTE\s+)?(?:SE\s+)?$', pre) or re.search(r'RESUMEN DE LA CAUSA|SALA DE ADMISION|ADMIT\w+ A TRAMITE', t)):
            return 'demanda', 'pretensión de una demanda o resumen de admisión'
        if re.search(r'\bDESESTIM|\bNEGAR\b|\bRECHAZAR\b', pre[-200:]): return 'mencion', 'acción desestimada'
        if (verbo == 'DECLARAR' and (re.search(r'\b(?:RESUELVE|DECIDE|DECISION)\b', pre) or re.search(r'(?:^|\s)\d{1,2}\.\s*$', pre))) \
                or (verbo == 'DECLARA' and re.search(r'\bSE\s*$', pre)) \
                or (verbo in ('DECLARASE', 'DECLARESE') and re.search(r'(?:^|[.:]|\d\.)\s*$', pre)):
            return 'sentencia', ''
        return 'mencion', 'declaratoria narrada (antecedente)'
    marcas = list(MARCAS.finditer(antes))
    if marcas and marcas[-1].group().startswith(('QUE', 'CONSIDERANDO')): return 'mencion', 'considerando'
    tm = TITULO.search(cerca)
    if tm:
        previo = cerca[:tm.start()]
        if re.search(r'\bPROYECTO\s+DE\s*$', previo): return 'mencion', 'proyecto de ley (no publicado como ley)'
        # «la Ley Orgánica Reformatoria al … para …» como sujeto de una exposición de motivos o una narración; el
        # encabezado de la propia ley dice «expide la siguiente:» y el sumario lo enumera sin artículo
        if re.search(r'\b(?:LA|ESTA|DICHA|MENCIONADA|REFERIDA|CITADA|NUEVA|RECIENTE|AQUELLA)\s*$', previo) and not re.search(r'\bSIGUIENTE\W*$', previo):
            return 'mencion', 'ley reformatoria citada en una narración'
        if re.match(r'\W{0,3}(?:PUBLICAD|EXPEDID|APROBAD|PROMULGAD|VIGENTE|EN SU\b)', despues) or REMISION.search(previo + ' X'):
            return 'mencion', 'ley reformatoria anterior citada'
        return 'titulo', ''
    if REMISION.search(cerca): return 'mencion', 'remisión (la norma se cita como fundamento)'
    motivo = ''
    for x in reversed(list(VERBOS.finditer(cerca))):
        medio = cerca[x.end():]
        previo = antes[:len(antes) - len(cerca) + x.start()][-300:]
        if comilla_abierta(previo) and CITA.search(previo):
            motivo = motivo or 'instrucción transcrita (reforma anterior citada)'; continue
        if CORTE.search(medio): motivo = motivo or 'el verbo pertenece a otra cláusula'; continue
        if INFERIOR.search(medio): motivo = motivo or 'reforma a una norma de rango inferior'; continue
        destino = UBICACION.search(cerca[-130:])
        if comilla_abierta(medio) and not destino: motivo = motivo or 'la norma está dentro del texto citado'; continue
        if re.search(r'\bPOR\b', medio) and not destino: motivo = motivo or 'la norma está en el texto sustituto'; continue
        return 'instruccion', ''
    dv = DESPUES.search(despues[:120])                                 # «En el Código …, efectúense las siguientes reformas»
    if dv and not INFERIOR.search(cerca[-60:]):
        tramo = despues[:dv.start()]
        if not re.search(r'[.;:”»"]', sin_numeros(tramo)) and not CORTE.search(tramo) and not re.search(r'\b(?:LEY|CODIGO|REGLAMENTO|ORDENANZA)\b', tramo):
            return 'instruccion', ''
    if ENCABEZADO.search(cerca[-40:]) and (VERBOS.search(despues) or INFINITIVO.search(despues)): return 'instruccion', ''   # «Reformas al Código …»
    u = UBICACION.search(cerca[-130:])
    if u and not INFERIOR.search(cerca[-130:]):                       # «En el artículo 45 del Código…, sustitúyase…»
        dv = VERBOS.search(despues[:200])
        if dv and not re.search(r'[.;:]\s', sin_numeros(despues[:dv.start()])) and not CORTE.search(despues[:dv.start()]):
            return 'instruccion', ''
    return 'mencion', motivo


def analizar(paginas, NOR):
    """Por norma: páginas con indicio de reforma (instrucción o sentencia), con demanda de inconstitucionalidad, con
    mención y con descartes motivados. Los descartes se conservan para revisar la sensibilidad."""
    hall = {}
    cola = ''
    for k, pg in enumerate(paginas, 1):
        tp = N(pg)
        if not tp: continue
        # el final de la página anterior sirve de contexto (un «RESUELVE:» al pie y el numeral en la página siguiente); solo
        # se clasifican las apariciones de esta página
        off = len(cola) + 1 if cola else 0
        t = (cola + ' ' + tp) if cola else tp
        cola = tp[-COLA:]
        for n in NOR:
            for rx in n['re'] + n.get('re_leyes', []):
                ley = rx not in n['re']
                for m in rx.finditer(t, off):
                    clase, motivo = clasificar(t, m)
                    # ley reformatoria de la norma (inventario privado): solo cuenta su declaratoria de inconstitucionalidad
                    if ley:
                        if clase != 'sentencia': continue
                        clase = 'sentencia_ley_reformatoria'
                    h = hall.setdefault(n['id'], dict(norma=n['id'], titulo=n['titulo'], paginas_reforma=[], paginas_demanda=[],
                                                      paginas_mencion=[], extracto='', tipos=[], descartes={}))
                    ext = t[max(0, m.start() - 160):m.end() + 60][:240]
                    if clase in ('instruccion', 'sentencia', 'titulo', 'sentencia_ley_reformatoria'):
                        if k not in h['paginas_reforma']: h['paginas_reforma'].append(k)
                        if clase not in h['tipos']: h['tipos'].append(clase)
                        if not h['extracto'] or h.get('_ext') != 'r': h['extracto'] = ext; h['_ext'] = 'r'
                    elif clase == 'demanda':
                        if k not in h['paginas_demanda']: h['paginas_demanda'].append(k)
                        if not h['extracto']: h['extracto'] = ext; h['_ext'] = 'd'
                    else:
                        if k not in h['paginas_mencion']: h['paginas_mencion'].append(k)
                        if motivo:
                            d = h['descartes'].setdefault(motivo, [])
                            if k not in d and len(d) < 10: d.append(k)
        for m in GENERAL.finditer(t, off):
            marcas = list(MARCAS.finditer(t[max(0, m.start() - 400):m.start()]))
            if marcas and marcas[-1].group().startswith(('QUE', 'CONSIDERANDO')): continue
            h = hall.setdefault('*', dict(norma='*', titulo='Sustitución general («en todas las disposiciones vigentes»)', paginas_reforma=[],
                                          paginas_demanda=[], paginas_mencion=[], extracto='', tipos=['sustitucion_general'], descartes={}))
            if k not in h['paginas_reforma']: h['paginas_reforma'].append(k)
            if not h['extracto']: h['extracto'] = t[max(0, m.start() - 60):m.end() + 120][:240]
    out = []
    for h in hall.values():
        h.pop('_ext', None)
        h['clase'] = 'indicio_reforma' if h['paginas_reforma'] else 'demanda_inconstitucionalidad' if h['paginas_demanda'] else 'mencion'
        if h['clase'] == 'mencion' and not h['descartes']: h['extracto'] = ''
        h['paginas_mencion'] = h['paginas_mencion'][:30]
        out.append(h)
    return sorted(out, key=lambda h: (h['clase'] != 'indicio_reforma', h['clase'] != 'demanda_inconstitucionalidad', h['norma']))


def descargar(url, destino):
    req = urllib.request.Request(url, headers={'User-Agent': ro_pdf.UA})
    h = hashlib.sha256(); n = 0
    with urllib.request.urlopen(req, timeout=180) as r, open(destino, 'wb') as f:
        while True:
            b = r.read(1 << 20)
            if not b: break
            n += len(b)
            if n > MAX_BYTES: raise RuntimeError('PDF de más de %d MB' % (MAX_BYTES >> 20))
            h.update(b); f.write(b)
    with open(destino, 'rb') as f:
        if f.read(4) != b'%PDF': raise RuntimeError('la descarga no es un PDF')
    return h.hexdigest(), n


def paginas_ocr(interno, sha):
    """Texto por página del OCR terminado de una edición (ocr/resultados/<sha256>.json), o None."""
    if not sha: return None
    f = interno / 'ocr' / 'resultados' / (sha + '.json')
    if not f.exists(): return None
    r = json.loads(f.read_text(encoding='utf-8'))
    if (r.get('procesamiento') or {}).get('estado') != 'completo': return None
    return [p.get('texto') or '' for p in sorted(r.get('paginas') or [], key=lambda p: p.get('pagina', 0))]


def ocr_mixto(interno, sha):
    """Páginas reconocidas por OCR de una edición mixta ({página: texto}) si su OCR por páginas terminó, o None."""
    if not sha: return None
    f = interno / 'ocr' / 'resultados' / (sha + '.json')
    if not f.exists(): return None
    r = json.loads(f.read_text(encoding='utf-8'))
    if (r.get('procesamiento') or {}).get('estado') != 'completo': return None
    return {p['pagina']: p.get('texto') or '' for p in r.get('paginas') or [] if p.get('metodo') == 'ocr'}


def mixta(r):
    """Edición leída por su capa de texto que tiene algunas páginas sin capa (escaneadas): su OCR se pide por páginas."""
    return r.get('estado') == 'leido' and (r.get('paginas_sin_texto') or 0) > 0


def paginas_de(h):
    return set(h['paginas_reforma'] + h['paginas_demanda'] + h['paginas_mencion'] + [p for v in h['descartes'].values() for p in v])


def fusionar_mixta(reg, previo, ocrp, NOR, interno, forzar=False):
    """Edición mixta cuyo OCR por páginas terminó. El análisis de cada página solo usa su texto y el final de la anterior:
    si las páginas reconocidas no contienen ninguna norma del catálogo ni una sustitución general, y ninguna página que
    sigue a una reconocida tiene hallazgos, el resultado no cambia y no hace falta volver a descargar el PDF. En otro caso
    se descarga de nuevo (comprobando su sha256), se sustituye el texto de las páginas reconocidas y se analiza entera."""
    reg.update({k: previo[k] for k in ('pdf_url', 'sha256_pdf', 'bytes', 'paginas', 'paginas_sin_texto') if k in previo})
    solo = [''] * max(previo.get('paginas') or 0, max(ocrp or [0]))
    for k, t in ocrp.items(): solo[k - 1] = t
    vecinas = {k + 1 for k in ocrp}
    saturada = any(len(h['paginas_mencion']) >= 30 or any(len(v) >= 10 for v in h['descartes'].values()) for h in previo.get('hallazgos', []))
    afecta = forzar or (bool(ocrp) and (saturada or bool(analizar(solo, NOR)) or any(vecinas & paginas_de(h) for h in previo.get('hallazgos', []))))
    reg['ocr_paginas'] = sorted(ocrp)
    if not afecta:
        reg.update(estado='leido_mixto', hallazgos=previo.get('hallazgos', []),
                   fuente_texto='capa de texto; %d página(s) sin capa reconocidas por OCR (no verificado), sin apariciones de normas '
                                'del catálogo' % len(ocrp))
        return False                               # sin descarga
    with tempfile.TemporaryDirectory() as td:
        pdf = Path(td) / 'e.pdf'; sha, _ = descargar(previo['pdf_url'], pdf)
        if sha != previo.get('sha256_pdf'):        # se vuelve a leer desde el principio en el próximo intento
            reg.update(estado='error', detalle='el PDF oficial cambió desde la primera lectura (sha256 %s)' % sha[:12]); return True
        pags = texto_pdf(pdf)
        pags = pags[:-1] if pags and not pags[-1].strip() else pags
        for k, t in ocrp.items():               # la poca capa de texto de la página se conserva delante del OCR
            if 1 <= k <= len(pags): pags[k - 1] = (pags[k - 1].strip() + '\n' + t) if pags[k - 1].strip() else t
        reg.update(estado='leido_mixto', hallazgos=analizar(pags, NOR),
                   fuente_texto='capa de texto y, en las páginas %s, OCR (no verificado)' % ', '.join(map(str, sorted(ocrp)[:40])))
        if con_indicios(reg): guardar_fragmentos(interno, reg, pdf)
    return True


LEGISLATIVO = re.compile(r'FUNCION LEGISLATIVA|ASAMBLEA NACIONAL|DECRETO.LEY|CORTE CONSTITUCIONAL|SENTENCIA|DICTAMEN|(?<!LA )\bLEY\b|\bCODIGO\b')


def prioridad_ocr(url, tipo):
    """Prioridad en la cola OCR según el sumario oficial de la edición (página del Registro Oficial): 2 si anuncia leyes,
    decretos-ley o pronunciamientos de la Corte Constitucional (pueden reformar normas); 3 si solo anuncia ordenanzas,
    resoluciones o reglamentos. Si el sumario no se puede leer: 2 para el Registro Oficial, sus suplementos y la Edición
    Constitucional; 3 para las ediciones especial y jurídica. Solo ordena el trabajo: no excluye ninguna edición."""
    try:
        req = urllib.request.Request(url, headers={'User-Agent': getattr(ro_pdf, 'UA', 'Mozilla/5.0 (lector academico)')})
        with urllib.request.urlopen(req, timeout=60) as r: html = r.read().decode('utf-8', 'replace')
        m = (re.search(r'<div class="et_pb_post_content[^"]*">([\s\S]*?)</div>\s*</div>', html)
             or re.search(r'<div class="entry-content[^"]*">([\s\S]*?)</div>', html))
        t = N(re.sub(r'<[^>]+>', ' ', m.group(1))) if m else ''
    except Exception:  # noqa: BLE001
        t = ''
    if not t:
        return (3, 'sumario no disponible; edición especial o jurídica') if (tipo or '').upper().replace('.', '') in ('E', 'EJ') \
            else (2, 'sumario no disponible; edición que puede publicar leyes o sentencias')
    hall = sorted({x.group() for x in LEGISLATIVO.finditer(t) if 'REGLAMENTO' not in t[max(0, x.start() - 60):x.start()]})
    return (2, 'el sumario anuncia ' + ', '.join(hall)) if hall else (3, 'el sumario solo anuncia ordenanzas, resoluciones o reglamentos')


def encolar_ocr(interno, recs):
    """Añade a ocr/cola.json las ediciones escaneadas con su prioridad (2 o 3, según el sumario). No procesa nada: el
    flujo OCR las toma dentro de su límite mensual. No se repite un documento que ya esté en la cola o tenga OCR."""
    ruta = interno / 'ocr' / 'cola.json'
    if not ruta.exists(): return 0
    c = json.loads(ruta.read_text(encoding='utf-8')); ya = {x['sha256'] for x in c.get('documentos', [])}; n = 0
    for r in recs:
        if not (r.get('estado') == 'requiere_ocr' or mixta(r)) or not r.get('sha256_pdf') or r['sha256_pdf'] in ya: continue
        if (interno / 'ocr' / 'resultados' / (r['sha256_pdf'] + '.json')).exists(): continue
        if n: time.sleep(PAUSA_SUMARIO)            # una consulta al sumario oficial por edición, con pausa
        pr, motivo = prioridad_ocr(r['url'], r.get('tipo'))
        doc = dict(sha256=r['sha256_pdf'], url=r['pdf_url'], uuid=None, origen='vigilancia',
                   edicion=dict(titulo=r.get('titulo'), numero=r.get('numero'), fecha=r.get('fecha'), paginas=str(r.get('paginas') or '')),
                   referencia_oficial='%s, %s' % (r.get('titulo') or 'Registro Oficial', r.get('fecha')),
                   en_catalogo=False, prioridad=pr, citas=[],
                   motivos=['Vigilancia por texto completo: edición nueva escaneada; el OCR permite buscar reformas que el sumario no menciona.',
                            'Prioridad %d: %s.' % (pr, motivo)])
        if mixta(r):        # autorizado el 24-XII-2026: OCR de las páginas escaneadas de las ediciones mixtas
            doc.update(prioridad=pr + 1, solo_paginas_sin_capa=True, umbral_capa=SIN_TEXTO, paginas_estimadas=r['paginas_sin_texto'],
                       motivos=['Vigilancia por texto completo: edición mixta con %d de %d páginas sin capa de texto; solo se reconocen '
                                'esas páginas (las demás ya se leyeron).' % (r['paginas_sin_texto'], r.get('paginas') or 0),
                                'Prioridad %d: %s; una por debajo de las ediciones escaneadas enteras.' % (pr + 1, motivo)])
        c['documentos'].append(doc)
        ya.add(r['sha256_pdf']); n += 1
    if n:
        c['documentos_total'] = len(c['documentos'])
        c['paginas_total'] = sum(int(x['paginas_estimadas']) if x.get('paginas_estimadas') is not None else
                                 int(str((x.get('edicion') or {}).get('paginas') or 0).split()[0] or 0) for x in c['documentos'])
        ruta.write_text(json.dumps(c, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return n


def tipo_ro(tipo):
    t = (tipo or '').upper().replace('.', '')
    return 'EC' if t == 'EC' else (t or 'RO')


def espera(n):
    """Horas hasta el reintento n+1 de una edición no localizada o con error: 20, 40, 80, 160 y 320 (unos 26 días)."""
    return 20 * 2 ** max(0, n - 1)


def toca_reintentar(r):
    if r.get('estado') not in ('error', 'no_localizado'): return False
    n = r.get('intentos', 0)
    if n >= INTENTOS: return False
    try: t = datetime.fromisoformat(r['procesado'])
    except (KeyError, ValueError): return True
    return datetime.now(timezone.utc) - t >= timedelta(hours=espera(n))


def con_indicios(reg): return any(h['clase'] == 'indicio_reforma' for h in reg.get('hallazgos', []))


def guardar_fragmentos(interno, reg, pdf):
    """Imágenes de las páginas con indicios de reforma (110 ppp, gris), para la comprobación visual antes de cualquier
    cambio. Se guarda también el sha256 del PDF oficial completo, que se vuelve a descargar del enlace oficial."""
    pags = sorted({k for h in reg.get('hallazgos', []) if h['clase'] == 'indicio_reforma' for k in h['paginas_reforma']})[:MAX_FRAGMENTOS]
    if not pags: return
    d = interno / 'vigilancia' / 'fragmentos' / ('%s-%s-%s' % (reg['fecha'], (reg.get('tipo') or 'RO').replace('.', ''), reg['numero']))
    d.mkdir(parents=True, exist_ok=True); hechas = []
    for k in pags:
        base = d / ('p%03d' % k)
        r = subprocess.run(['pdftoppm', '-f', str(k), '-l', str(k), '-r', '110', '-gray', '-jpeg', '-jpegopt', 'quality=70',
                            '-singlefile', str(pdf), str(base)], capture_output=True)
        if r.returncode == 0 and base.with_suffix('.jpg').exists(): hechas.append(k)
    meta = dict(edicion=reg.get('titulo'), fecha=reg['fecha'], pagina_oficial=reg['url'], pdf_url=reg.get('pdf_url'),
                sha256_pdf=reg.get('sha256_pdf'), paginas=hechas, generado=ahora(), detector=DETECTOR,
                indicios=[dict(norma=h['norma'], titulo=h['titulo'], paginas=h['paginas_reforma'], tipos=h.get('tipos', []))
                          for h in reg['hallazgos'] if h['clase'] == 'indicio_reforma'],
                nota='Imágenes de páginas del PDF oficial para la comprobación visual. No acreditan por sí solas una reforma: '
                     'se coteja el texto completo de la instrucción antes de cualquier cambio, que siempre es una decisión humana.')
    (d / 'fragmento.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    reg['fragmentos'] = d.relative_to(interno).as_posix()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--desde', default='2026-11-01')
    ap.add_argument('--max', type=int, default=15)
    ap.add_argument('--minutos', type=float, default=10)
    ap.add_argument('--publico', default=str(PUBLICO))
    ap.add_argument('--reanalizar', action='store_true', help='volver a analizar las ediciones leídas con reglas anteriores')
    a = ap.parse_args()
    interno = Path(os.environ.get('LEX_INTERNO') or PUBLICO.parent / 'lex-studium-interno')
    VIG = interno / 'vigilancia'; SAL = VIG / 'texto-completo'; SAL.mkdir(parents=True, exist_ok=True)
    cuota = VIG / 'cuota.json'
    if cuota.exists() and json.loads(cuota.read_text(encoding='utf-8')).get('detener'):
        print('Cuota de GitHub Actions cerca del límite: no se lee ninguna edición.'); return 0
    NOR = normas(Path(a.publico))
    hechos = {}
    for f in sorted(SAL.glob('*.jsonl')):
        for r in leer_jsonl(f): hechos[r['url']] = r
    pend = {}
    for f in sorted((VIG / 'historial').glob('*.jsonl')):
        for e in leer_jsonl(f):
            if (e.get('fecha') or '') < a.desde or not e.get('numero') or e['url'] in pend: continue
            r = hechos.get(e['url'])
            if r and r['estado'] == 'requiere_ocr':
                if paginas_ocr(interno, r.get('sha256_pdf')): pend[e['url']] = (e, r)    # su OCR ya terminó
                continue
            if r and mixta(r) and ocr_mixto(interno, r.get('sha256_pdf')) is not None:
                pend[e['url']] = (e, r); continue          # edición mixta cuyo OCR por páginas ya terminó
            if r and r['estado'] in ('leido', 'leido_ocr', 'leido_mixto'):
                if a.reanalizar and r.get('detector') != DETECTOR: pend[e['url']] = (e, r)
                continue
            if r and not toca_reintentar(r): continue
            pend[e['url']] = (e, r)
    fusion = lambda r: bool(r) and (mixta(r) or r.get('estado') == 'leido_mixto')
    # primero las ediciones nuevas o por reintentar; después las mixtas cuyo OCR por páginas terminó. Solo cuentan para
    # «--max» las que descargan un PDF: la mayoría de las fusiones se resuelven sin descarga
    pend = sorted(pend.values(), key=lambda x: (fusion(x[1]), x[0]['fecha']))
    print('Ediciones pendientes: %d, de ellas %d mixtas con OCR por páginas terminado (se descargan hasta %d PDF)' % (
        len(pend), sum(1 for _, r in pend if fusion(r)), a.max))
    t0 = time.time(); nuevos = []; descargas = 0
    for e, previo in pend:
        if descargas >= a.max: break
        if time.time() - t0 > a.minutos * 60: print('Tiempo agotado: el resto queda para la próxima ejecución.'); break
        reg = dict(url=e['url'], tipo=e.get('tipo', ''), numero=e['numero'], fecha=e['fecha'], titulo=e.get('titulo', ''),
                   intentos=(previo or {}).get('intentos', 0) + 1, procesado=ahora(), detector=DETECTOR)
        try:
            sha_prev = (previo or {}).get('sha256_pdf')
            ocr = paginas_ocr(interno, sha_prev) if (previo or {}).get('estado') in ('requiere_ocr', 'leido_ocr') else None
            ocrp = ocr_mixto(interno, sha_prev) if previo and (mixta(previo) or previo.get('estado') == 'leido_mixto') else None
            cuesta = True
            if ocrp is not None:                   # edición mixta: capa de texto y OCR de sus páginas escaneadas
                cuesta = fusionar_mixta(reg, previo, ocrp, NOR, interno, forzar=previo.get('estado') == 'leido_mixto')
            elif ocr:                                # edición escaneada cuyo OCR ya terminó: se analiza el texto reconocido
                reg.update({k: previo[k] for k in ('pdf_url', 'sha256_pdf', 'bytes', 'paginas', 'paginas_sin_texto') if k in previo})
                reg.update(estado='leido_ocr', fuente_texto='ocr (no verificado)', hallazgos=analizar(ocr, NOR))
                if con_indicios(reg):              # imágenes de las páginas: se vuelve a descargar el PDF y se comprueba su huella
                    with tempfile.TemporaryDirectory() as td:
                        pdf = Path(td) / 'e.pdf'; sha, _ = descargar(reg['pdf_url'], pdf)
                        if sha == sha_prev: guardar_fragmentos(interno, reg, pdf)
                        else: reg['aviso'] = 'el PDF oficial cambió desde el OCR (sha256 %s): revisar la edición' % sha[:12]
            else:
                cand = ro_pdf.buscar(tipo_ro(e.get('tipo')), e['numero'], e['fecha'])
                if len(cand) != 1:
                    det = '%d PDF candidatos en el listado oficial' % len(cand)
                    if N(e.get('titulo', '')).startswith('INDICE'): det += ' (índice mensual: el sistema oficial de PDF no tiene listado de índices)'
                    reg.update(estado='no_localizado', detalle=det)
                else:
                    c = cand[0]
                    with tempfile.TemporaryDirectory() as td:
                        pdf = Path(td) / 'e.pdf'
                        sha, nb = descargar(c['url'], pdf)
                        pags = texto_pdf(pdf)
                        pags = pags[:-1] if pags and not pags[-1].strip() else pags
                        escaneadas = [k for k, p in enumerate(pags, 1) if len(p.strip()) < SIN_TEXTO]
                        reg.update(pdf_url=c['url'], sha256_pdf=sha, bytes=nb, paginas=len(pags), paginas_sin_texto=len(escaneadas),
                                   hallazgos=analizar(pags, NOR))
                        reg['estado'] = 'requiere_ocr' if len(escaneadas) > len(pags) / 2 else 'leido'
                        ocr = paginas_ocr(interno, sha) if reg['estado'] == 'requiere_ocr' else None
                        if ocr: reg.update(estado='leido_ocr', fuente_texto='ocr (no verificado)', hallazgos=analizar(ocr, NOR))
                        if con_indicios(reg): guardar_fragmentos(interno, reg, pdf)
        except Exception as x:  # noqa: BLE001 — un fallo de una edición no detiene las demás; se reintenta
            reg.update(estado='error', detalle=str(x)[:300]); cuesta = True
        descargas += 1 if cuesta else 0
        if reg['estado'] in ('error', 'no_localizado'):
            reg['proximo_intento'] = ((datetime.now(timezone.utc) + timedelta(hours=espera(reg['intentos']))).isoformat(timespec='minutes')
                                      if reg['intentos'] < INTENTOS else None)
        nuevos.append(reg)
        with open(SAL / ('%s.jsonl' % reg['fecha'][:7]), 'a', encoding='utf-8') as f:   # se guarda al momento: una interrupción no pierde lo leído
            f.write(json.dumps(reg, ensure_ascii=False) + '\n')
        ind = [h['norma'] for h in reg.get('hallazgos', []) if h['clase'] == 'indicio_reforma']
        dem = [h['norma'] for h in reg.get('hallazgos', []) if h['clase'] == 'demanda_inconstitucionalidad']
        print('%s %s n.º %s: %s%s%s' % (reg['fecha'], reg['tipo'] or 'RO', reg['numero'], reg['estado'],
                                         (' · indicios: ' + ', '.join(ind)) if ind else '', (' · demandas: ' + ', '.join(dem)) if dem else ''))
    for r in nuevos: hechos[r['url']] = r
    n = encolar_ocr(interno, [r for r in hechos.values() if (r.get('fecha') or '') >= a.desde])   # último estado de cada edición
    if n: print('Ediciones escaneadas añadidas a la cola de OCR: %d' % n)
    informe(SAL, a.desde)
    indicios = sum(1 for r in nuevos for h in r.get('hallazgos', []) if h['clase'] == 'indicio_reforma')
    demandas = sum(1 for r in nuevos for h in r.get('hallazgos', []) if h['clase'] == 'demanda_inconstitucionalidad')
    errores = sum(1 for r in nuevos if r['estado'] in ('error', 'no_localizado'))
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as f:
            f.write('leidas=%d\nindicios=%d\ndemandas=%d\nerrores=%d\nocr=%d\n' % (len(nuevos), indicios, demandas, errores, n))
    print('Leídas %d · indicios de reforma %d · demandas de inconstitucionalidad %d · errores o sin localizar %d' % (len(nuevos), indicios, demandas, errores))
    return 0


def informe(SAL, desde):
    """Resumen legible del último estado de cada edición (el más reciente gana)."""
    ult = {}
    for f in sorted(SAL.glob('*.jsonl')):
        for r in leer_jsonl(f): ult[r['url']] = r
    rs = sorted(ult.values(), key=lambda r: r['fecha'], reverse=True)
    cuenta = {}
    for r in rs: cuenta[r['estado']] = cuenta.get(r['estado'], 0) + 1
    ed = lambda r: '%s n.º %s' % (r['tipo'] or 'RO', r['numero'])
    TIPO = {'instruccion': 'instrucción de reforma', 'sentencia': 'sentencia (resolutivo)', 'sustitucion_general': 'sustitución general',
            'titulo': 'título de ley reformatoria', 'sentencia_ley_reformatoria': 'sentencia sobre una ley reformatoria'}
    L = ['# Vigilancia por texto completo · indicios de reforma', '',
         'Actualizado: %s. Ediciones desde %s: %s.' % (ahora(), desde, ', '.join('%s %d' % kv for kv in sorted(cuenta.items()))), '',
         '**Un indicio no es una reforma comprobada.** Cada uno se comprueba visualmente en la página oficial (imágenes en '
         '`vigilancia/fragmentos/`) y se coteja con el texto completo antes de cualquier cambio, que siempre es una decisión '
         'humana. Cero indicios no prueba que no haya reformas (ver «requiere_ocr», «error» y «no_localizado»).', '',
         '## Indicios de reforma', '', '| Fecha | Edición | Norma del catálogo | Tipo | Páginas | Extracto |', '|---|---|---|---|---|---|']
    for r in rs:
        for h in r.get('hallazgos', []):
            if h['clase'] != 'indicio_reforma': continue
            L.append('| %s | %s | %s | %s | %s | %s |' % (r['fecha'], ed(r), h['titulo'] or h['norma'], ', '.join(TIPO.get(t, t) for t in h.get('tipos', [])) or '–',
                     ', '.join(map(str, h['paginas_reforma'][:12])), h['extracto'][:160].replace('|', '/')))
    dem = [(r, h) for r in rs for h in r.get('hallazgos', []) if h['clase'] == 'demanda_inconstitucionalidad']
    if dem:
        L += ['', '## Corte Constitucional: demandas o pretensiones de inconstitucionalidad', '',
              'Una demanda (o su admisión a trámite) **no modifica el ordenamiento**; solo una sentencia que declare la '
              'inconstitucionalidad lo hace, con los efectos que fije. Se anotan para seguir la causa.', '',
              '| Fecha | Edición | Norma del catálogo | Páginas | Extracto |', '|---|---|---|---|---|']
        L += ['| %s | %s | %s | %s | %s |' % (r['fecha'], ed(r), h['titulo'] or h['norma'], ', '.join(map(str, h['paginas_demanda'][:12])),
              h['extracto'][:160].replace('|', '/')) for r, h in dem]
    otros = [r for r in rs if r['estado'] not in ('leido', 'leido_ocr', 'leido_mixto')]
    if otros:
        L += ['', '## Ediciones no leídas por completo', '', '| Fecha | Edición | Estado | Detalle | Intentos | Próximo intento |', '|---|---|---|---|---|---|']
        for r in otros:
            det = (r.get('detalle') or '%s de %s páginas sin texto (en la cola de OCR)' % (r.get('paginas_sin_texto'), r.get('paginas'))).replace('|', '/')
            if r['estado'] not in ('error', 'no_localizado'): prox = '–'
            elif r.get('intentos', 0) >= INTENTOS: prox = 'agotados: revisión manual'
            else: prox = r.get('proximo_intento') or 'en la próxima ejecución'
            L.append('| %s | %s | %s | %s | %s | %s |' % (r['fecha'], ed(r), r['estado'], det, r.get('intentos', ''), prox))
    mix = [r for r in rs if mixta(r)]
    if mix:
        L += ['', '## Ediciones mixtas: páginas escaneadas pendientes de OCR', '',
              'Leídas por su capa de texto; sus páginas sin capa están en la cola de OCR (solo esas páginas) y se analizarán al '
              'terminar. Hasta entonces, esas páginas no se han revisado.', '',
              '| Fecha | Edición | Páginas sin capa |', '|---|---|---|']
        L += ['| %s | %s | %s de %s |' % (r['fecha'], ed(r), r.get('paginas_sin_texto'), r.get('paginas')) for r in mix]
    desc = {}
    for r in rs:
        for h in r.get('hallazgos', []):
            for m, p in (h.get('descartes') or {}).items(): desc[m] = desc.get(m, 0) + 1
    if desc:
        L += ['', '## Apariciones descartadas por regla', '',
              'Se conservan en `texto-completo/*.jsonl` (campo «descartes») para revisar que ninguna regla oculte reformas reales.', '']
        L += ['- %s: %d norma(s) por edición' % kv for kv in sorted(desc.items(), key=lambda kv: -kv[1])]
    (SAL / 'informe.md').write_text('\n'.join(L) + '\n', encoding='utf-8')


if __name__ == '__main__':
    sys.exit(main())
