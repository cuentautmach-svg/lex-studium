/* Copia css/base.css (desde «/* --- copiado en línea --- *\/») al principio del <style> de index.html, lector.html y
   metodologia.html, entre las marcas «/* base: css/base.css *\/» y «/* fin de la base *\/». Así las fuentes, la identidad y los
   colores del sitio tienen una sola fuente sin añadir una petición que bloquee el primer pintado.
   Uso: node scripts/estilos.mjs              escribe las tres páginas
        node scripts/estilos.mjs --comprobar  solo comprueba (npm run test:estilos); sale con error si algo no coincide */
import { readFile, writeFile } from 'node:fs/promises';
const raiz = new URL('../', import.meta.url), comprobar = process.argv.includes('--comprobar');
const MARCA = '/* --- copiado en línea --- */\n', INI = '/* base: css/base.css (copia de scripts/estilos.mjs; no editar aquí) */\n', FIN = '/* fin de la base */';
const fuente = await readFile(new URL('css/base.css', raiz), 'utf8');
if (!fuente.includes(MARCA)) throw new Error('css/base.css no tiene la marca «copiado en línea»');
const base = fuente.slice(fuente.indexOf(MARCA) + MARCA.length).trim();
if (/<\/style/i.test(base)) throw new Error('la base no puede contener </style');
const bloque = `${INI}${base}\n${FIN}`;
let fallos = 0;
for (const pagina of ['index.html', 'lector.html', 'metodologia.html']) {
  const url = new URL(pagina, raiz), html = await readFile(url, 'utf8');
  const i = html.indexOf(INI), j = html.indexOf(FIN);
  if (i < 0 || j < i || html.indexOf(INI, i + 1) >= 0) { console.error(`✗ ${pagina}: faltan las marcas de la base (o están repetidas)`); fallos++; continue; }
  const nuevo = html.slice(0, i) + bloque + html.slice(j + FIN.length);
  const primero = html.indexOf('<style>') >= 0 && html.indexOf(INI) === html.indexOf('<style>') + '<style>\n'.length;
  if (comprobar) {
    const ok = nuevo === html && primero;
    console.log(`${ok ? '✓' : '✗'} ${pagina}: base ${ok ? 'idéntica a css/base.css y al principio de su <style>' : 'desactualizada o fuera de lugar: ejecute node scripts/estilos.mjs'}`);
    if (!ok) fallos++;
  } else if (nuevo !== html) { await writeFile(url, nuevo); console.log(`${pagina}: actualizada`); }
  else console.log(`${pagina}: sin cambios`);
}
process.exit(fallos ? 1 : 0);
