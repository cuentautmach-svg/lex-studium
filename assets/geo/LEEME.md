# Datos cartográficos del globo

`mundo.json` alimenta el globo de la Sala internacional (`js/biblioteca/globo.js`). Se genera con
`scripts/geo/construir-mundo.py` y no se edita a mano.

## Procedencia

- **Natural Earth**, datos vectoriales de **dominio público** (<https://www.naturalearthdata.com/about/terms-of-use/>).
  No exige atribución; se indica por transparencia.
- Repositorio oficial: <https://github.com/nvkelso/natural-earth-vector>, rama `master`, commit
  `ca96624a56bd078437bca8184e78163e5039ad19` (archivo `VERSION`: `5.2.0-pre`), descargado el 25-XII-2026.

| Capa | Archivo de origen | SHA-256 del archivo descargado |
| --- | --- | --- |
| Tierra (1:110 M) | `geojson/ne_110m_land.geojson` | `9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9` |
| Lagos (1:110 M) | `geojson/ne_110m_lakes.geojson` | `eb02ecc86c82004fccbf979058bfabbbd6c2d07968c7844d38eb1c9152d2ffc9` |
| Fronteras terrestres (1:110 M) | `geojson/ne_110m_admin_0_boundary_lines_land.geojson` | `d42479fd79552cca4eec7f85fcdca717a790d29ff06be7676f1af0568c6d3f7c` |
| Ecuador con las Galápagos (1:50 M) | `geojson/ne_50m_admin_0_countries.geojson` (ADM0_A3 = ECU) | `3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb` |

## Tratamiento

- Coordenadas cuantizadas a 1/20° (≈ 5,5 km) para el mundo y a 1/50° (≈ 2,2 km) para Ecuador, y codificadas por
  diferencias. A la escala del globo (unos 3 a 4 píxeles por grado) la diferencia no se aprecia.
- Anillos orientados en sentido antihorario vistos desde fuera de la esfera; los huecos de la tierra pasan a la capa de lagos.
- La costa se dibuja con el contorno de la tierra, omitiendo los cortes artificiales del antimeridiano y del polo sur.
- Las fronteras son las de Natural Earth a esa escala: representación cartográfica aproximada, **sin valor jurídico** sobre
  límites o soberanía.

## Sedes y Quito

Coordenadas de la ciudad de cada sede (Nueva York, Washington, Ginebra, La Haya y Lima) y de Quito, con una precisión de
centésimas de grado, suficiente a esta escala. Están en `SEDES` y `QUITO` dentro de `js/biblioteca/globo.js`.

## Regenerar

```sh
mkdir -p /tmp/ne && cd /tmp/ne
for f in ne_110m_land ne_110m_lakes ne_110m_admin_0_boundary_lines_land ne_50m_admin_0_countries; do
  curl -sSfLO "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/$f.geojson"
done
cd - && python3 scripts/geo/construir-mundo.py --ne /tmp/ne
```
