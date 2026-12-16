/* Copia el script de cabecera (scripts/cabecera.js, desde «// --- código incrustado ---») en index.html, lector.html y
   metodologia.html como <script data-cabecera>…</script> y pone su huella SHA-256 en el script-src de la CSP de cada página.
   Uso: node scripts/cabecera.mjs              escribe las tres páginas
        node scripts/cabecera.mjs --comprobar  solo comprueba (npm run test:cabecera); sale con error si algo no coincide */
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const raiz = new URL('../', import.meta.url), comprobar = process.argv.includes('--comprobar');
const MARCA = '// --- código incrustado ---\n';
const fuente = await readFile(new URL('scripts/cabecera.js', raiz), 'utf8');
if (!fuente.includes(MARCA)) throw new Error('scripts/cabecera.js no tiene la marca del código incrustado');
const codigo = fuente.slice(fuente.indexOf(MARCA) + MARCA.length).trim();
if (codigo.includes('</script')) throw new Error('el código no puede contener </script');
const huella = `'sha256-${createHash('sha256').update(codigo, 'utf8').digest('base64')}'`;
const BLOQUE = /<script data-cabecera>[\s\S]*?<\/script>|<script src="js\/pagina\.js"><\/script>/;
let fallos = 0;
for (const pagina of ['index.html', 'lector.html', 'metodologia.html']) {
  const url = new URL(pagina, raiz), html = await readFile(url, 'utf8');
  const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/);
  if (!csp || !BLOQUE.test(html)) { console.error(`✗ ${pagina}: sin CSP o sin bloque de cabecera`); fallos++; continue; }
  const scriptSrc = csp[1].match(/script-src ([^;]*)/)[1];
  const nuevoSrc = `script-src ${scriptSrc.split(/\s+/).filter(x => !x.startsWith("'sha256-")).concat(huella).join(' ')}`;
  const nuevo = html.replace(BLOQUE, `<script data-cabecera>${codigo}</script>`)
    .replace(csp[0], csp[0].replace(`script-src ${scriptSrc}`, nuevoSrc));
  if (comprobar) {
    const ok = nuevo === html && (html.match(/<script data-cabecera>/g) || []).length === 1;
    console.log(`${ok ? '✓' : '✗'} ${pagina}: script de cabecera ${ok ? 'idéntico a scripts/cabecera.js y autorizado por su huella' : 'desactualizado: ejecuta node scripts/cabecera.mjs'}`);
    if (!ok) fallos++;
  } else if (nuevo !== html) { await writeFile(url, nuevo); console.log(`${pagina}: actualizado (${huella})`); }
  else console.log(`${pagina}: sin cambios`);
}
process.exit(fallos ? 1 : 0);
