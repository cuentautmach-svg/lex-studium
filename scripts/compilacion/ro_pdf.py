"""Localiza y descarga los PDF oficiales de las ediciones del Registro Oficial.

Las páginas de cada edición en www.registroficial.gob.ec solo traen el sumario. Los PDF están en las páginas de
listado por tipo de edición (Registro Oficial, Suplemento, Edición Especial, Ediciones Constitucionales,
Edición Jurídica), que los organizan por año y mes y los sirven desde el repositorio documental de la Corte
Constitucional (esacc.corteconstitucional.gob.ec). Esta herramienta usa la misma consulta pública que esas páginas
(admin-ajax.php, que robots.txt permite expresamente) y nada más: sin credenciales ni CAPTCHA.

Uso:
  python3 -I scripts/compilacion/ro_pdf.py mes <tipo> <AAAA> <MM>              lista las ediciones de un mes
  python3 -I scripts/compilacion/ro_pdf.py buscar <tipo> <número> <AAAA-MM-DD>   localiza una edición
  python3 -I scripts/compilacion/ro_pdf.py bajar <tipo> <número> <AAAA-MM-DD> --norma <n> --descripcion "…" [--archivo ruta]
      descarga el PDF en lex-studium-interno/oficiales/ y lo anota en catalogo.json con su sha256
<tipo>: RO (Registro Oficial), S, 2S, 3S…, E (Edición Especial), EC (Edición Constitucional), EJ (Edición Jurídica).

Solo localiza documentos: que una edición exista o que su sumario nombre una norma no prueba lo que dice.
El cotejo del texto es otro paso (reformas.py) y la decisión jurídica es siempre humana.
"""
import base64, json, re, subprocess, sys, time, unicodedata, urllib.parse, urllib.request
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import comun  # noqa: E402

PORTAL = 'https://www.registroficial.gob.ec/'
AJAX = PORTAL + 'wp-admin/admin-ajax.php'
ACCION = 'get_term_post_kilur_con_imagen'
UA = 'LexStudium-verificacion (proyecto académico; https://github.com/cuentautmach-svg/lex-studium)'
LISTADOS = {'RO': '245427-2', 'S': '255776-2', 'E': '261974-2', 'EJ': '266381-2', 'EC': '267099-2'}
MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
ORD = {'': 1, 'primer': 1, 'segundo': 2, 'tercer': 3, 'cuarto': 4, 'quinto': 5, 'sexto': 6, 'septimo': 7, 'octavo': 8, 'noveno': 9, 'decimo': 10}
PAUSA = 1.0  # segundos entre peticiones al portal
GRANDE = 80 << 20  # bytes: por encima, se guarda el texto y no el PDF


def llano(s):
    return ' '.join(unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower().split())


def _http(url, datos=None, binario=False, intentos=3):
    cuerpo = urllib.parse.urlencode(datos).encode() if datos else None
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, data=cuerpo, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                b = r.read(); time.sleep(PAUSA)
                return b if binario else b.decode('utf-8', 'replace')
        except Exception as e:  # noqa: BLE001
            ultimo = e; time.sleep(3 * (i + 1))
    raise SystemExit('No se pudo leer %s: %s' % (url, ultimo))


def tipo_listado(tipo):
    t = tipo.upper().replace('.', '')
    if t in ('', 'RO'): return 'RO', 1
    m = re.fullmatch(r'(\d?)S', t)
    if m: return 'S', int(m.group(1) or 1)
    if t in LISTADOS: return t, 1
    raise SystemExit('Tipo de edición desconocido: %s' % tipo)


