/* Suite de revisión de Lex Studium (Atlas).
   Levanta su propio servidor estático, abre Chromium con Playwright y guarda capturas e informe en docs/lex/.
   Navegador: CHROMIUM_PATH (opcional) y CHROMIUM_ARGS (opcional, separados por espacios). */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'docs/lex');
const shots = resolve(output, 'capturas');
const WIDTHS = [320, 360, 390, 600, 768, 1024, 1280, 1440, 1920];
const results = [];
let current = 'general';

function check(name, ok, detail = '') {
  results.push({ group: current, name, ok: Boolean(ok), detail: ok ? '' : String(detail) });
  process.stdout.write(`${ok ? '✓' : '✗'} [${current}] ${name}${ok ? '' : ' — ' + detail}\n`);
}

/* Servidor estático propio */
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(root, path));
  if (!file.startsWith(normalize(root))) { res.writeHead(403); return res.end(); }
  try { const body = await readFile(file); res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404); res.end('404'); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}/`;

function browserPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const candidates = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return candidates.find(existsSync);
}
const browser = await chromium.launch({ executablePath: browserPath(), headless: true, args: (process.env.CHROMIUM_ARGS || '').split(' ').filter(Boolean) });

const sharedTree = { truncated: false, tree: [
  { type: 'blob', path: 'materiales/Derecho Civil/guia_obligaciones.pdf', size: 248000 },
  { type: 'blob', path: 'materiales/apuntes-constitucional.docx', size: 51200 },
  { type: 'blob', path: 'materiales/identidad/newsreader.woff2', size: 58084 },
  { type: 'blob', path: 'materiales/README.md', size: 800 }
] };
const API = 'https://api.github.com/repos/cuentautmach-svg/lex-studium/git/trees/main?recursive=1';

async function newPage({ width = 1440, height = 900, theme = 'light', reducedMotion = 'no-preference', storage = null } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion });
  await context.addInitScript(([t, s]) => {
    if (!sessionStorage.getItem('lexInit')) {
      localStorage.clear();
      localStorage.setItem('lexAppearance', t);
      if (s) localStorage.setItem('lexData', s);
      sessionStorage.setItem('lexInit', '1');
    }
  }, [theme, storage]);
  await context.route(API, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sharedTree) }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.lexErrors = errors;
  await page.goto(base, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const rows = page => page.locator('#lawGrid .lex-row');
const status = page => page.locator('#libraryResultStatus').textContent();

/* Contraste WCAG medido en la página */
const contrastProbe = () => {
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = ({ r, g, b }) => [r, g, b].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const background = el => { for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > .5) return c; } return parse(getComputedStyle(document.body).backgroundColor); };
  const failures = []; let tested = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!el || seen.has(el) || !walker.currentNode.textContent.trim()) continue;
    seen.add(el);
    const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
    if (!rect.width || !rect.height || style.visibility === 'hidden' || el.closest('[hidden],.sr-only,[aria-hidden="true"]')) continue;
    if (el.closest('select') ) continue;
    const fg = parse(style.color), bg = background(el);
    if (!fg || !bg) continue;
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    const size = parseFloat(style.fontSize), bold = Number(style.fontWeight) >= 700;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    tested++;
    if (ratio < need) failures.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}`);
  }
  return { tested, failures };
};
/* Texto ≥12 px y controles ≥44 px visibles */
const sizeProbe = () => {
  const small = [], tiny = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height || el.closest('[hidden],.sr-only')) continue;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (own && parseFloat(getComputedStyle(el).fontSize) < 12) small.push(`${el.tagName}.${el.className}`);
  }
  for (const el of document.querySelectorAll('button, select, input:not(.file-input), .lex-button, label.lex-link')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height || el.closest('[hidden],.sr-only') || el.classList.contains('skip-link')) continue;
    if (r.height < 43.5 || r.width < 43.5) tiny.push(`${el.tagName}.${el.className} ${Math.round(r.width)}x${Math.round(r.height)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
  }
  return { small, tiny, overflow: document.documentElement.scrollWidth - window.innerWidth };
};

try {
  await rm(output, { recursive: true, force: true });
  await mkdir(shots, { recursive: true });

  /* ── Contenido y estructura ── */
  current = 'estructura';
  const html = await readFile(resolve(root, 'index.html'), 'utf8');
  const css = await readFile(resolve(root, 'css/lex.css'), 'utf8');
  check('simulador desactivado (SIMULATOR_ENABLED = false)', /const SIMULATOR_ENABLED = false;/.test(html));
  check('una sola hoja de estilos cargada (css/lex.css)', (html.match(/rel="stylesheet"/g) || []).length === 1 && html.includes('href="css/lex.css"'));
  check('sin bloques <style> en index.html', !/<style[\s>]/.test(html));
  check('CSS sin degradados', !/gradient\(/i.test(css));
  check('CSS sin sombras', !/box-shadow:(?!\s*none)/i.test(css) && !/text-shadow/i.test(css));
  check('CSS sin cursivas ni monoespaciadas', !/font-style:\s*italic/i.test(css) && !/monospace/i.test(css));
  check('tipografías locales con licencia OFL', ['newsreader.woff2', 'public-sans.woff2', '_OFL-newsreader.txt', '_OFL-public-sans.txt'].every(f => existsSync(resolve(root, 'materiales/identidad', f))));
  const durations = [...css.matchAll(/(\d+(?:\.\d+)?)(ms|s)\b/g)].map(m => m[2] === 's' ? Number(m[1]) * 1000 : Number(m[1]));
  check('todas las duraciones < 300 ms', durations.every(d => d < 300), durations.filter(d => d >= 300).join(','));
  check('curva cubic-bezier(.23,1,.32,1)', css.includes('cubic-bezier(.23, 1, .32, 1)'));
  check('pulsación scale(.97)', css.includes('scale(.97)'));

  /* ── Biblioteca en escritorio ── */
  current = 'biblioteca 1440';
  let page = await newPage();
  check('fuentes cargadas', await page.evaluate(() => document.fonts.check('16px "Newsreader"') && document.fonts.check('16px "Public Sans"')));
  check('41 normas, se muestran 10', (await status(page)) === '10 de 41 normas' && await rows(page).count() === 10, await status(page));
  await page.click('#lawLoadMore');
  check('"Ver más normas" añade 10', await rows(page).count() === 20);
  for (let i = 0; i < 3; i++) await page.click('#lawLoadMore');
  check('al llegar a 41 se oculta "Ver más normas"', await rows(page).count() === 41 && await page.locator('#lawLoadMore').isHidden());
  await page.fill('#lawSearch', 'codigo organico integral penal');
  check('búsqueda sin tildes encuentra el COIP', (await rows(page).count()) === 1 && (await rows(page).first().textContent()).includes('COIP'));
  await page.fill('#lawSearch', 'CONSTITUCIÓN');
  check('búsqueda con mayúsculas y tildes', (await rows(page).count()) >= 1 && (await rows(page).first().textContent()).includes('Constitución'));
  await page.fill('#lawSearch', 'zzzz');
  check('estado vacío con acción', (await status(page)) === 'Sin resultados' && await page.locator('.lex-empty button').isVisible());
  await page.click('#libraryReset');
  check('limpiar filtros vuelve a 41', (await status(page)) === '10 de 41 normas');
  await page.selectOption('#lawArea', 'Penal');
  const penal = await rows(page).locator('.lex-row-meta').allTextContents();
  check('filtro por materia', penal.length > 0 && penal.every(t => t.startsWith('Penal')), penal.join('|'));
  await page.selectOption('#lawArea', { index: 0 });
  await page.selectOption('#lawType', 'Jurisprudencia');
  const juris = await rows(page).locator('.lex-row-meta').allTextContents();
  check('filtro por tipo', juris.length === 2 && juris.every(t => t.endsWith('Jurisprudencia')), juris.join('|'));
  await page.click('#libraryReset');

  /* Ficha junto a la lista */
  await rows(page).nth(1).locator('.lex-row-open').click();
  check('la ficha se lee junto a la lista', await page.locator('#lawDetail').isVisible() && await page.locator('.lex-list').isVisible());
  check('la ficha no es un modal', (await page.locator('#lawDetail').getAttribute('role')) === null && await page.locator('[aria-modal="true"]').count() === 0);
  check('título de ficha correcto', (await page.locator('#recordTitle').textContent()) === 'Código Civil');
  check('enlace #norma-1 en la dirección', page.url().endsWith('#norma-1'));
  check('foco en el título de la ficha', await page.evaluate(() => document.activeElement.id === 'recordTitle'));
  const links = await page.locator('#lawDetail a').evaluateAll(as => as.map(a => [a.href, a.target, a.rel]));
  check('enlaces externos https, nueva pestaña y noopener', links.length === 2 && links.every(([h, t, r]) => h.startsWith('https://') && t === '_blank' && r.includes('noopener')));
  const seal = await page.locator('.lex-seal time').getAttribute('datetime');
  const review = await page.evaluate(() => lawSources[1].review);
  check('sello de revisión con la fecha real', seal === review.split('/').reverse().join('-'), `${seal} vs ${review}`);
  await page.screenshot({ path: resolve(shots, 'biblioteca-ficha-1440-claro.png') });

  /* Favoritos */
  await rows(page).nth(2).locator('.lex-row-save').click();
  check('guardar marca aria-pressed', (await rows(page).nth(2).locator('.lex-row-save').getAttribute('aria-pressed')) === 'true');
  check('favorito en localStorage', await page.evaluate(() => JSON.parse(localStorage.lexData).savedLaws.includes(laws[2][0])));
  check('contador de Mis lecturas', (await page.locator('#savedNavCount').textContent()) === '1');
  await page.click('#detailSave');
  check('guardar desde la ficha', await page.evaluate(() => JSON.parse(localStorage.lexData).savedLaws.length === 2));
  await page.click('.lex-nav button[data-section="guardadas"]');
  check('Mis lecturas muestra las guardadas', await rows(page).count() === 2 && (await page.locator('#libraryHeading').textContent()) === 'Mis lecturas');
  check('Mis lecturas marcada en la navegación', (await page.locator('.lex-nav button[data-section="guardadas"]').getAttribute('aria-current')) === 'page');
  await page.screenshot({ path: resolve(shots, 'mis-lecturas-1440-claro.png') });
  await page.reload(); await page.click('.lex-nav button[data-section="guardadas"]');
  check('favoritos persisten al recargar', await rows(page).count() === 2);
  await rows(page).nth(0).locator('.lex-row-save').click(); await rows(page).nth(0).locator('.lex-row-save').click();
  check('Mis lecturas vacía con mensaje', (await page.locator('.lex-empty h3').textContent()).includes('Aún no guardas'));

  /* Material compartido (respuesta de GitHub simulada) */
  current = 'material compartido';
  await page.click('.lex-nav button[data-section="archivos"]');
  await page.waitForSelector('.lex-doc');
  check('lista los archivos de materiales/ (excluye _ y README y fuentes)', await page.locator('.lex-doc').count() === 2);
  check('búsqueda y filtros de normas ocultos', await page.locator('#catalogToolbar').isHidden());
  const docLinks = await page.locator('.lex-doc a').evaluateAll(as => as.map(a => a.href));
  check('enlaces a GitHub Pages', docLinks.every(h => h.startsWith('https://cuentautmach-svg.github.io/lex-studium/materiales/')));
  check('enlace de subida para administración', /^https:\/\/github\.com\/cuentautmach-svg\/lex-studium\/upload\//.test(await page.locator('.lex-docs-admin a').getAttribute('href')));
  await page.fill('#lexDocsSearch', 'civil');
  check('búsqueda de archivos', await page.locator('.lex-doc').count() === 1);
  await page.screenshot({ path: resolve(shots, 'material-1440-claro.png'), fullPage: true });
  await page.context().unroute(API);
  await page.context().route(API, route => route.abort('failed'));
  await page.click('.lex-docs-tools .lex-button');
  await page.waitForSelector('.lex-docs-empty a');
  check('error de red con alternativa a GitHub', /^https:\/\/github\.com\//.test(await page.locator('.lex-docs-empty a').getAttribute('href')));
  page.lexErrors.length = 0; /* el fallo de red provocado deja un error esperado en la consola */

  /* Comunidad y Mi espacio */
  current = 'comunidad y perfil';
  await page.click('.lex-nav button[data-section="comunidad"]');
  check('Comunidad muestra Próximamente', await page.locator('#comunidad').isVisible() && (await page.locator('#comunidad').textContent()).includes('Próximamente'));
  await page.screenshot({ path: resolve(shots, 'comunidad-1440-claro.png') });
  await page.click('.lex-nav button[data-section="perfil"]');
  await page.fill('#profileName', 'Ana Prueba'); await page.fill('#institution', 'UTMACH');
  await page.click('.profile-save .lex-button');
  await page.waitForFunction(() => document.getElementById('profileSaveStatus').textContent.length > 0);
  check('perfil guardado sin alertas', (await page.locator('#profileDisplayName').textContent()) === 'Ana Prueba' && (await page.locator('#profileSaveStatus').textContent()).includes('guardado'));
  await page.reload(); await page.click('.lex-nav button[data-section="perfil"]');
  check('perfil persiste al recargar', (await page.locator('#profileDisplayName').textContent()) === 'Ana Prueba');
  await page.screenshot({ path: resolve(shots, 'mi-espacio-1440-claro.png') });

  /* Tema */
  current = 'tema';
  await page.click('#themeToggle');
  check('tema oscuro se aplica y se guarda', await page.evaluate(() => document.documentElement.dataset.theme === 'dark' && localStorage.lexAppearance === 'dark'));
  check('botón de tema con aria-pressed', (await page.locator('#themeToggle').getAttribute('aria-pressed')) === 'true');
  check('sin errores de consola', page.lexErrors.length === 0, page.lexErrors.join(' | '));
  await page.context().close();

  /* Simulador */
  current = 'simulador';
  page = await newPage({ width: 1280 });
  check('sección del simulador oculta', await page.locator('#practicar').isHidden());
  await page.goto(base + '?r=1#exam=abc'); await page.waitForTimeout(100);
  check('#exam= no abre el simulador', !page.url().includes('#exam=') && await page.locator('#standaloneExam').count() === 0);
  await page.context().close();

  /* ── Ficha a página completa (<1024) ── */
  current = 'ficha 768';
  page = await newPage({ width: 768, height: 1024 });
  check('sin ficha visible antes de abrir', await page.locator('#lawDetail').isHidden());
  await rows(page).nth(3).locator('.lex-row-open').click();
  check('la ficha ocupa la página', await page.locator('#lawDetail').isVisible() && await page.locator('.lex-list').isHidden() && await page.locator('#catalogToolbar').isHidden());
  check('botón "Volver a la lista" visible', await page.locator('.lex-back').isVisible());
  await page.screenshot({ path: resolve(shots, 'ficha-768-claro.png') });
  await page.keyboard.press('Escape');
  check('Escape vuelve a la lista con el foco en la norma', await page.locator('.lex-list').isVisible() && await page.evaluate(() => document.activeElement.dataset.lawIndex === '3'));
  await rows(page).nth(3).locator('.lex-row-open').click();
  await page.goBack(); await page.waitForTimeout(100);
  check('Atrás del navegador vuelve a la lista', await page.locator('.lex-list').isVisible() && !page.url().includes('#norma-'));
  await page.goForward(); await page.waitForTimeout(100);
  check('Adelante reabre la ficha', await page.locator('#lawDetail').isVisible() && await page.locator('.lex-list').isHidden());
  await page.click('.lex-back');
  check('"Volver a la lista" funciona', await page.locator('.lex-list').isVisible());
  await page.goto(base + '?r=2#norma-5'); await page.waitForTimeout(100);
  check('enlace directo #norma-5 abre su ficha', (await page.locator('#recordTitle').textContent()) === (await page.evaluate(() => laws[5][0])));
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(100);
  check('al ensanchar a 1280 la ficha pasa a columna', await page.locator('.lex-list').isVisible() && await page.locator('#lawDetail').isVisible());
  check('sin errores de consola', page.lexErrors.length === 0, page.lexErrors.join(' | '));
  await page.context().close();

  /* ── Teclado ── */
  current = 'teclado';
  page = await newPage({ width: 1280 });
  await page.keyboard.press('Tab');
  check('primer Tab: enlace "Ir al contenido"', await page.evaluate(() => document.activeElement.classList.contains('skip-link')));
  const focusRing = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none' || document.activeElement.classList.contains('skip-link'));
  check('foco visible', focusRing);
  await page.waitForTimeout(700); /* deja terminar la entrada inicial */
  await page.focus('#lawSearch'); await page.keyboard.type('trabajo');
  check('escribir no anima la lista', await page.evaluate(() => !document.getElementById('lawGrid').classList.contains('is-entering')));
  await page.focus('#lawGrid .lex-row-open'); await page.keyboard.press('Enter');
  check('Enter abre la ficha y mueve el foco', await page.evaluate(() => document.activeElement.id === 'recordTitle'));
  check('con teclado la ficha no se anima', await page.evaluate(() => !document.getElementById('lawDetail').classList.contains('is-entering')));
  const ring = await page.evaluate(() => { const b = document.querySelector('#lawGrid .lex-row-save'); b.focus(); return getComputedStyle(b).outlineStyle; });
  check('anillo de foco en controles', ring !== 'none', ring);
  await page.context().close();

  /* ── Movimiento ── */
  current = 'movimiento';
  page = await newPage({ width: 1280 });
  const hoverLeaks = await page.evaluate(() => {
    const leaks = [];
    const walk = (rules, guarded) => { for (const rule of rules) {
      if (rule instanceof CSSMediaRule) walk(rule.cssRules, guarded || /hover:\s*hover/.test(rule.conditionText));
      else if (rule.selectorText?.includes(':hover') && !guarded) leaks.push(rule.selectorText);
    } };
    for (const sheet of document.styleSheets) walk(sheet.cssRules, false);
    return leaks;
  });
  check('todo :hover dentro de @media (hover:hover)', hoverLeaks.length === 0, hoverLeaks.join(', '));
  await page.selectOption('#lawArea', 'Civil');
  check('las primeras filas entran con animación', await page.evaluate(() => getComputedStyle(document.querySelector('#lawGrid .lex-row')).animationName === 'lex-rise'));
  await page.context().close();
  page = await newPage({ width: 1280, reducedMotion: 'reduce' });
  await page.selectOption('#lawArea', 'Civil');
  const reduced = await page.evaluate(() => [getComputedStyle(document.querySelector('#lawGrid .lex-row')).animationName, getComputedStyle(document.querySelector('.lex-button')).transitionDuration]);
  check('prefers-reduced-motion apaga animaciones y transiciones', reduced[0] === 'none' && /^0s/.test(reduced[1]), reduced.join(' '));
  await page.context().close();

  /* ── Rendimiento ── */
  current = 'rendimiento';
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const perfPage = await context.newPage();
  let bytes = 0; const requests = [], external = [];
  perfPage.on('request', request => { if (!request.url().startsWith(base) && !request.url().startsWith('data:')) external.push(request.url()); });
  perfPage.on('response', async response => { if (response.url().startsWith(base)) { const body = await response.body().catch(() => Buffer.alloc(0)); bytes += body.length; requests.push(response.url()); } });
  await perfPage.addInitScript(() => { window.__cls = 0; new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
  await perfPage.goto(base, { waitUntil: 'networkidle' }); await perfPage.waitForTimeout(500);
  const cls = await perfPage.evaluate(() => window.__cls);
  check('CLS ≤ 0,05', cls <= 0.05, cls.toFixed(4));
  check('peso de carga < 300 KB', bytes < 300 * 1024, `${Math.round(bytes / 1024)} KB`);
  check('sin peticiones a dominios externos al cargar', external.length === 0, external.join(', '));
  const weight = { kb: Math.round(bytes / 1024), requests: requests.length, cls };
  await context.close();

  /* ── Anchos, contraste, tamaños ── */
  for (const theme of ['light', 'dark']) {
    for (const width of WIDTHS) {
      current = `${width}px ${theme === 'light' ? 'claro' : 'oscuro'}`;
      page = await newPage({ width, height: width < 720 ? 800 : 900, theme, storage: JSON.stringify({ results: [], profile: {}, savedLaws: ['Código Civil'] }) });
      const mobile = width < 720;
      check(mobile ? 'barra de pestañas inferior' : 'navegación en la barra superior', await page.evaluate(m => { const r = document.querySelector('.lex-nav').getBoundingClientRect(); return m ? r.bottom >= innerHeight - 1 && r.top > innerHeight / 2 : r.top < 64; }, mobile));
      const screens = [
        ['biblioteca', async () => {}],
        ['ficha', async () => { await rows(page).nth(1).locator('.lex-row-open').click(); }],
        ['material', async () => { await page.click('.lex-nav button[data-section="archivos"]'); await page.waitForSelector('.lex-doc'); }],
        ['comunidad', async () => { await page.click('.lex-nav button[data-section="comunidad"]'); }],
        ['mi-espacio', async () => { await page.click('.lex-nav button[data-section="perfil"]'); }]
      ];
      for (const [name, open] of screens) {
        await open(); await page.waitForTimeout(350);
        const size = await page.evaluate(sizeProbe);
        const contrast = await page.evaluate(contrastProbe);
        check(`${name}: sin desbordamiento horizontal`, size.overflow <= 0, `${size.overflow}px`);
        check(`${name}: texto ≥ 12 px`, size.small.length === 0, size.small.slice(0, 4).join(', '));
        check(`${name}: controles ≥ 44 px`, size.tiny.length === 0, size.tiny.slice(0, 4).join(', '));
        check(`${name}: contraste AA (${contrast.tested} textos)`, contrast.failures.length === 0, contrast.failures.slice(0, 4).join(', '));
        if ([390, 768, 1440].includes(width)) await page.screenshot({ path: resolve(shots, `${name}-${width}-${theme === 'light' ? 'claro' : 'oscuro'}.png`), fullPage: name !== 'ficha' || width < 1024 });
      }
      check('sin errores de consola', page.lexErrors.length === 0, page.lexErrors.join(' | '));
      await page.context().close();
    }
  }

  const passed = results.filter(r => r.ok).length;
  const report = { fecha: new Date().toISOString(), navegador: browser.version(), anchos: WIDTHS, peso: weight, total: results.length, superadas: passed, fallidas: results.filter(r => !r.ok), resultados: results };
  await writeFile(resolve(output, 'informe.json'), JSON.stringify(report, null, 2));
  console.log(`\n${passed} de ${results.length} comprobaciones superadas. Informe: docs/lex/informe.json`);
  process.exitCode = passed === results.length ? 0 : 1;
} finally {
  await browser.close();
  server.close();
}
