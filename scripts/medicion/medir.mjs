/* Lex Studium · medición reproducible de una versión del sitio (laboratorio, no dispositivos reales)

   node scripts/medicion/medir.mjs --raiz <carpeta del sitio> --salida <carpeta> [--capturas] [--metricas] [--fuentes-google <carpeta>]

   - Sirve la carpeta con un servidor propio que comprime como GitHub Pages (gzip para texto) y solo escucha en 127.0.0.1.
   - --capturas: secciones principales en escritorio (1440×900) y celular (390×844, DPR 2), en claro y oscuro.
   - --metricas: carga en frío de cuatro páginas, sin limitación (escritorio) y con CPU ×4 y red «Slow 4G» (celular):
     FCP, LCP, CLS, tiempo de bloqueo (tareas largas), peticiones y bytes transferidos, memoria JS, nodos, consumo de CPU
     en reposo (y, en la Sala internacional, también entre los segundos 50 y 60) y latencia de interacciones programadas (un INP de laboratorio, no el de usuarios reales).
   - --fuentes-google: para versiones que cargan Archivo y Newsreader desde Google Fonts (sin acceso desde este entorno), sirve
     en su lugar los mismos archivos de fuentes desde la carpeta indicada mediante un Google Fonts emulado en local (véase
     más abajo; requiere openssl): pagan la misma red limitada y las mismas conexiones adicionales que en la web real, salvo
     el DNS y la distancia física hasta Google.
   Escribe metricas.json y capturas/*.png en la carpeta de salida. */
import { createServer } from 'node:http';
import { createServer as servidorTls } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';

const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const raiz = resolve(arg('--raiz') || '.'), salida = resolve(arg('--salida') || 'medicion'), fuentesGoogle = arg('--fuentes-google');
const hacerCapturas = process.argv.includes('--capturas'), hacerMetricas = process.argv.includes('--metricas');
const solo = arg('--solo');   /* --solo lector-original: mide una sola página (para investigar una cifra) */
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.pdf': 'application/pdf',
  '.webmanifest': 'application/manifest+json', '.ttf': 'font/ttf', '.pfb': 'application/octet-stream', '.bin': 'application/octet-stream' };
const COMPRIMIR = /^(text\/|application\/(json|manifest)|image\/svg)/;

