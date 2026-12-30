/* Comparativa visual de Lex Studium: las mismas pantallas, en las mismas condiciones, para dos versiones del sitio.
   node scripts/medicion/comparativa.mjs --raiz <carpeta del sitio> --salida <carpeta> [--fuentes-google assets/fuentes]
   (--fuentes-google, para versiones que todavía pedían las tipografías a Google Fonts, como la publicada hasta 9ac54e7)
   Las láminas y el PDF salen de scripts/medicion/laminas.py.
   Capturas de laboratorio (Chromium de Playwright, celular emulado); no son dispositivos físicos. */
import { createServer } from 'node:http';
import { createServer as servidorTls } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const raiz = resolve(arg('--raiz')), salida = resolve(arg('--salida')), fuentesGoogle = arg('--fuentes-google');
await mkdir(salida, { recursive: true });
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4' };
const srv = createServer(async (q, r) => {
  let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400); return r.end(); }
  if (p.endsWith('/')) p += 'index.html';
  const f = normalize(join(raiz, p)); if (!f.startsWith(raiz + sep)) { r.writeHead(403); return r.end(); }
  try { const b = await readFile(f); r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end('404'); }
});
await new Promise(d => srv.listen(0, '127.0.0.1', d));
const base = `http://127.0.0.1:${srv.address().port}/`;
/* versiones con Google Fonts: un Google Fonts emulado en local sirve los mismos archivos de fuentes (como scripts/medicion/medir.mjs) */
let args = [];
if (fuentesGoogle) {
  const CSS = `@font-face{font-family:Archivo;src:url(https://fonts.gstatic.com/__f/archivo.woff2) format("woff2");font-weight:400 800;font-stretch:62% 100%;font-display:swap}
@font-face{font-family:Newsreader;src:url(https://fonts.gstatic.com/__f/newsreader.woff2) format("woff2");font-weight:400 700;font-style:normal;font-display:swap}
@font-face{font-family:Newsreader;src:url(https://fonts.gstatic.com/__f/newsreader-italic.woff2) format("woff2");font-weight:400;font-style:italic;font-display:swap}`;
  const dir = mkdtempSync(join(tmpdir(), 'lex-tls-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=fonts.gstatic.com',
    '-addext', 'subjectAltName=DNS:fonts.gstatic.com,DNS:fonts.googleapis.com', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' });
  const tls = servidorTls({ key: await readFile(join(dir, 'k.pem')), cert: await readFile(join(dir, 'c.pem')) }, async (q, r) => {
    const cab = { 'access-control-allow-origin': '*' };
    if ((q.headers.host || '').startsWith('fonts.googleapis.com')) { r.writeHead(200, { ...cab, 'content-type': 'text/css' }); return r.end(CSS); }
    try { r.writeHead(200, { ...cab, 'content-type': 'font/woff2' }); r.end(await readFile(join(resolve(fuentesGoogle), new URL(q.url, 'https://x').pathname.split('/').pop()))); }
    catch { r.writeHead(404); r.end(); }
  });
  await new Promise(d => tls.listen(0, '127.0.0.1', d)); tls.unref();
  args = [`--host-resolver-rules=MAP fonts.googleapis.com 127.0.0.1:${tls.address().port}, MAP fonts.gstatic.com 127.0.0.1:${tls.address().port}`];
}
const nav = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args });
const espera = ms => new Promise(r => setTimeout(r, ms));
const ESC = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const CEL = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
/* [nombre, ruta, espera, tipos] — tipos: v (pantalla), c (página completa), f (ficha completa) */
const PANT = {
  escritorio: [['sala', 'index.html', 2400, 'vc'], ['catalogo', 'index.html#catalogo', 1600, 'vc'], ['tratados', 'index.html#tratados', 4800, 'v'],
    ['espacio', 'index.html#mi-espacio', 1600, 'v'], ['ficha-constitucion', 'index.html#ficha-n1', 2200, 'f'], ['ficha-coip', 'index.html#ficha-n3', 2200, 'f'],
    ['lector-constitucion', 'lector.html?n=n1', 2200, 'v'], ['lector-coip', 'lector.html?n=n3', 2600, 'v'], ['lector-original', 'lector.html?n=n1&vista=original', 3800, 'v'],
    ['metodologia', 'metodologia.html', 1400, 'vc'], ['pagina-coip', 'normas/coip/', 1400, 'c'], ['error', 'lector.html?n=n999', 1400, 'v']],
  celular: [['sala', 'index.html', 2400, 'vc'], ['catalogo', 'index.html#catalogo', 1600, 'v'], ['tratados', 'index.html#tratados', 4800, 'v'],
    ['ficha-constitucion', 'index.html#ficha-n1', 2200, 'f'], ['lector-coip', 'lector.html?n=n3', 2600, 'v'], ['metodologia', 'metodologia.html', 1400, 'vc'],
    ['pagina-coip', 'normas/coip/', 1400, 'c']]
};
const OSCURO = { escritorio: ['sala', 'ficha-constitucion', 'lector-coip', 'metodologia', 'pagina-coip'], celular: ['sala', 'lector-coip', 'pagina-coip'] };
const TOPE = { escritorio: 9000, celular: 7000 };
const hecho = [];
for (const [disp, op] of [['escritorio', ESC], ['celular', CEL]]) for (const tema of ['light', 'dark']) {
  const ctx = await nav.newContext({ ...op, colorScheme: tema, ignoreHTTPSErrors: !!fuentesGoogle });
  if (!fuentesGoogle) await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/api\.github\.com|githubusercontent\.com/, r => r.abort());
  for (const [nombre, ruta, ms, tipos] of PANT[disp]) {
    if (tema === 'dark' && !OSCURO[disp].includes(nombre)) continue;
    const p = await ctx.newPage(); const W = op.viewport.width, H = op.viewport.height;
    const res = await p.goto(base + ruta, { waitUntil: 'load' }).catch(() => null);
    if (!res || res.status() === 404) { await p.close(); continue; }
    await p.evaluate(() => document.fonts.ready); await espera(ms);
    const pre = `${nombre}-${disp}-${tema === 'light' ? 'claro' : 'oscuro'}`;
    if (tipos.includes('v')) { await p.screenshot({ path: join(salida, `${pre}-pantalla.png`) }); hecho.push(`${pre}-pantalla`); }
    if (tipos.includes('c')) {
      const h = await p.evaluate(() => document.documentElement.scrollHeight);
      await p.screenshot({ path: join(salida, `${pre}-completa.png`), fullPage: true, clip: { x: 0, y: 0, width: W, height: Math.min(h, TOPE[disp]) } }); hecho.push(`${pre}-completa`);
    }
    if (tipos.includes('f')) {
      const h = await p.evaluate(() => { const f = document.querySelector('#ficha'); return f && !f.hidden ? f.scrollHeight : 0; });
      if (h) { await p.setViewportSize({ width: W, height: Math.min(h, TOPE[disp]) }); await espera(900);
        await p.screenshot({ path: join(salida, `${pre}-completa.png`) }); hecho.push(`${pre}-completa`); await p.setViewportSize({ width: W, height: H }); }
    }
    await p.close();
  }
  await ctx.close();
}
await nav.close(); srv.close();
console.log(`${hecho.length} capturas en ${salida}`);
