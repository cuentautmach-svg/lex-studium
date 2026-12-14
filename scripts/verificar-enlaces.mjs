/* Comprobación de enlaces oficiales (Lex Studium, fase 2).

   Revisa los enlaces del catálogo (biblioteca/catalogo.json) y los de los tratados y fuentes
   alternativas registradas en biblioteca/verificacion.json. Clasifica cada enlace:
     ok            responde 200 en la misma dirección
     redirige      responde 200 tras una redirección (conviene actualizar la dirección)
     roto          responde 404 o 410
     bloqueado     el portal rechaza clientes automáticos (401, 403, 429): revisar a mano
     sin respuesta error de servidor, de certificado o de red: revisar a mano antes de darlo por roto

   Uso: node scripts/verificar-enlaces.mjs [--json salida.json]
   Sin dependencias: Node 18 o superior.
   Detrás de un proxy HTTPS (variable HTTPS_PROXY), ejecutar con NODE_USE_ENV_PROXY=1 (Node 22 o superior). */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const salida = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
const cat = JSON.parse(await readFile(resolve(root, 'biblioteca/catalogo.json'), 'utf8'));
let verif = { normas: [], tratados: [] };
try { verif = JSON.parse(await readFile(resolve(root, 'biblioteca/verificacion.json'), 'utf8')); } catch { /* opcional */ }

const enlaces = new Map();
const add = (url, quien) => { if (!url) return; if (!enlaces.has(url)) enlaces.set(url, []); enlaces.get(url).push(quien); };
for (const n of cat.normas) { add(n.url, `n${n.n} enlace`); add(n.pdf, `n${n.n} pdf`); }
for (const n of verif.normas || []) for (const f of n.fuentes || []) add(f.url, `${n.id} ${f.tipo || 'fuente'}`);
for (const t of verif.tratados || []) for (const f of t.fuentes || []) add(f.url, `${t.id} ${f.tipo || 'fuente'}`);

async function revisar(url) {
  try {
    const r = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 LexStudium-verificacion' }, signal: AbortSignal.timeout(45000) });
    r.body?.cancel();
    const estado = r.status === 200 ? (r.redirected ? 'redirige' : 'ok') : [404, 410].includes(r.status) ? 'roto' : [401, 403, 429].includes(r.status) ? 'bloqueado' : 'sin respuesta';
    return { url, estado, http: r.status, final: r.redirected ? r.url : '', tipo: r.headers.get('content-type') || '' };
  } catch (e) {
    return { url, estado: 'sin respuesta', http: 0, error: String(e.cause?.code || e.message).slice(0, 80) };
  }
}

const lista = [...enlaces.keys()];
const res = [];
let i = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (i < lista.length) { const u = lista[i++]; res.push({ ...(await revisar(u)), usos: enlaces.get(u) }); } }));
res.sort((a, b) => a.estado.localeCompare(b.estado) || a.url.localeCompare(b.url));
const cuenta = res.reduce((c, r) => ((c[r.estado] = (c[r.estado] || 0) + 1), c), {});
for (const r of res.filter(r => r.estado !== 'ok')) console.log(`${r.estado.padEnd(13)} ${String(r.http).padEnd(4)} ${r.usos.join(', ')} · ${r.url}${r.final ? ' → ' + r.final : ''}${r.error ? ' (' + r.error + ')' : ''}`);
console.log(`\n${res.length} enlaces:`, cuenta, `· revisados el ${new Date().toISOString().slice(0, 10)}`);
if (salida) await writeFile(resolve(salida), JSON.stringify({ fecha: new Date().toISOString().slice(0, 10), cuenta, enlaces: res }, null, 1));
