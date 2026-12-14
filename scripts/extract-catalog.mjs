// Genera biblioteca/catalogo.json a partir de los datos protegidos de index.html (no los modifica).
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const html = await readFile(new URL('anterior.html', root), 'utf8');
const grab = (start, end) => { const a = html.indexOf(start); const b = html.indexOf(end, a); return html.slice(a + start.length, b + end.length - 1).trim(); };
const laws = JSON.parse(grab('const laws=', '\n];') + '');
const sources = JSON.parse(grab('const lawSources =', '\n];'));
if (laws.length !== sources.length) throw new Error(`normas ${laws.length} ≠ fuentes ${sources.length}`);
const catalog = laws.map(([title, area, type, description], i) => ({ n: i + 1, title, area, type, description, ...sources[i] }));
await writeFile(new URL('biblioteca/catalogo.json', root), JSON.stringify({ origen: 'anterior.html (const laws + const lawSources)', total: catalog.length, normas: catalog }, null, 1));
console.log(`✓ ${catalog.length} normas exportadas a biblioteca/catalogo.json`);