const servidor = createServer(async (req, res) => {
  let ruta; try { ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (ruta.endsWith('/')) ruta += 'index.html';
  const archivo = normalize(join(raiz, ruta));
  if (archivo !== raiz && !archivo.startsWith(raiz + sep)) { res.writeHead(403); return res.end(); }
  try {
    let cuerpo = await readFile(archivo); const tipo = TIPOS[extname(archivo)] || 'application/octet-stream', cab = { 'content-type': tipo, 'cache-control': 'max-age=600' };
    if (COMPRIMIR.test(tipo) && /gzip/.test(req.headers['accept-encoding'] || '')) { cuerpo = gzipSync(cuerpo); cab['content-encoding'] = 'gzip'; }
    res.writeHead(200, cab); res.end(cuerpo);
  } catch { res.writeHead(404); res.end('404'); }
});
await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${servidor.address().port}/`;
/* hoja de Google Fonts equivalente, con los archivos locales (solo para medir versiones que dependen de Google Fonts) */
const CSS_GOOGLE = `@font-face{font-family:Archivo;src:url(https://fonts.gstatic.com/__fuentes/archivo.woff2) format("woff2");font-weight:400 800;font-stretch:62% 100%;font-display:swap}
@font-face{font-family:Newsreader;src:url(https://fonts.gstatic.com/__fuentes/newsreader.woff2) format("woff2");font-weight:400 700;font-style:normal;font-display:swap}
@font-face{font-family:Newsreader;src:url(https://fonts.gstatic.com/__fuentes/newsreader-italic.woff2) format("woff2");font-weight:400;font-style:italic;font-display:swap}`;
/* Google Fonts emulado (solo con --fuentes-google): un servidor HTTPS local responde como fonts.googleapis.com y
   fonts.gstatic.com y el navegador resuelve esos nombres a 127.0.0.1. La hoja y las fuentes viajan así por la misma red
   limitada que el resto, con sus propias conexiones, y la CSP de esas versiones (font-src https://fonts.gstatic.com) se
   cumple. No se mide la resolución DNS real ni la distancia física hasta los servidores de Google. */
let argumentos = [];
if (fuentesGoogle) {
  const dir = mkdtempSync(join(tmpdir(), 'lex-tls-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=fonts.gstatic.com',
    '-addext', 'subjectAltName=DNS:fonts.gstatic.com,DNS:fonts.googleapis.com', '-keyout', join(dir, 'clave.pem'), '-out', join(dir, 'cert.pem')], { stdio: 'ignore' });
  const tls = servidorTls({ key: await readFile(join(dir, 'clave.pem')), cert: await readFile(join(dir, 'cert.pem')) }, async (req, res) => {
    const cab = { 'access-control-allow-origin': '*', 'cache-control': 'max-age=600' };
    if ((req.headers.host || '').startsWith('fonts.googleapis.com')) { res.writeHead(200, { ...cab, 'content-type': 'text/css; charset=utf-8' }); return res.end(CSS_GOOGLE); }
    try { const cuerpo = await readFile(join(resolve(fuentesGoogle), new URL(req.url, 'https://x').pathname.split('/').pop())); res.writeHead(200, { ...cab, 'content-type': 'font/woff2' }); res.end(cuerpo); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(ok => tls.listen(0, '127.0.0.1', ok)); tls.unref();
  const pt = tls.address().port;
  argumentos = [`--host-resolver-rules=MAP fonts.googleapis.com 127.0.0.1:${pt}, MAP fonts.gstatic.com 127.0.0.1:${pt}`];
}
const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: argumentos });
async function contexto(opciones) {
  const ctx = await navegador.newContext({ ...opciones, ignoreHTTPSErrors: !!fuentesGoogle });
  if (!fuentesGoogle) await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/api\.github\.com/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  return ctx;
}
const ESCRITORIO = { viewport: { width: 1440, height: 900 } };
const CELULAR = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const esperar = ms => new Promise(ok => setTimeout(ok, ms));

/* ---------------- capturas ---------------- */
const SECCIONES = [
  ['sala', 'index.html', 1800], ['catalogo', 'index.html#catalogo', 1500], ['tratados', 'index.html#tratados', 4500],
  ['espacio', 'index.html#mi-espacio', 1500], ['ficha', 'index.html#ficha-n1', 2200], ['lector-texto', 'lector.html?n=n1', 1800],
  ['lector-original', 'lector.html?n=n1&vista=original', 3500], ['metodologia', 'metodologia.html', 1200], ['lector-error', 'lector.html?n=n999', 1200]];
async function capturas() {
  await mkdir(join(salida, 'capturas'), { recursive: true });
  const errores = [];
  for (const [disp, op] of [['escritorio', ESCRITORIO], ['celular', CELULAR]]) for (const tema of ['light', 'dark']) {
    const ctx = await contexto({ ...op, colorScheme: tema });
    for (const [nombre, ruta, ms] of SECCIONES) {
      const p = await ctx.newPage(); p.on('pageerror', e => errores.push(`${nombre} ${disp} ${tema}: ${e.message}`));
      await p.goto(base + ruta, { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready); await esperar(ms);
      await p.screenshot({ path: join(salida, 'capturas', `${nombre}-${disp}-${tema === 'light' ? 'claro' : 'oscuro'}.png`) });
      if (nombre === 'sala' && disp === 'escritorio') await p.screenshot({ path: join(salida, 'capturas', `sala-completa-${tema === 'light' ? 'claro' : 'oscuro'}.png`), fullPage: true });
      await p.close();
    }
    /* catálogo sin resultados: estado vacío */
    const p = await ctx.newPage(); await p.goto(base + 'index.html#catalogo', { waitUntil: 'load' }); await esperar(900);
    const cq = await p.$('#cq'); if (cq) { await cq.fill('zzqxw sin resultados'); await esperar(900); }
    await p.screenshot({ path: join(salida, 'capturas', `catalogo-vacio-${disp}-${tema === 'light' ? 'claro' : 'oscuro'}.png`) }); await p.close();
    await ctx.close();
  }
  return errores;
}

/* ---------------- métricas ---------------- */
const OBSERVADORES = () => {
  const m = self.__m = { lcp: 0, lcpEl: '', cls: 0, largas: [], fcp: 0, eventos: [] };
  let ventana = 0, ini = 0, ult = 0;
  new PerformanceObserver(l => { for (const e of l.getEntries()) { m.lcp = e.startTime; m.lcpEl = e.element ? (e.element.tagName + (e.element.id ? '#' + e.element.id : '') + (e.element.className && typeof e.element.className === 'string' ? '.' + e.element.className.split(' ')[0] : '')) : ''; } }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) { if (e.hadRecentInput) continue;
    if (e.startTime - ult > 1000 || e.startTime - ini > 5000) { ventana = 0; ini = e.startTime; } ventana += e.value; ult = e.startTime; m.cls = Math.max(m.cls, ventana);
    if (e.value > 0.01) (m.desplazamientos ||= []).push({ t: Math.round(e.startTime), v: +e.value.toFixed(4), de: (e.sources || []).slice(0, 3).map(f => { const n = f.node; return (n ? (n.id ? '#' + n.id : n.nodeName + (n.className && typeof n.className === 'string' ? '.' + n.className.split(' ')[0] : '')) : '?') + ` y ${Math.round(f.previousRect.y)}→${Math.round(f.currentRect.y)} alto ${Math.round(f.previousRect.height)}→${Math.round(f.currentRect.height)}`; }) }); } }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) m.largas.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') m.fcp = e.startTime; }).observe({ type: 'paint', buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.interactionId) m.eventos.push([e.name, e.interactionId, e.duration]); }).observe({ type: 'event', durationThreshold: 16, buffered: true });
};
const PAGINAS = [
  { nombre: 'sala', ruta: 'index.html', interaccion: async p => { await p.locator('[data-open="n1"]:visible').first().click(); await esperar(1200); await p.keyboard.press('Escape'); await esperar(800); await p.locator('a[href="#catalogo"]:visible').first().click(); await esperar(900); await p.fill('#cq', 'penal'); await esperar(700); } },
  { nombre: 'tratados', ruta: 'index.html#tratados', reposoLargo: true, interaccion: async p => { await p.click('#orgs [data-org="OIT"]'); await esperar(900); await p.click('#orgs [data-org="all"]'); await esperar(900); } },
  { nombre: 'lector-texto', ruta: 'lector.html?n=n1', interaccion: async p => { await p.click('[data-vista="original"]'); await esperar(2500); await p.click('[data-vista="texto"]'); await esperar(1200); } },
  { nombre: 'lector-original', ruta: 'lector.html?n=n1&vista=original', interaccion: async p => { await p.click('#pNext'); await esperar(1200); await p.click('#zMas'); await esperar(1200); } }];
async function medirPagina(pag, perfil) {
  const ctx = await contexto(perfil.op); await ctx.addInitScript(OBSERVADORES);
  const p = await ctx.newPage(), cdp = await ctx.newCDPSession(p), errores = [];
  p.on('pageerror', e => errores.push(e.message)); p.on('requestfailed', r => { if (!/github\.com/.test(r.url()) && (fuentesGoogle || !/googleapis|gstatic/.test(r.url()))) errores.push('petición fallida: ' + r.url()); });
  await cdp.send('Network.enable'); await cdp.send('Performance.enable');
  if (perfil.lento) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 }); }
  let bytes = 0, peticiones = 0; cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; peticiones++; });
  const t0 = Date.now(); await p.goto(base + pag.ruta, { waitUntil: 'load', timeout: 120000 }); const carga = Date.now() - t0;
  await esperar(perfil.lento ? 8000 : 5000);
  const tras = await p.evaluate(() => ({ ...self.__m, nodos: document.getElementsByTagName('*').length,
    fuentes_web: [...new Set([...document.fonts].filter(f => f.status === 'loaded' && /^(Archivo|Newsreader)$/.test(f.family)).map(f => f.family))] }));
  const bytesCarga = bytes, peticionesCarga = peticiones;   /* lo descargado al abrir la página, antes de interactuar */
  const metr = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  /* reposo: CPU ocupada durante 10 s sin tocar nada (solo en escritorio, sin limitación de CPU) */
  let reposo = null;
  if (!perfil.lento) { const a = metr.TaskDuration; await esperar(10000); const b = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
    reposo = { cpu_pct: +((b.TaskDuration - a) / 10 * 100).toFixed(2), fotogramas: null }; }
  /* reposo prolongado (segundos 50 a 60 tras abrir): lo que consume una pestaña olvidada abierta, con las animaciones ya en pausa */
  let reposo_largo = null;
  if (!perfil.lento && pag.reposoLargo) { await esperar(Math.max(0, 50000 - (Date.now() - t0)));
    const a = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value])).TaskDuration; await esperar(10000);
    const b = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value])).TaskDuration;
    reposo_largo = { cpu_pct: +((b - a) / 10 * 100).toFixed(2), ventana_s: [50, 60] }; }
  /* interacciones programadas */
  await p.evaluate(() => { self.__m.eventos = []; });
  try { await pag.interaccion(p); } catch (e) { errores.push('interacción: ' + e.message.split('\n')[0]); }
  await esperar(600);
  const ev = await p.evaluate(() => self.__m.eventos);
  const porInteraccion = {}; for (const [, id, d] of ev) porInteraccion[id] = Math.max(porInteraccion[id] || 0, d);
  const lat = Object.values(porInteraccion).sort((a, b) => b - a);
  const tbt = tras.largas.filter(([s]) => s >= tras.fcp).reduce((t, [, d]) => t + Math.max(0, d - 50), 0);
  const fin = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  await ctx.close();
  return { pagina: pag.nombre, perfil: perfil.nombre, carga_ms: carga, fcp_ms: Math.round(tras.fcp), lcp_ms: Math.round(tras.lcp), lcp_elemento: tras.lcpEl,
    cls: +tras.cls.toFixed(4), desplazamientos: tras.desplazamientos || [], tbt_ms: Math.round(tbt), tareas_largas: tras.largas.length, peticiones: peticionesCarga, kb_transferidos: Math.round(bytesCarga / 1024),
    kb_con_interacciones: Math.round(bytes / 1024),
    heap_mb: +(fin.JSHeapUsedSize / 1048576).toFixed(1), nodos: tras.nodos, fuentes_web: tras.fuentes_web, reposo, reposo_largo, interacciones: lat.length, inp_lab_ms: Math.round(lat[0] || 0), errores };
}
async function metricas() {
  const perfiles = [{ nombre: 'escritorio', op: ESCRITORIO, lento: false }, { nombre: 'celular-lento', op: { ...CELULAR, deviceScaleFactor: 1 }, lento: true }];
  const filas = [];
  for (const perfil of perfiles) for (const pag of PAGINAS.filter(x => !solo || x.nombre === solo)) for (let rep = 0; rep < 2; rep++) {
    const r = await medirPagina(pag, perfil); r.repeticion = rep + 1; filas.push(r);
    process.stdout.write(`${r.pagina} ${r.perfil} #${r.repeticion}: LCP ${r.lcp_ms} ms, CLS ${r.cls}, TBT ${r.tbt_ms} ms, ${r.kb_transferidos} KB, INP lab ${r.inp_lab_ms} ms, fuentes ${r.fuentes_web.join('+') || 'ninguna'}${r.reposo ? ', reposo ' + r.reposo.cpu_pct + ' %' : ''}${r.reposo_largo ? ', reposo 50-60 s ' + r.reposo_largo.cpu_pct + ' %' : ''}${r.errores.length ? ', errores: ' + r.errores.length : ''}\n`);
  }
  return filas;
}

await mkdir(salida, { recursive: true });
const informe = { fecha: new Date().toISOString(), raiz, navegador: 'Chromium ' + navegador.version(), nota: 'Laboratorio con Chromium sin interfaz; no son mediciones de dispositivos reales.' };
if (hacerCapturas) informe.errores_capturas = await capturas();
if (hacerMetricas) informe.metricas = await metricas();
await writeFile(join(salida, 'metricas.json'), JSON.stringify(informe, null, 1));
await navegador.close(); servidor.close();
console.log('Informe: ' + join(salida, 'metricas.json'));
