/* Lex Studium · recorridos por perfiles de usuario (laboratorio: Chromium sin interfaz con un Pixel 7 emulado; no son personas
   ni teléfonos reales). Cuenta toques y tiempos de tareas típicas y anota los obstáculos encontrados.

   node scripts/medicion/perfiles.mjs --raiz <carpeta del sitio> [--salida perfiles.json]

   Perfiles: estudiante de primer semestre, estudiante preparando un examen, abogado con prisa, docente que cita,
   celular de gama baja (CPU ×6) y conexión lenta (≈ 3G: 400 kbit/s, 400 ms de latencia). El servidor solo escucha en 127.0.0.1. */
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
const { chromium, devices } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const raiz = resolve(arg('--raiz') || '.'), salida = arg('--salida');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf' };
const srv = createServer(async (q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = normalize(join(raiz, p)); if (!f.startsWith(raiz)) { r.writeHead(403); return r.end(); }
  try { let b = await readFile(f); const t = TIPOS[extname(f)] || 'application/octet-stream', h = { 'content-type': t };
    if (/text|javascript|json|svg|manifest/.test(t) && /gzip/.test(q.headers['accept-encoding'] || '')) { b = gzipSync(b); h['content-encoding'] = 'gzip'; }
    r.writeHead(200, h); r.end(b); } catch { r.writeHead(404); r.end(); }
});
await new Promise(d => srv.listen(0, '127.0.0.1', d));
const base = `http://127.0.0.1:${srv.address().port}/`;
const nav = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const resultados = {};

async function abrir({ cpu = 1, red = null, permisos = [] } = {}) {
  const ctx = await nav.newContext({ ...devices['Pixel 7'], permissions: permisos });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const p = await ctx.newPage(); p.errores = []; p.on('pageerror', e => p.errores.push(e.message));
  const s = await ctx.newCDPSession(p);
  if (cpu > 1) await s.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  if (red) { await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', { offline: false, ...red }); }
  p.toques = 0;
  p.tocar = async sel => { const el = typeof sel === 'string' ? await p.waitForSelector(sel, { state: 'visible', timeout: 20000 }) : sel; await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); p.toques++; };
  return p;
}
const enPantalla = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; }, sel);
const visibleCerca = (p, id) => p.waitForFunction(i => { const e = document.getElementById(i); if (!e) return false; const r = e.getBoundingClientRect(); return r.top > -20 && r.top < innerHeight * .6; }, id, { timeout: 20000 }).then(() => true).catch(() => false);

/* 1. Primer semestre: entiende qué es el sitio y llega al artículo 1 de la Constitución */
{
  const p = await abrir(), obs = [], t0 = Date.now();
  await p.goto(base, { waitUntil: 'load' }); await p.waitForSelector('.hall .sp', { timeout: 20000 });
  const prim = await p.evaluate(() => { const h = document.querySelector('#inicio h1'); return { h1: h?.textContent.trim(), lema: h?.nextElementSibling?.textContent.trim().slice(0, 160) }; });
  const acceso = await enPantalla(p, '#quick [data-open=n1]');
  if (!acceso) obs.push('El acceso directo a la Constitución no está en la primera pantalla');
  await p.tocar('#quick [data-open=n1]'); await p.waitForTimeout(1200);
  const leer = await p.$('#sread:visible, #stage a[href*="lector.html?n=n1"]:visible, a[href*="lector.html?n=n1"]:visible');
  if (!leer) obs.push('Tras tocar «Constitución» no aparece un botón «Leer» visible');
  else { await p.tocar(leer); }
  await p.waitForSelector('#texto .art', { timeout: 20000 });
  const art1 = await p.evaluate(() => { const a = document.querySelector('#texto .art'); return a && a.getBoundingClientRect().top < innerHeight; });
  if (!art1) obs.push('El artículo 1 no se ve en la primera pantalla del lector');
  resultados.primer_semestre = { tarea: 'De la portada al art. 1 de la Constitución', toques: p.toques, segundos: +((Date.now() - t0) / 1000).toFixed(1), primera_pantalla: prim, art1_en_primera_pantalla: art1, obstaculos: obs, errores: p.errores };
  await p.context().close();
}

