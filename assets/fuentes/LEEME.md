# Fuentes tipográficas del sitio

El sitio usa sus propias copias de **Archivo** y **Newsreader**. Antes se descargaban de Google Fonts. Con las copias
propias no hay peticiones a terceros, la carga no se bloquea en redes que filtran Google y el sitio sigue funcionando
aunque ese servicio cambie.

| Archivo | Familia y estilo | Ejes conservados | Origen |
| --- | --- | --- | --- |
| `archivo.woff2` | Archivo, redonda | peso 400–800, anchura 62–100 % | `ofl/archivo/Archivo[wdth,wght].ttf` (versión 2.001) |
| `newsreader.woff2` | Newsreader, redonda | peso 400–700, tamaño óptico 6–72 | `ofl/newsreader/Newsreader[opsz,wght].ttf` (versión 1.003) |
| `newsreader-italic.woff2` | Newsreader, cursiva | peso 400, tamaño óptico 6–72 | `ofl/newsreader/Newsreader-Italic[opsz,wght].ttf` (versión 1.003) |

- Repositorio de origen: <https://github.com/google/fonts>, rama `main`. El commit `ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9`
  es la punta de `main` el 25-XII-2026, día de la descarga.
- SHA-256 de los archivos descargados:
  - `Archivo[wdth,wght].ttf`: `0e094a7d3c7c4c25cf1310c4b30014f1dae9332220b1c2c88f4fa996f0b05053`
  - `Newsreader[opsz,wght].ttf`: `8a08d13f8a6c0d51be379a60af84f945f65369a67e509ee3c3bdcc421254d7c1`
  - `Newsreader-Italic[opsz,wght].ttf`: `796668611f80b64d5adf182fde3b6f29ed83b4e7cbec7b96937e84ac01364792`
- Licencia: SIL Open Font License 1.1 (`OFL-Archivo.txt`, `OFL-Newsreader.txt`). No declara nombres de fuente reservados,
  así que los subconjuntos pueden conservar el nombre.

## Cómo se generaron

Se usaron fontTools 4.62.1 y brotli 1.1.0. Primero se recortan los ejes a los valores que usa el sitio (los anchos
usados van del 66 al 80 %) y después se guardan solo los caracteres latinos y la puntuación tipográfica. Ningún texto del
sitio ni de las compilaciones usa caracteres fuera de ese conjunto (comprobado el 25-XII-2026).

```sh
pip install fonttools==4.62.1 brotli==1.1.0
fonttools varLib.instancer "Archivo[wdth,wght].ttf" wght=400:800 wdth=62:100 -o archivo-lim.ttf
fonttools varLib.instancer "Newsreader[opsz,wght].ttf" wght=400:700 -o newsreader-lim.ttf
fonttools varLib.instancer "Newsreader-Italic[opsz,wght].ttf" wght=400 -o newsreader-italic-lim.ttf
for f in archivo newsreader newsreader-italic; do
  pyftsubset $f-lim.ttf --output-file=$f.woff2 --flavor=woff2 --layout-features='*' \
    --unicodes="U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2190-2199,U+2212,U+2215,U+FEFF,U+FFFD"
done
```

Las reglas `@font-face` están al principio del `<style>` de `index.html`, `lector.html` y `metodologia.html`. Las dos
redondas se precargan. `npm run test:csp` comprueba que ninguna página vuelva a pedir fuentes a terceros.
