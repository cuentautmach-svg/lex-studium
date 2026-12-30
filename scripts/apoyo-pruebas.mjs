/* Apoyo común de las pruebas con navegador (test:bloqueos, test:vistas): servidor estático propio o el sitio publicado
   (LEX_URL=https://…), el Chromium de Playwright (o CHROMIUM_PATH) y un registro de comprobaciones ✓/✗. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
/* Playwright del proyecto (npm ci) o, si no está, el instalado de forma global (NODE_PATH) */
const { chromium, devices } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
export { devices };

const root = fileURLToPath(new URL('../', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.webmanifest': 'application/manifest+json' };

export async function iniciar() {
  const server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(normalize(root))) { res.writeHead(403); return res.end(); }
    /* con huella (ETag), como GitHub Pages: el lector la compara para saber si su copia guardada sigue al día; en una
       petición HEAD, Node envía las cabeceras sin el cuerpo */
    try { const body = await readFile(file); res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', etag: `"${createHash('sha1').update(body).digest('hex').slice(0, 16)}"` }); res.end(body); }
    catch { res.writeHead(404); res.end('404'); }
  });
  if (!process.env.LEX_URL) await new Promise(done => server.listen(0, '127.0.0.1', done));
  const base = process.env.LEX_URL ? process.env.LEX_URL.replace(/\/?$/, '/') : `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

  let fallos = 0, nombreGrupo = '';
  const grupo = g => { nombreGrupo = g; };
  function check(nombre, ok, detalle = '') {
    if (!ok) fallos++;
    process.stdout.write(`${ok ? '✓' : '✗'} [${nombreGrupo}] ${nombre}${ok ? '' : ' — ' + JSON.stringify(detalle)}\n`);
  }
  async function pagina(opciones, init) {
    const ctx = await browser.newContext(opciones);
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    if (init) await ctx.addInitScript(init);
    const p = await ctx.newPage();
    p.tactil = !!opciones.hasTouch;
    p.errores = [];
    p.on('pageerror', e => p.errores.push(e.message));
    return p;
  }
  /* toque (celular) o clic (escritorio) en el centro del elemento. Solo se desplaza si no está entero a la vista: con los botones
     de las barras fijas, desplazar movería la página antes del toque (y cambiaría lo que se quiere comprobar) */
  async function pulsar(p, el) {
    if (typeof el === 'string') el = await p.$(el);
    let b = await el.boundingBox();
    const vp = p.viewportSize();
    if (!b || b.y < 0 || b.x < 0 || b.y + b.height > vp.height || b.x + b.width > vp.width) { await el.scrollIntoViewIfNeeded(); b = await el.boundingBox(); }
    if (p.tactil) await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    else await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  }
  async function fin() {
    await browser.close();
    if (server.listening) server.close();
    console.log(fallos ? `\n${fallos} comprobaciones fallidas` : '\nTodas las comprobaciones pasaron');
    process.exit(fallos ? 1 : 0);
  }
  return { base, browser, check, grupo, pagina, pulsar, fin };
}