def arbol(tipo, refrescar=False):
    """Carpetas año/mes de un listado: {año: {mes: {year, mes, carpeta, nombre}}}, guardadas en oficiales/ro-arbol.json."""
    ruta = comun.cache() / 'ro-arbol.json'
    todo = comun.leer_json(ruta, {})
    if tipo in todo and not refrescar and str(date.today().year) in todo[tipo]: return todo[tipo]
    h = _http(PORTAL + LISTADOS[tipo] + '/')
    m = re.search(r"<ul id='tree2'>(.*?)</div>", h, re.S)
    if not m: raise SystemExit('El listado %s no trae el árbol de carpetas: el portal cambió' % LISTADOS[tipo])
    anios = {}
    for am in re.finditer(r'kilur-primer-li">\s*(\d{4})<ul>(.*?)</ul>', m.group(1), re.S):
        anios[am.group(1)] = {n: dict(year=y, mes=me, carpeta=c, nombre=n) for y, me, c, n in re.findall(
            r'data-year-id="(\d+)" data-mes-id="(\d+)" data-id-carpeta="(\d+)" data-name="([^"]+)"', am.group(2))}
    todo[tipo] = anios; comun.escribir_json(ruta, todo)
    return anios


def _tarjetas(html):
    for c in re.split(r"<div class='card__item_post_imagen'>", html)[1:]:
        t = lambda pat: (re.search(pat, c, re.S) or [None, ''])[1].strip()  # noqa: E731
        titulo = t(r"card__title_post_imagen'>([^<]*)<")
        num = re.search(r'N\D{0,3}(\d+)', t(r"card__title_numero_imagen'>([^<]*)<"))
        fechas = re.findall(r"txt_fecha_post_imagen'>\s*([^<]*?)\s*<", c)
        url = t(r"href='([^']*10_DWL_FL/[^']+)'")
        yield dict(titulo=titulo, numero=int(num.group(1)) if num else None, fecha=_fecha(fechas[0] if fechas else ''),
                   paginas=(re.search(r'(\d+)\s*P', fechas[1]) or [None, None])[1] if len(fechas) > 1 else None,
                   url=url.replace('http://', 'https://', 1), post_id=t(r"data-post-id='(\d+)'"),
                   uuid=_uuid(url))


def _fecha(s):
    m = re.search(r'(\d{1,2})\s+([a-záéíóú]+)\s+(\d{4})', s, re.I)
    if not m: return ''
    nombre = llano(m.group(2))
    if nombre not in [llano(x) for x in MESES]: return ''
    mes = [llano(x) for x in MESES].index(nombre) + 1
    return '%s-%02d-%02d' % (m.group(3), mes, int(m.group(1)))


def _uuid(url):
    try:
        b = url.rsplit('/', 1)[1]; d = json.loads(base64.b64decode(b + '=' * (-len(b) % 4)))
        return '%s/%s' % (d.get('carpeta'), d.get('uuid'))
    except Exception:  # noqa: BLE001
        return ''


def mes(tipo, anio, nmes, refrescar=False):
    """Ediciones de un tipo en un mes (con caché en oficiales/ro-meses/; el mes en curso se vuelve a consultar)."""
    lst, _ = tipo_listado(tipo)
    ruta = comun.cache() / 'ro-meses' / ('%s-%s-%02d.json' % (lst, anio, nmes))
    hoy = date.today()
    if ruta.exists() and not refrescar and (int(anio), nmes) != (hoy.year, hoy.month):
        return comun.leer_json(ruta)
    carpeta = arbol(lst).get(str(anio), {}).get(MESES[nmes - 1])
    if not carpeta: return []
    datos = dict(action=ACCION, year_id=carpeta['year'], mes_id=carpeta['mes'], name_folder=carpeta['nombre'],
                 id_carpeta=carpeta['carpeta'])
    out, pag, total = [], 1, 1
    while pag <= total and pag <= 60:
        r = json.loads(_http(AJAX, dict(datos, page=pag)))
        if not r.get('success'): break
        h = r.get('data') or ''
        out += list(_tarjetas(h))
        total = max([total] + [int(x) for x in re.findall(r'data-page="(\d+)"', h)])
        pag += 1
    comun.escribir_json(ruta, out)
    return out


def ordinal(titulo):
    t = llano(titulo)
    m = re.match(r'(\w*)\s*suplemento', t)
    return ORD.get(m.group(1), 0) if m else 1


def buscar(tipo, numero, fecha):
    lst, n = tipo_listado(tipo)
    a, m, _ = fecha.split('-')
    cand = [e for e in mes(tipo, a, int(m)) if e['numero'] == int(numero) and e['fecha'] == fecha]
    if lst == 'S': cand = [e for e in cand if ordinal(e['titulo']) == n]
    return cand


