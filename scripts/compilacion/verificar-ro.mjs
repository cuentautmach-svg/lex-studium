/* Paso 2b · Comprueba en el portal del Registro Oficial las ediciones que citan las pistas de reforma.

   Uso:  NODE_USE_ENV_PROXY=1 node scripts/compilacion/verificar-ro.mjs <norma> [--sumarios archivo.jsonl]
   Lee   lex-studium-interno/trabajo/candidatos/<norma>.json (solo las referencias estructuradas: número, tipo de edición y fecha)
   Escribe lex-studium-interno/trabajo/ro/<norma>.json

   Para cada referencia busca en el índice público (wp-sitemap.xml) las ediciones con ese número y tipo, abre su
   página y compara la fecha. Niveles (los de biblioteca/verificacion.json):
     ok   la edición existe con esa fecha y su sumario nombra la norma o una ley reformatoria de ella
     ref  la edición existe con esa fecha, pero su sumario no nombra la norma (no confirma que la reforme)
     pend no se encontró la edición con ese número, tipo y fecha
   Solo comprueba metadatos: el texto de la reforma no se publica en el portal y sigue pendiente.
   Sin dependencias. Como máximo 4 peticiones a la vez; el índice se guarda en lex-studium-interno/oficiales. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join, relative, isAbsolute } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const fuera = (v, def) => { const p = resolve((process.env[v] || def).replace(/^~/, homedir())); const r = relative(raiz, p); if (!r.startsWith('..') && !isAbsolute(r)) { console.error(`${v} está dentro del repositorio público`); process.exit(1); } return p; };
const INTERNO = fuera('LEX_INTERNO', join(raiz, '..', 'lex-studium-interno'));
const PRIV = join(INTERNO, 'trabajo'), CACHE = join(INTERNO, 'oficiales');
const RO = 'https://www.registroficial.gob.ec/';
const [norma] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const iS = process.argv.indexOf('--sumarios'), sumariosArchivo = iS > 0 ? process.argv[iS + 1] : null;
if (!/^(n\d{1,3}|t-[a-z0-9]{2,12})$/.test(norma || '')) { console.error('Uso: node scripts/compilacion/verificar-ro.mjs <norma>'); process.exit(1); }

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ');
const MES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12 };
const fechaRO = s => { const m = /(\d{1,2})\s+([a-záé]{3})[a-z]*\s+(\d{4})/i.exec(s || ''); return m ? `${m[3]}-${String(MES[norm(m[2]).toLowerCase()] || 0).padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const ENT = { aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü', laquo: '«', raquo: '»', ordm: 'º', ordf: 'ª', deg: '°' };
const entidades = s => s.replace(/&([A-Za-z]+);/g, (m, n) => ENT[n] ?? m).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n));
const texto = h => entidades(h).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '\n').replace(/&nbsp;/g, ' ').replace(/&#8211;|&ndash;/g, '–').replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&amp;/g, '&').split('\n').map(s => s.trim()).filter(Boolean).join(' / ');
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
const pagina = (url, html) => ({ url, titulo: texto((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html) || [])[1] || ''), fecha: fechaRO((/class="published">([^<]+)</.exec(html) || [])[1]),
  sumario: texto(((/<div class="et_pb_post_content[^"]*">([\s\S]*?)<\/div>\s*<\/div>/.exec(html) || /<div class="entry-content">([\s\S]*?)<\/div>/.exec(html)) || [])[1] || '') });

/* tipo de edición: '' (Registro Oficial), 'S', '2S'…, 'E.C.' (Edición Constitucional), 'E' (Edición Especial) */
const ORDS = { primer: 1, primero: 1, segundo: 2, tercer: 3, tercero: 3, cuarto: 4, quinto: 5, sexto: 6, septimo: 7, octavo: 8, noveno: 9, decimo: 10 };
function tipoDeRef(e) {
  const t = norm(e).replace(/\./g, '').trim();
  if (!t) return '';
  if (/^\d?S$/.test(t)) return t === 'S' ? 'S' : t;
  if (t === 'EC' || /CONSTITUCIONAL/.test(t)) return 'E.C.';
  if (t === 'E' || /ESPECIAL/.test(t)) return 'E';
  const m = /^(PRIMER|PRIMERO|SEGUNDO|TERCER|TERCERO|CUARTO|QUINTO|SEXTO|SEPTIMO|OCTAVO|NOVENO|DECIMO)?\s*SUPLEMENTO/.exec(t);
  if (m) { const n = m[1] ? ORDS[m[1].toLowerCase()] : 1; return n === 1 ? 'S' : `${n}S`; }
  return '?';
}
function tipoDeSlug(slug) {
  const m = /^(?:(primer|primero|segundo|tercer|tercero|cuarto|quinto|sexto|septimo|octavo|noveno|decimo)-)?(suplemento|registro-oficial|edicion-constitucional|edicion-especial)[a-z-]*?-no-(\d+)(?:-\d+)?\/?$/.exec(slug);
  if (!m) return null;
  const tipo = m[2] === 'suplemento' ? (m[1] && ORDS[m[1]] > 1 ? `${ORDS[m[1]]}S` : 'S') : m[2] === 'registro-oficial' ? '' : m[2] === 'edicion-constitucional' ? 'E.C.' : 'E';
  return { tipo, numero: m[3] };
}

