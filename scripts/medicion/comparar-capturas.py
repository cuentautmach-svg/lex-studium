"""Láminas de comparación visual antes/después a partir de dos carpetas de capturas de scripts/medicion/medir.mjs.

Uso: python3 scripts/medicion/comparar-capturas.py ANTES/capturas DESPUES/capturas SALIDA [--ancho 1600]

Para cada captura presente en las dos carpetas escribe SALIDA/<nombre>.jpg con las dos imágenes lado a lado, rotuladas,
y SALIDA/resumen.txt con el porcentaje de píxeles que cambian (diferencia por canal mayor que 24 sobre 255).
Requiere Pillow. No modifica las capturas originales."""
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont


def fuente(tam):
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf'):
        if Path(f).exists():
            return ImageFont.truetype(f, tam)
    return ImageFont.load_default()


def lamina(a, b, titulo, ancho):
    alto_max = 2200
    esc = min((ancho - 60) / 2 / a.width, alto_max / max(a.height, b.height), 1)
    a2 = a.resize((round(a.width * esc), round(a.height * esc)), Image.LANCZOS)
    b2 = b.resize((round(b.width * esc), round(b.height * esc)), Image.LANCZOS)
    cab = 64
    hoja = Image.new('RGB', (a2.width + b2.width + 60, max(a2.height, b2.height) + cab + 20), (24, 26, 32))
    d = ImageDraw.Draw(hoja)
    d.text((20, 14), titulo, fill=(236, 232, 223), font=fuente(22))
    d.text((20, cab - 22), 'ANTES', fill=(160, 164, 178), font=fuente(16))
    d.text((40 + a2.width, cab - 22), 'DESPUÉS', fill=(230, 197, 122), font=fuente(16))
    hoja.paste(a2, (20, cab))
    hoja.paste(b2, (40 + a2.width, cab))
    return hoja


def cambio(a, b):
    if a.size != b.size:
        return None
    d = ImageChops.difference(a, b).convert('L').point(lambda v: 255 if v > 24 else 0)
    return 100 * d.histogram()[255] / (a.width * a.height)


def main():
    args = [x for x in sys.argv[1:] if not x.startswith('--')]
    if len(args) != 3:
        sys.exit(__doc__)
    ancho = int(sys.argv[sys.argv.index('--ancho') + 1]) if '--ancho' in sys.argv else 1600
    antes, despues, salida = map(Path, args)
    salida.mkdir(parents=True, exist_ok=True)
    filas = []
    for f in sorted(despues.glob('*.png')):
        g = antes / f.name
        if not g.exists():
            filas.append(f'{f.name}: solo en la versión nueva')
            continue
        a, b = Image.open(g).convert('RGB'), Image.open(f).convert('RGB')
        c = cambio(a, b)
        filas.append(f'{f.name}: ' + (f'{c:.2f} % de píxeles cambian' if c is not None else f'tamaño {a.size} → {b.size}'))
        lamina(a, b, f.stem.replace('-', ' · '), ancho).save(salida / (f.stem + '.jpg'), quality=82, optimize=True)
    (salida / 'resumen.txt').write_text('\n'.join(filas) + '\n', encoding='utf-8')
    print('\n'.join(filas))


if __name__ == '__main__':
    main()
