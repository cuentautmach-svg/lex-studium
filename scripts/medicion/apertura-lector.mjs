/* Lex Studium · apertura del lector en las normas más extensas (laboratorio: Chromium sin interfaz; no son teléfonos reales)

   node scripts/medicion/apertura-lector.mjs --raiz <carpeta del sitio> [--salida apertura.json] [--veces 3]

   Para el COIP y la Constitución, en cada perfil, mide desde el inicio de la navegación (mediana de --veces cargas en frío):
   - primer_texto_s: el primer artículo está en pantalla y visible (un fotograma después de insertarse);
   - lector_listo_s: el lector completo (clase «listo»: índice, búsqueda, enlaces y anotaciones disponibles);
   - texto_pedido_s / texto_recibido_s: cuándo se pide el archivo del texto y cuándo termina de llegar;
   - kb_texto: bytes transferidos del archivo del texto.
   Perfiles: escritorio sin limitar; celular (Pixel 7) con CPU ×4 y red «4G lenta» (1,6 Mbit/s, 150 ms de latencia);
   celular con CPU ×4 y 3G (400 kbit/s, 400 ms). El servidor comprime como GitHub Pages (gzip) y solo escucha en 127.0.0.1. */
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
const { chromium, devices } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const raiz = resolve(arg('--raiz') || '.'), salida = arg('--salida'), veces = Math.max(1, +(arg('--veces') || 3));
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const comprimidos = new Map();
const srv = createServer(async (q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = normalize(join(raiz, p)); if (!f.startsWith(raiz)) { r.writeHead(403); return r.end(); }
  try { let b = await readFile(f); const t = TIPOS[extname(f)] || 'application/octet-stream', h = { 'content-type': t };
    if (/text|javascript|json|svg|manifest/.test(t) && /gzip/.test(q.headers['accept-encoding'] || '')) { b = comprimidos.get(f) || gzipSync(b); comprimidos.set(f, b); h['content-encoding'] = 'gzip'; }
    r.writeHead(200, h); r.end(b); } catch { r.writeHead(404); r.end(); }
});
await new Promise(d => srv.listen(0, '127.0.0.1', d));
const base = `http://127.0.0.1:${srv.address().port}/`;
const nav = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

const PERFILES = {
  escritorio: { contexto: { viewport: { width: 1440, height: 900 } } },
  celular_4g_lenta: { contexto: devices['Pixel 7'], cpu: 4, red: { latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 } },
  celular_3g: { contexto: devices['Pixel 7'], cpu: 4, red: { latency: 400, downloadThroughput: 400 * 1024 / 8, uploadThroughput: 400 * 1024 / 8 } }
};
const NORMAS = { coip: 'lector.html?n=n3', constitucion: 'lector.html?n=n1' };

async function una(perfil, ruta) {
  const ctx = await nav.newContext(perfil.contexto);
  await ctx.addInitScript(() => {
    const t = window.__t = {};
    const ver = () => {
      if (!t.visto) { const a = document.querySelector('#texto .art'); if (a && a.getBoundingClientRect().top < innerHeight && getComputedStyle(a).visibility === 'visible') { t.visto = 1; requestAnimationFrame(() => requestAnimationFrame(() => { t.primer = performance.now(); })); } }
      if (!t.listo && document.documentElement.classList.contains('listo')) t.listo = performance.now();
    };
    new MutationObserver(ver).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  const p = await ctx.newPage(), errores = []; p.on('pageerror', e => errores.push(e.message));
  const s = await ctx.newCDPSession(p);
  if (perfil.cpu) await s.send('Emulation.setCPUThrottlingRate', { rate: perfil.cpu });
  if (perfil.red) { await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', { offline: false, ...perfil.red }); }
  await p.goto(base + ruta, { waitUntil: 'commit' });
  await p.waitForFunction(() => window.__t.primer && window.__t.listo, null, { timeout: 120000, polling: 100 });
  const r = await p.evaluate(() => ({ primer: __t.primer, listo: __t.listo,
    ...(e => ({ kb: Math.round((e?.transferSize || 0) / 1024), pide: e?.startTime || 0, llega: e?.responseEnd || 0 }))(performance.getEntriesByType('resource').find(e => /\/(textos|compilaciones)\/.+\.json$/.test(e.name))) }));
  await ctx.close();
  return { ...r, errores };
}
const mediana = xs => { const o = [...xs].sort((a, b) => a - b); return o[Math.floor(o.length / 2)]; };
const resultados = {};
for (const [np, perfil] of Object.entries(PERFILES)) for (const [nn, ruta] of Object.entries(NORMAS)) {
  const rs = []; for (let i = 0; i < veces; i++) rs.push(await una(perfil, ruta));
  resultados[`${nn}·${np}`] = { primer_texto_s: +(mediana(rs.map(r => r.primer)) / 1000).toFixed(2), lector_listo_s: +(mediana(rs.map(r => r.listo)) / 1000).toFixed(2),
    texto_pedido_s: +(mediana(rs.map(r => r.pide)) / 1000).toFixed(2), texto_recibido_s: +(mediana(rs.map(r => r.llega)) / 1000).toFixed(2), kb_texto: rs[0].kb, cargas: veces, errores: [...new Set(rs.flatMap(r => r.errores))] };
  const x = resultados[`${nn}·${np}`];
  console.log(`${nn}·${np}: primer texto ${x.primer_texto_s} s · lector listo ${x.lector_listo_s} s · texto pedido ${x.texto_pedido_s} s, recibido ${x.texto_recibido_s} s · ${x.kb_texto} kB`);
}
const informe = { fecha: new Date().toISOString(), raiz, nota: 'Laboratorio: Chromium sin interfaz; red y CPU limitadas por emulación (no son teléfonos ni redes reales).', resultados };
if (salida) await writeFile(salida, JSON.stringify(informe, null, 1) + '\n');
await nav.close(); srv.close();