const cand = JSON.parse(await readFile(join(PRIV, 'candidatos', `${norma}.json`), 'utf8'));
const verif = JSON.parse(await readFile(join(raiz, 'biblioteca/verificacion.json'), 'utf8'));
const pat = (verif.normas.find(n => n.id === norma)?.patrones || []).map(p => new RegExp(norm(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s/]*')));
const refs = new Map();
for (const p of cand.partes) for (const pi of p.pistas || []) for (const r of pi.refs) if (r.tipo === 'registro_oficial' && r.fecha) {
  const k = `${tipoDeRef(r.edicion)}|${r.numero}|${r.fecha}`;
  if (!refs.has(k)) refs.set(k, { tipo: tipoDeRef(r.edicion), numero: r.numero, fecha: r.fecha, laxo: /^suplemento$/i.test((r.edicion || '').trim()), partes: [] });
  if (!refs.get(k).partes.includes(p.id)) refs.get(k).partes.push(p.id);
}
console.log(`${norma}: ${refs.size} ediciones del Registro Oficial citadas en las pistas`);

/* índice de ediciones (en caché) */
await mkdir(CACHE, { recursive: true });
const indiceArchivo = join(CACHE, 'ro-indice.json');
let indice;
if (existsSync(indiceArchivo)) indice = JSON.parse(await readFile(indiceArchivo, 'utf8'));
else {
  const raizMapa = await get(RO + 'wp-sitemap.xml');
  const mapas = [...raizMapa.matchAll(/<loc>([^<]*wp-sitemap-posts-post-\d+\.xml)<\/loc>/g)].map(m => m[1]);
  indice = [];
  for (const m of mapas) for (const x of (await get(m)).matchAll(/<loc>([^<]+)<\/loc>/g)) { const s = tipoDeSlug(x[1].replace(RO, '')); if (s) indice.push({ url: x[1], ...s }); }
  if (!indice.length) { console.error('No se pudo leer el índice del Registro Oficial.'); process.exit(1); }
  await writeFile(indiceArchivo, JSON.stringify(indice));
}
const cacheSum = new Map();
if (sumariosArchivo) for (const l of (await readFile(resolve(sumariosArchivo), 'utf8')).split('\n').filter(Boolean)) { const e = JSON.parse(l); cacheSum.set(e.url, { url: e.url, titulo: e.titulo ?? e.title ?? '', fecha: e.fecha?.length === 10 ? e.fecha : fechaRO(e.date), sumario: e.sumario || '' }); }
const paginasArchivo = join(CACHE, 'ro-paginas.json');
const guardadas = existsSync(paginasArchivo) ? JSON.parse(await readFile(paginasArchivo, 'utf8')) : {};
for (const [u, v] of Object.entries(guardadas)) if (!cacheSum.has(u)) cacheSum.set(u, v);

const trabajo = [...refs.values()];
let i = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (i < trabajo.length) {
    const r = trabajo[i++];
    // «Registro Oficial Suplemento N» (sin ordinal) en ediciones comerciales puede ser cualquier suplemento de ese número
    const cands = indice.filter(e => e.numero === r.numero && (e.tipo === r.tipo || r.tipo === '?' || (r.laxo && /S$/.test(e.tipo))));
    r.estado = 'pend'; r.motivo = cands.length ? 'Ninguna edición con ese número y tipo tiene esa fecha.' : 'No hay ediciones con ese número y tipo en el índice del portal.';
    for (const c of cands) {
      let e = cacheSum.get(c.url);
      if (!e) { e = pagina(c.url, await get(c.url)); cacheSum.set(c.url, e); guardadas[c.url] = e; }
      e.sumario = entidades(e.sumario || '');
      if (e.fecha === r.fecha) {
        const s = norm(e.sumario);
        const nombra = pat.some(re => re.test(s));
        Object.assign(r, { url: c.url, titulo: e.titulo, tipo_hallado: c.tipo, estado: nombra ? 'ok' : 'ref',
          motivo: nombra ? 'La edición existe con esa fecha y su sumario nombra la norma.' : 'La edición existe con esa fecha; su sumario no nombra la norma.' });
        break;
      }
    }
  }
}));
await writeFile(paginasArchivo, JSON.stringify(guardadas));
const out = { norma, comprobado: new Date().toISOString().slice(0, 10), referencias: trabajo.sort((a, b) => a.fecha.localeCompare(b.fecha)) };
await mkdir(join(PRIV, 'ro'), { recursive: true });
await writeFile(join(PRIV, 'ro', `${norma}.json`), JSON.stringify(out, null, 1));
const c = trabajo.reduce((a, r) => (a[r.estado] = (a[r.estado] || 0) + 1, a), {});
console.log(`  ok ${c.ok || 0} · ref ${c.ref || 0} · pend ${c.pend || 0} → ${join(PRIV, 'ro', norma + '.json')} (privado)`);