/* 2. Abogado con prisa: escribe «COIP» en el buscador de la portada y llega al art. 140 */
{
  const p = await abrir(), obs = [], t0 = Date.now();
  await p.goto(base, { waitUntil: 'load' }); await p.waitForSelector('.hall .sp', { timeout: 20000 });
  const buscador = await p.$('#q:visible');
  if (!buscador) { obs.push('El buscador de la portada no está visible en el celular; se usa el acceso directo'); await p.tocar('#quick [data-open=n3]'); }
  else { await p.tocar(buscador); await p.keyboard.type('coip'); await p.waitForTimeout(500); const s = await p.$('#sugg [data-open=n3]'); if (s) await p.tocar(s); else { obs.push('Escribir «coip» no sugiere el COIP'); await p.keyboard.press('Enter'); } }
  await p.waitForTimeout(1200);
  const leer = await p.$('#sread:visible, a[href*="lector.html?n=n3"]:visible'); if (leer) await p.tocar(leer); else obs.push('Sin botón «Leer» visible tras elegir el COIP');
  await p.waitForSelector('#texto .art', { timeout: 20000 });
  await p.tocar('#q'); await p.keyboard.type('140'); await p.keyboard.press('Enter');
  const ok = await visibleCerca(p, 'art-140'); if (!ok) obs.push('Buscar «140» no lleva al artículo 140');
  resultados.abogado = { tarea: 'De la portada al art. 140 del COIP', toques: p.toques, teclas: 'coip, 140', segundos: +((Date.now() - t0) / 1000).toFixed(1), llega: ok, obstaculos: obs, errores: p.errores };
  await p.context().close();
}