def bajar(tipo, numero, fecha, norma, descripcion, archivo=None, edicion=None):
    """Descarga una edición (la que se indica en «edicion», tal como la da mes(), o la única que halle buscar())."""
    if edicion: e = edicion
    else:
        cand = buscar(tipo, numero, fecha)
        if len(cand) != 1:
            raise SystemExit('Se esperaba una edición %s n.º %s del %s y se hallaron %d (el listado puede repetir el título: '
                             'usa «mes» y elige por páginas o uuid)' % (tipo, numero, fecha, len(cand)))
        e = cand[0]
    destino = comun.cache() / (archivo or 'ro/%s-%s-%s.pdf' % (fecha, tipo.upper().replace('.', ''), numero))
    b = _http(e['url'], binario=True)
    if not b.startswith(b'%PDF'): raise SystemExit('La descarga no es un PDF: %s' % e['url'])
    destino.parent.mkdir(parents=True, exist_ok=True); destino.write_bytes(b)
    sha = comun.sha256(destino)
    extra = {}
    if len(b) > GRANDE:
        # GitHub no admite archivos de más de 100 MB (la guardia corta en 90): se guarda el texto extraído y el sha256
        # del PDF, que se vuelve a descargar del enlace oficial cuando haga falta verlo.
        txt = destino.with_suffix('.txt')
        try:
            r = subprocess.run(['pdftotext', str(destino), str(txt)], capture_output=True).returncode   # orden de lectura, no -layout
        except FileNotFoundError:                    # sin Poppler (Windows sin WSL): pdfplumber, más lento
            import pdfplumber
            with pdfplumber.open(destino) as pdf:
                txt.write_text('\f'.join(pg.extract_text() or '' for pg in pdf.pages), encoding='utf-8')
            r = 0
        destino.unlink()
        if r != 0 or not txt.exists(): raise SystemExit('PDF de %d MB sin texto extraíble: %s' % (len(b) >> 20, e['url']))
        extra = dict(pdf_fuera_del_repositorio=True, sha256_pdf=sha, bytes_pdf=len(b),
                     nota='El PDF oficial pesa %d MB (más que el límite de GitHub): se guarda el texto que extrae pdftotext; para ver '
                          'el original se descarga del enlace oficial y se comprueba con sha256_pdf.' % (len(b) >> 20))
        destino, sha = txt, comun.sha256(txt)
    rel = destino.relative_to(comun.cache()).as_posix()
    cat_ruta = comun.cache() / 'catalogo.json'
    cat = comun.leer_json(cat_ruta)
    docs = [d for d in cat['documentos'] if d.get('archivo') != rel]
    docs.append(dict(archivo=rel, norma=norma, descripcion=descripcion, edicion=dict(tipo=e['titulo'], numero=e['numero'],
                fecha=e['fecha'], paginas=e['paginas']), url=e['url'], uuid=e['uuid'], listado=PORTAL + LISTADOS[tipo_listado(tipo)[0]] + '/',
                sha256=sha, registrado_el=date.today().isoformat(), **extra))
    cat['documentos'] = docs; comun.escribir_json(cat_ruta, cat)
    print(json.dumps(dict(archivo=rel, sha256=sha, bytes=len(b), **e), ensure_ascii=False, indent=1))
    return rel, sha, e


def main(a):
    opc = lambda k: a[a.index(k) + 1] if k in a else None  # noqa: E731
    if len(a) >= 4 and a[0] == 'mes':
        for e in mes(a[1], a[2], int(a[3]), '--refrescar' in a): print('%s  %-28s n.º %-5s %s p.  %s' % (e['fecha'], e['titulo'], e['numero'], e['paginas'], e['uuid']))
    elif len(a) >= 4 and a[0] == 'buscar':
        print(json.dumps(buscar(a[1], a[2], a[3]), ensure_ascii=False, indent=1))
    elif len(a) >= 4 and a[0] == 'bajar' and opc('--norma') and opc('--descripcion'):
        bajar(a[1], a[2], a[3], opc('--norma'), opc('--descripcion'), opc('--archivo'))
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main(sys.argv[1:])
