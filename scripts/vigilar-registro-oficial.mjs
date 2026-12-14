/* Vigilancia del Registro Oficial (Lex Studium, fase 2).

   Lee el índice público del Registro Oficial (wp-sitemap.xml), abre las ediciones publicadas
   desde una fecha y busca en su sumario las normas del catálogo. No modifica el catálogo:
   escribe un informe para que una persona revise cada coincidencia en la edición oficial.

   Uso:
     node scripts/vigilar-registro-oficial.mjs --desde 2026-11-01
     node scripts/vigilar-registro-oficial.mjs --desde 2026-11-01 --salida docs/vigilancia/2026-12.md
     node scripts/vigilar-registro-oficial.mjs --sumarios archivo.jsonl   (reutiliza sumarios ya descargados)

   Sin dependencias: Node 18 o superior. Hace como máximo 4 peticiones a la vez.
   Detrás de un proxy HTTPS (variable HTTPS_PROXY), ejecutar con NODE_USE_ENV_PROXY=1 (Node 22 o superior). */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const RO = 'https://www.registroficial.gob.ec/';
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? a.concat([[v.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]]) : a), []));
const desde = args.desde || null;
const PARALELO = 4;

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ');
const MES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12 };
const fechaRO = s => { const m = /(\d{1,2})\s+([a-záé]{3})[a-z]*\s+(\d{4})/i.exec(s || ''); return m ? `${m[3]}-${String(MES[norm(m[2]).toLowerCase()] || 0).padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const texto = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '\n').replace(/&nbsp;/g, ' ').replace(/&#8211;|&ndash;/g, '–').replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s*\n\s*/g, ' / ').trim();

async function get(url, intentos = 3) {
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'LexStudium-verificacion (proyecto académico)' }, signal: AbortSignal.timeout(45000) });
      if (r.ok) return await r.text();
      if (r.status < 500) return '';
    } catch { /* reintento */ }
    await new Promise(r => setTimeout(r, 1500 * (i + 1)));
  }
  return '';
}

function edicion(url, html) {
  const titulo = texto((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html) || [])[1] || '');
  const fecha = fechaRO((/class="published">([^<]+)</.exec(html) || [])[1]);
  const cuerpo = /<div class="et_pb_post_content[^"]*">([\s\S]*?)<\/div>\s*<\/div>/.exec(html) || /<div class="entry-content">([\s\S]*?)<\/div>/.exec(html);
  return { url, titulo, fecha, sumario: cuerpo ? texto(cuerpo[1]) : '' };
}

/* Patrones de búsqueda por norma: los define biblioteca/verificacion.json (campo «patrones»).
   Los sumarios separan renglones con « / », así que un espacio del patrón admite también esa barra. */
const verif = JSON.parse(await readFile(resolve(root, 'biblioteca/verificacion.json'), 'utf8'));
const normas = verif.normas.filter(n => n.patrones?.length).map(n => ({ id: n.id, titulo: n.titulo, re: n.patrones.map(p => new RegExp(norm(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s/]*'))) }));
const GENERAL = [/LEY ORGANICA REFORMATORIA/, /\bDEROGA/, /CODIGO ORGANICO/, /ENMIENDA/, /INCONSTITUCIONALIDAD/];

let ediciones = [];
if (args.sumarios) {
  ediciones = (await readFile(resolve(args.sumarios), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l)).map(e => ({ ...e, titulo: e.titulo ?? e.title ?? '', fecha: e.fecha?.length === 10 ? e.fecha : fechaRO(e.date) }));
} else {
  if (!desde) { console.error('Indica --desde AAAA-MM-DD o --sumarios archivo.jsonl'); process.exit(1); }
  const indice = await get(RO + 'wp-sitemap.xml');
  const mapas = [...indice.matchAll(/<loc>([^<]*wp-sitemap-posts-post-\d+\.xml)<\/loc>/g)].map(m => m[1]);
  const urls = [];
  for (const m of mapas) for (const x of (await get(m)).matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)) if (x[2].slice(0, 10) >= desde && !/edicion-especial|edicion-juridica/.test(x[1])) urls.push(x[1]);
  console.log(`${urls.length} ediciones publicadas o actualizadas desde ${desde}`);
  let i = 0;
  await Promise.all(Array.from({ length: PARALELO }, async () => { while (i < urls.length) { const u = urls[i++]; ediciones.push(edicion(u, await get(u))); } }));
}

const hallazgos = [];
for (const e of ediciones) {
  if (desde && e.fecha && e.fecha < desde) continue;
  const s = norm(e.sumario + ' ' + e.titulo);
  const ids = normas.filter(n => n.re.some(r => r.test(s))).map(n => n.id);
  const general = GENERAL.some(r => r.test(s));
  if (ids.length || general) hallazgos.push({ ...e, ids, general });
}
hallazgos.sort((a, b) => (a.fecha < b.fecha ? 1 : -1));

const porNorma = Object.fromEntries(normas.map(n => [n.id, hallazgos.filter(h => h.ids.includes(n.id))]));
const lineas = [`# Vigilancia del Registro Oficial`, '', `Generado el ${new Date().toISOString().slice(0, 10)} · ediciones revisadas: ${ediciones.length}${desde ? ` · desde ${desde}` : ''}.`, '', 'Cada coincidencia es un indicio, no una verificación: abre la edición y confirma en su texto qué artículos reforma, deroga o declara inconstitucionales antes de cambiar el catálogo.', ''];
for (const n of normas) {
  const h = porNorma[n.id]; if (!h.length) continue;
  lineas.push(`## ${n.titulo} (${n.id})`, '');
  for (const e of h) lineas.push(`- ${e.fecha || 's. f.'} · [${e.titulo}](${e.url}) — ${e.sumario.slice(0, 220)}`);
  lineas.push('');
}
const otras = hallazgos.filter(h => !h.ids.length);
if (otras.length) { lineas.push('## Otras leyes reformatorias, derogatorias o sentencias de inconstitucionalidad', ''); for (const e of otras.slice(0, 300)) lineas.push(`- ${e.fecha || 's. f.'} · [${e.titulo}](${e.url}) — ${e.sumario.slice(0, 180)}`); lineas.push(''); }

const salida = args.salida ? resolve(root, args.salida) : null;
if (salida) { await mkdir(dirname(salida), { recursive: true }); await writeFile(salida, lineas.join('\n')); console.log('Informe:', salida); }
if (args.json) await writeFile(resolve(args.json), JSON.stringify({ desde, revisadas: ediciones.length, porNorma, otras }, null, 1));
console.log(`${hallazgos.length} ediciones con coincidencias; normas del catálogo nombradas: ${Object.values(porNorma).filter(v => v.length).length}`);