/* 3. Examen: subraya, anota y marca en la Constitución y luego lo encuentra en Mi espacio */
{
  const p = await abrir(), obs = [];
  await p.goto(base + 'lector.html?n=n1#art-76', { waitUntil: 'load' }); await p.waitForSelector('#art-76', { timeout: 20000 }); await p.waitForTimeout(600);
  await p.evaluate(() => { const n = [...document.querySelectorAll('#art-76 p[data-i]')].map(x => [...x.childNodes].find(c => c.nodeType === 3 && c.textContent.trim().length > 40)).find(Boolean); const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 30); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange')); });
  await p.waitForTimeout(800);
  const barra = await p.$('#selbar [data-c=am]');
  if (barra && await barra.isVisible()) await p.tocar(barra); else obs.push('Al seleccionar texto no aparece la barra de subrayado');
  await p.waitForTimeout(400);
  await p.tocar('#art-76 [aria-label*="Marcador"], #art-76 .bm, #art-76 button[aria-label*="marcador" i]').catch(() => obs.push('No se encontró el marcador del artículo'));
  await p.waitForTimeout(300);
  await p.tocar('#art-76 button[aria-haspopup], #art-76 button[aria-label*="Acciones" i]').catch(() => obs.push('No se encontró el menú «…» del artículo'));
  await p.tocar('[data-a=nota]').catch(() => obs.push('El menú no ofrece «Añadir una nota»'));
  await p.waitForTimeout(400);
  const ta = await p.$('textarea:visible'); if (ta) { await ta.fill('Repasar para el examen'); await p.keyboard.press('Tab'); const g = await p.$('#nd #ndok:visible');   /* el «Guardar» del cuadro, no «Guardar en favoritos» */ if (g) await p.tocar(g); } else obs.push('No se abrió el cuadro de la nota');
  await p.waitForTimeout(600);
  await p.goto(base + '#mi-espacio', { waitUntil: 'load' }); await p.waitForTimeout(1500);
  const me = await p.evaluate(() => { const t = document.querySelector('#mi-espacio, [data-vista=espacio], #espacio')?.textContent || document.body.textContent; return { nota: /Repasar para el examen/.test(t), art76: /Art(\.|ículo) 76/.test(t) }; });
  if (!me.nota) obs.push('La nota no aparece en Mi espacio');
  resultados.examen = { tarea: 'Subrayar, marcar y anotar el art. 76, y encontrarlo en Mi espacio', toques: p.toques, en_mi_espacio: me, obstaculos: obs, errores: p.errores };
  await p.context().close();
}

/* 4. Docente: copia la cita del art. 76 para sus diapositivas */
{
  const p = await abrir({ permisos: ['clipboard-read', 'clipboard-write'] }), obs = [];
  await p.goto(base + 'lector.html?n=n1#art-76', { waitUntil: 'load' }); await p.waitForSelector('#art-76', { timeout: 20000 }); await p.waitForTimeout(600);
  await p.tocar('#art-76 button[aria-haspopup], #art-76 button[aria-label*="Acciones" i]').catch(() => obs.push('No se encontró el menú «…» del artículo'));
  await p.tocar('[data-a=cita]').catch(() => obs.push('El menú no ofrece «Copiar la cita»'));
  await p.waitForTimeout(400);
  const cita = await p.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  const ok = /Constituci/.test(cita) && /art(í|\.)/i.test(cita) && /#art-76/.test(cita) && /Consultado/.test(cita);
  if (/\([^)]*\(/.test(cita)) obs.push('La cita tiene paréntesis anidados');
  if (!ok) obs.push('La cita copiada no tiene norma, artículo, enlace y fecha de consulta');
  resultados.docente = { tarea: 'Copiar la cita del art. 76', toques: p.toques, cita, completa: ok, obstaculos: obs, errores: p.errores };
  await p.context().close();
}

/* 5 y 6. Celular de gama baja y conexión lenta: tiempos hasta ver la estantería y el texto */
async function tiempos(nombre, opciones) {
  const p = await abrir(opciones), r = {};
  let t0 = Date.now(); await p.goto(base, { waitUntil: 'commit' });
  await p.waitForSelector('h1', { timeout: 60000 }); r.titulo_s = +((Date.now() - t0) / 1000).toFixed(1);
  await p.waitForSelector('.hall .sp', { timeout: 60000 }); r.estanteria_s = +((Date.now() - t0) / 1000).toFixed(1);
  r.fcp_s = +((await p.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0)) / 1000).toFixed(1);
  r.kb_portada = Math.round(await p.evaluate(() => performance.getEntriesByType('resource').reduce((a, e) => a + (e.transferSize || 0), 0) + (performance.getEntriesByType('navigation')[0]?.transferSize || 0)) / 1024);
  t0 = Date.now(); await p.tocar('#quick [data-open=n3]'); await p.waitForSelector('#stage.on, #ficha:not([hidden]), .stage.on', { timeout: 30000 }).catch(() => {}); r.abrir_libro_s = +((Date.now() - t0) / 1000).toFixed(1);
  t0 = Date.now(); await p.goto(base + 'lector.html?n=n3', { waitUntil: 'commit' }); await p.waitForSelector('#texto .art', { timeout: 90000 }); r.lector_texto_s = +((Date.now() - t0) / 1000).toFixed(1);
  r.errores = p.errores;
  resultados[nombre] = r; await p.context().close();
}
await tiempos('gama_baja_cpu6', { cpu: 6 });
await tiempos('conexion_lenta_3g', { cpu: 4, red: { latency: 400, downloadThroughput: 400 * 1024 / 8, uploadThroughput: 400 * 1024 / 8 } });

const informe = { fecha: new Date().toISOString(), raiz, nota: 'Laboratorio: Chromium sin interfaz con Pixel 7 emulado; no son personas ni teléfonos reales.', resultados };
console.log(JSON.stringify(informe, null, 1));
if (salida) await writeFile(salida, JSON.stringify(informe, null, 1));
await nav.close(); srv.close();
