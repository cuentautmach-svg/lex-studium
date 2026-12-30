"""Láminas «publicada / propuesta» y PDF de la comparativa visual de Lex Studium.

Uso: python3 -I scripts/medicion/laminas.py PUBLICADA PROPUESTA SALIDA FUENTES "DE LA PUBLICADA" "DE LA PROPUESTA" FECHA
  PUBLICADA, PROPUESTA: carpetas de capturas de comparativa.mjs; FUENTES: carpeta con newsreader.woff2 y archivo.woff2
  (assets/fuentes); «DE LA PUBLICADA», «DE LA PROPUESTA»: qué versión es cada una (rama y commit), para la portada.
Escribe SALIDA/NN-<nombre>.jpg y SALIDA/lex-studium-comparativa.pdf. No modifica las capturas.
Necesita Pillow con FreeType (lee las fuentes variables del sitio); no lo usa ninguna comprobación de GitHub."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

PUB, PRO, OUT, FUENTES = map(Path, sys.argv[1:5])
DE_PUB, DE_PRO, FECHA = sys.argv[5], sys.argv[6], sys.argv[7]
OUT.mkdir(parents=True, exist_ok=True)

NOCHE, TINTA, TENUE, ORO, LINEA, PAPEL = (15, 14, 12), (236, 230, 218), (167, 160, 148), (217, 183, 110), (43, 40, 36), (243, 240, 233)


def serif(t, peso=b'Regular'):
    f = ImageFont.truetype(str(FUENTES / 'newsreader.woff2'), t)
    f.set_variation_by_name(peso)
    return f


def sans(t, peso=b'Medium'):
    f = ImageFont.truetype(str(FUENTES / 'archivo.woff2'), t)
    f.set_variation_by_name(peso)
    return f


def espaciado(d, xy, texto, fuente, color, sep=0.14):
    """versalitas espaciadas, como las cejas doradas del sitio"""
    x, y = xy
    for c in texto:
        d.text((x, y), c, font=fuente, fill=color)
        x += d.textlength(c, font=fuente) + fuente.size * sep
    return x


NOMBRES = {
    'sala': 'Sala de consulta', 'catalogo': 'Catálogo jurídico', 'tratados': 'Sala internacional', 'espacio': 'Mi espacio',
    'ficha-constitucion': 'Ficha de la norma · Constitución', 'ficha-coip': 'Ficha de la norma · COIP',
    'lector-constitucion': 'Lector · Constitución', 'lector-coip': 'Lector · COIP', 'lector-original': 'Lector · documento original',
    'metodologia': 'Metodología y aviso legal', 'pagina-coip': 'Página propia de la norma · COIP', 'error': 'Norma inexistente',
}
NOTAS = {
    'pagina-coip': 'Nueva: dirección propia para compartir (WhatsApp y buscadores), con título, descripción e imagen de la norma.',
    'ficha-constitucion': 'Ficha completa: registro documental, índice, cronología, fuentes y cómo citarla.',
    'ficha-coip': 'Ficha completa del COIP: el texto del lector sigue siendo el del Registro Oficial (sin reformas), con su advertencia.',
    'catalogo': 'Catálogo con orden editorial, filtros a la vista y fichas en lista.',
    'metodologia': 'Metodología con índice lateral y tipografía editorial.',
    'lector-coip': 'El COIP abre por partes: su primer bloque se lee mientras llega el resto del texto.',
}
ORDEN = ['sala', 'catalogo', 'tratados', 'espacio', 'ficha-constitucion', 'ficha-coip', 'pagina-coip', 'lector-constitucion', 'lector-coip',
         'lector-original', 'metodologia', 'error']
DISP = {'escritorio': 'Escritorio · 1440 × 900', 'celular': 'Celular emulado · 390 × 844 a 2×'}
TEMA = {'claro': 'modo claro', 'oscuro': 'modo oscuro'}
TIPO = {'pantalla': 'primera pantalla', 'completa': 'página completa'}


def clave(n):
    nombre, disp, tema, tipo = n.rsplit('-', 3)
    return (['escritorio', 'celular'].index(disp), ORDEN.index(nombre), ['claro', 'oscuro'].index(tema), ['pantalla', 'completa'].index(tipo))


def lamina(nombre, disp, tema, tipo, a, b, parte=''):
    col = 900 if disp == 'escritorio' else 470
    alto_max = 4600 if tipo == 'completa' else 2400
    ims = [x for x in (a, b) if x is not None]
    esc = min(col / ims[0].width, alto_max / max(x.height for x in ims))
    red = [x.resize((round(x.width * esc), round(x.height * esc)), Image.LANCZOS) if x is not None else None for x in (a, b)]
    m, cab, pie = 56, 170, 40
    ancho = m * 2 + col * 2 + 48
    alto = cab + max(x.height for x in red if x is not None) + pie + 30
    hoja = Image.new('RGB', (ancho, alto), NOCHE)
    d = ImageDraw.Draw(hoja)
    espaciado(d, (m, 34), f'{DISP[disp]}  ·  {TEMA[tema]}  ·  {TIPO[tipo]}{parte}'.upper(), sans(15, b'SemiBold'), ORO)
    d.text((m, 58), NOMBRES[nombre], font=serif(46, b'Medium'), fill=TINTA)
    if NOTAS.get(nombre):
        d.text((m, 116), NOTAS[nombre], font=sans(17, b'Regular'), fill=TENUE)
    for i, (im, rot) in enumerate(zip(red, ('Publicada hoy', 'Propuesta final'))):
        x = m + i * (col + 48)
        y = cab
        espaciado(d, (x, y - 26), rot.upper() if im is not None else 'NO EXISTE EN LA VERSIÓN PUBLICADA', sans(13, b'SemiBold'), ORO if i else TENUE)
        if im is None:
            d.rectangle([x, y, x + col, y + min(600, alto - cab - pie - 40)], outline=LINEA, width=2)
            d.text((x + 28, y + 28), 'Pantalla nueva de la propuesta', font=serif(26), fill=TENUE)
            continue
        d.rectangle([x - 1, y - 1, x + im.width, y + im.height], outline=LINEA, width=1)
        hoja.paste(im, (x, y))
    d.text((m, alto - pie), f'Lex Studium · comparativa visual · {FECHA} · capturas de laboratorio en Chromium, no dispositivos físicos',
           font=sans(13, b'Regular'), fill=TENUE)
    return hoja


def portada(indice):
    w, h = 1896, 2400
    hoja = Image.new('RGB', (w, h), NOCHE)
    d = ImageDraw.Draw(hoja)
    m = 120
    espaciado(d, (m, 150), 'LEX STUDIUM · ENTREGA PARA APROBACIÓN VISUAL', sans(22, b'SemiBold'), ORO)
    d.text((m, 200), 'Comparativa visual', font=serif(120, b'Medium'), fill=TINTA)
    d.text((m, 350), 'La biblioteca publicada hoy frente a la propuesta final', font=serif(48), fill=TINTA)
    filas = [
        ('Publicada hoy', DE_PUB),
        ('Propuesta final', DE_PRO),
        ('Condiciones', 'las mismas pantallas, datos y tipografías en las dos versiones; Chromium a 1440 × 900 (escritorio) y celular emulado de 390 × 844 a 2×; modos claro y oscuro.'),
        ('Qué no son', 'capturas de dispositivos físicos ni una vista previa publicada: son de laboratorio, tomadas en este entorno.'),
        ('Contenido jurídico', 'idéntico en las dos versiones: ningún texto normativo cambia y no se publica ninguna compilación pendiente.'),
    ]
    y = 500
    for a, b in filas:
        espaciado(d, (m, y), a.upper(), sans(17, b'SemiBold'), ORO)
        lineas, linea = [], ''
        for p in b.split():
            t = (linea + ' ' + p).strip()
            if d.textlength(t, font=sans(26, b'Regular')) > w - m * 2 - 340:
                lineas.append(linea); linea = p
            else:
                linea = t
        lineas.append(linea)
        for i, l in enumerate(lineas):
            d.text((m + 340, y - 6 + i * 38), l, font=sans(26, b'Regular'), fill=TINTA)
        y += max(1, len(lineas)) * 38 + 34
    y += 30
    d.line([m, y, w - m, y], fill=LINEA, width=2)
    y += 40
    espaciado(d, (m, y), 'LÁMINAS', sans(17, b'SemiBold'), ORO)
    y += 46
    colw = (w - m * 2) // 2
    for i, t in enumerate(indice):
        cx = m + (i % 2) * colw
        cy = y + (i // 2) * 40
        d.text((cx, cy), f'{i + 2:>2}  {t}', font=sans(22, b'Regular'), fill=TINTA if i % 2 == 0 else TINTA)
    return hoja


nombres = sorted({p.stem for p in PRO.glob('*.png')} | {p.stem for p in PUB.glob('*.png')}, key=clave)
paginas, indice = [], []
for n in nombres:
    nombre, disp, tema, tipo = n.rsplit('-', 3)
    a = Image.open(PUB / f'{n}.png').convert('RGB') if (PUB / f'{n}.png').exists() else None
    b = Image.open(PRO / f'{n}.png').convert('RGB') if (PRO / f'{n}.png').exists() else None
    if b is None:
        continue
    # una página completa muy larga se parte en tramos con los mismos cortes relativos en las dos versiones
    col = 900 if disp == 'escritorio' else 470
    alto = max(x.height * col / x.width for x in (a, b) if x is not None)
    n_partes = max(1, -(-int(alto) // 4600)) if tipo == 'completa' else 1
    for k in range(n_partes):
        corta = lambda x: None if x is None else x.crop((0, x.height * k // n_partes, x.width, x.height * (k + 1) // n_partes))
        parte = f'  ·  tramo {k + 1} de {n_partes}' if n_partes > 1 else ''
        hoja = lamina(nombre, disp, tema, tipo, corta(a), corta(b), parte)
        num = len(paginas) + 2
        hoja.save(OUT / f'{num:02d}-{n}{f"-{k + 1}" if n_partes > 1 else ""}.jpg', quality=84, optimize=True)
        paginas.append(hoja)
        indice.append(f'{NOMBRES[nombre]} · {disp} · {tema} · {TIPO[tipo]}{f" ({k + 1}/{n_partes})" if n_partes > 1 else ""}')
cub = portada(indice)
cub.save(OUT / '01-portada.jpg', quality=88)
cub.save(OUT / 'lex-studium-comparativa.pdf', save_all=True, append_images=paginas, resolution=150, quality=80)
print(len(paginas) + 1, 'páginas')
