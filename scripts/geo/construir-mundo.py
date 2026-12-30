#!/usr/bin/env python3
"""Lex Studium · datos cartográficos del globo de la Sala internacional.

Genera assets/geo/mundo.json a partir de Natural Earth (dominio público, https://www.naturalearthdata.com/):

  - tierra, lagos y fronteras terrestres: escala 1:110 millones (ne_110m_*); la costa se dibuja con el contorno de la
    tierra, salvo los cortes artificiales del antimeridiano y del polo sur, que el dibujo omite;
  - Ecuador con las islas Galápagos: escala 1:50 millones (ne_50m_admin_0_countries, ADM0_A3 = ECU).

Uso (sin dependencias fuera de la biblioteca estándar):

  python3 scripts/geo/construir-mundo.py --ne <carpeta con los .geojson> [--salida assets/geo/mundo.json]

Los .geojson se descargan del repositorio oficial nvkelso/natural-earth-vector (carpeta geojson/). La versión y las
huellas SHA-256 de los archivos usados se anotan en assets/geo/LEEME.md.

Formato de salida: cada anillo o línea es una lista plana de enteros [lon0, lat0, dlon1, dlat1, …] en unidades de 1/q grados
(coordenadas cuantizadas y codificadas por diferencias). Todos los anillos (tierra, lagos y Ecuador) quedan orientados en
sentido antihorario vistos desde fuera de la esfera (interior a la izquierda), condición que el dibujo necesita para recortar
bien en el horizonte del globo; los huecos de la tierra pasan a la capa de lagos.
"""
import argparse
import json
import math
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]


def unitario(lon, lat):
    f, l = math.radians(lat), math.radians(lon)
    return (math.cos(f) * math.cos(l), math.cos(f) * math.sin(l), math.sin(f))


def orientacion(anillo):
    """> 0 si el anillo gira en sentido antihorario alrededor de su centro, visto desde fuera de la esfera."""
    vs = [unitario(*p) for p in anillo]
    cx, cy, cz = (sum(v[i] for v in vs) for i in range(3))
    n = math.sqrt(cx * cx + cy * cy + cz * cz) or 1
    c = (cx / n, cy / n, cz / n)
    s = 0.0
    for a, b in zip(vs, vs[1:] + vs[:1]):
        x = a[1] * b[2] - a[2] * b[1]
        y = a[2] * b[0] - a[0] * b[2]
        z = a[0] * b[1] - a[1] * b[0]
        s += x * c[0] + y * c[1] + z * c[2]
    return s


def cuantizar(puntos, q, cerrado):
    out, prev = [], None
    for lon, lat in puntos:
        p = (round(lon * q), round(lat * q))
        if p != prev:
            out.append(p)
            prev = p
    if cerrado and len(out) > 1 and out[0] == out[-1]:
        out.pop()
    return out


def codificar(puntos):
    plano, px, py = [], 0, 0
    for x, y in puntos:
        plano += [x - px, y - py]
        px, py = x, y
    return plano


def anillos(geom):
    if geom['type'] == 'Polygon':
        return [geom['coordinates']]
    if geom['type'] == 'MultiPolygon':
        return geom['coordinates']
    return []


def lineas(geom):
    if geom['type'] == 'LineString':
        return [geom['coordinates']]
    if geom['type'] == 'MultiLineString':
        return geom['coordinates']
    return []


def poligonos(features, q, estad, huecos=None):
    """Todos los anillos en sentido antihorario visto desde fuera. Los huecos (agua dentro de la tierra) no se restan:
    van a la lista «huecos» y se dibujan encima como lagos, lo que simplifica el recorte en el horizonte."""
    out = []
    for f in features:
        for poli in anillos(f['geometry']):
            for k, anillo in enumerate(poli):
                pts = cuantizar(anillo, q, True)
                if len(pts) < 3:
                    continue
                if orientacion([(x / q, y / q) for x, y in pts]) < 0:
                    pts.reverse()
                estad['vertices'] += len(pts)
                if k > 0:
                    estad['huecos'] += 1
                    if huecos is None:
                        raise ValueError('hueco inesperado')
                    huecos.append(codificar(pts))
                else:
                    out.append(codificar(pts))
    return out


def trazos(features, q, estad):
    out = []
    for f in features:
        for linea in lineas(f['geometry']):
            pts = cuantizar(linea, q, False)
            if len(pts) < 2:
                continue
            estad['vertices'] += len(pts)
            out.append(codificar(pts))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ne', required=True, help='carpeta con los .geojson de Natural Earth')
    ap.add_argument('--salida', default=str(RAIZ / 'assets/geo/mundo.json'))
    a = ap.parse_args()
    ne = Path(a.ne)
    leer = lambda n: json.loads((ne / f'{n}.geojson').read_text(encoding='utf-8'))['features']
    Q, QE = 20, 50   # 1/20° (≈ 5,5 km) para el mundo y 1/50° (≈ 2,2 km) para Ecuador
    est = {k: {'vertices': 0, 'huecos': 0} for k in ('tierra', 'lagos', 'fronteras', 'ecuador')}
    huecos_tierra = []
    ecu = [f for f in leer('ne_50m_admin_0_countries') if f['properties'].get('ADM0_A3') == 'ECU']
    assert len(ecu) == 1, 'Ecuador no aparece una sola vez en ne_50m_admin_0_countries'
    datos = {
        'fuente': 'Natural Earth (dominio público): ne_110m_land, ne_110m_lakes, '
                  'ne_110m_admin_0_boundary_lines_land y, para Ecuador con las Galápagos, ne_50m_admin_0_countries. '
                  'Véase assets/geo/LEEME.md.',
        'q': Q, 'qe': QE,
        'tierra': poligonos(leer('ne_110m_land'), Q, est['tierra'], huecos_tierra),
        'lagos': poligonos(leer('ne_110m_lakes'), Q, est['lagos']) + huecos_tierra,
        'fronteras': trazos(leer('ne_110m_admin_0_boundary_lines_land'), Q, est['fronteras']),
        'ecuador': poligonos(ecu, QE, est['ecuador']),
    }
    texto = json.dumps(datos, ensure_ascii=False, separators=(',', ':'))
    Path(a.salida).parent.mkdir(parents=True, exist_ok=True)
    Path(a.salida).write_text(texto, encoding='utf-8')
    for k, v in est.items():
        print(f'{k}: {len(datos[k])} piezas, {v["vertices"]} vértices, {v["huecos"]} huecos')
    print(f'{a.salida}: {len(texto)} bytes')


if __name__ == '__main__':
    main()
