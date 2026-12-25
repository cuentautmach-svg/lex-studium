/* Auditoría automática de accesibilidad (referencia: WCAG 2.2 AA; no sustituye una revisión con lectores de pantalla):
   - contraste del texto con su fondo efectivo (1.4.3: 4,5:1, o 3:1 para texto grande). Si el fondo es una imagen, un
     degradado o un lienzo, el elemento se cuenta como «no evaluable» y no se da por bueno ni por malo;
   - tamaño de los objetivos táctiles (2.5.8: al menos 24 × 24 px, salvo enlaces dentro de un párrafo);
   - controles sin nombre accesible, imágenes sin texto alternativo, identificadores repetidos e idioma del documento.
   Uso: node scripts/medicion/accesibilidad.mjs --url http://127.0.0.1:8000/ [--salida informe.json] */
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const base = (arg('--url') || 'http://127.0.0.1:8000/').replace(/\/?$/, '/'), salida = arg('--salida');
const PAGINAS = [['sala', 'index.html'], ['catalogo', 'index.html#catalogo'], ['tratados', 'index.html#tratados'], ['espacio', 'index.html#mi-espacio'],
  ['ficha', 'index.html#ficha-n1'], ['lector', 'lector.html?n=n1'], ['lector-original', 'lector.html?n=n1&vista=original'], ['metodologia', 'metodologia.html']];
const PERFILES = [['escritorio', { viewport: { width: 1440, height: 900 } }], ['celular', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]];

function auditar() {
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const rgba = s => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const mezcla = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3]));
  const visible = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > .05; };
  /* fondo efectivo: se suben los antepasados mezclando colores semitransparentes hasta uno opaco */
  function fondo(e) {
    let capas = [];
    for (let n = e; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.backgroundImage !== 'none' || n.tagName === 'CANVAS' || n.tagName === 'IMG' || n.tagName === 'svg') return null;
      /* fondos pintados con ::before o ::after (fotografías, degradados): no se pueden evaluar desde el color */
      for (const ps of ['::before', '::after']) { const q = getComputedStyle(n, ps); if (q.content !== 'none' && q.backgroundImage !== 'none' && q.position === 'absolute') return null; }
      if (s.backdropFilter && s.backdropFilter !== 'none' && capas.length === 0) { /* vidrio: se evalúa con lo que haya debajo */ }
      const c = rgba(s.backgroundColor); if (c && c[3] > 0) { capas.push(c); if (c[3] >= .99) break; }
    }
    let r = [255, 255, 255];
    const raiz = rgba(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255, 1];
    if (!capas.length || capas[capas.length - 1][3] < .99) r = raiz[3] > 0 ? raiz.slice(0, 3) : r;
    for (let i = capas.length - 1; i >= 0; i--) r = mezcla(capas[i], r);
    return r;
  }
  const res = { contraste: [], no_evaluable: 0, evaluados: 0, objetivos: [], sin_nombre: [], img_sin_alt: [], ids_repetidos: [], lang: document.documentElement.lang };
  const vistos = new Set();
  for (const t of document.querySelectorAll('body *')) {
    /* capa de texto del PDF (transparente a propósito, para poder seleccionar) */
    if (!visible(t) || t.closest('[aria-hidden="true"],[hidden],.sr-only,.vh,.textLayer')) continue;
    const propio = [...t.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!propio) continue;
    const s = getComputedStyle(t), c = rgba(s.color); if (!c) continue;
    const r = t.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight * 3) continue;
    const bg = fondo(t); if (!bg) { res.no_evaluable++; continue; }
    const fg = c[3] < 1 ? mezcla(c, bg) : c.slice(0, 3);
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    const px = parseFloat(s.fontSize), grande = px >= 24 || (px >= 18.66 && +s.fontWeight >= 700);
    res.evaluados++;
    const min = grande ? 3 : 4.5;
    if (ratio < min) { const k = t.tagName + '.' + [...t.classList].join('.') + '|' + t.textContent.trim().slice(0, 40); if (!vistos.has(k)) { vistos.add(k); res.contraste.push({ el: t.tagName.toLowerCase() + (t.id ? '#' + t.id : '') + (t.classList.length ? '.' + [...t.classList].slice(0, 2).join('.') : ''), texto: t.textContent.trim().replace(/\s+/g, ' ').slice(0, 50), ratio: +ratio.toFixed(2), minimo: min, px }); } }
  }
  for (const e of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem],[tabindex]:not([tabindex="-1"])')) {
    if (!visible(e) || e.closest('[aria-hidden="true"],[inert]')) continue;
    const r = e.getBoundingClientRect();
    if (e.classList.contains('skip') && (r.width <= 1 || r.height <= 1)) continue; /* enlace de salto: aparece al recibir el foco */
    const enLinea = e.tagName === 'A' && getComputedStyle(e).display === 'inline' && e.closest('p,li,dd,td,small,figcaption');
    if (!enLinea && (r.width < 24 || r.height < 24)) res.objetivos.push({ el: e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : ''), texto: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) });
    const nombre = (e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || e.value || e.getAttribute('placeholder') || '').trim()
      || (e.getAttribute('aria-labelledby') || '').split(' ').map(i => document.getElementById(i)?.textContent || '').join('').trim()
      || (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)?.textContent.trim()) || e.closest('label')?.textContent.trim() || e.querySelector('img[alt]')?.alt || e.querySelector('svg title')?.textContent;
    if (!nombre) res.sin_nombre.push(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''));
  }
  for (const i of document.querySelectorAll('img')) if (visible(i) && !i.hasAttribute('alt')) res.img_sin_alt.push(i.src.slice(-60));
  const ids = {}; for (const e of document.querySelectorAll('[id]')) ids[e.id] = (ids[e.id] || 0) + 1;
  res.ids_repetidos = Object.entries(ids).filter(([, n]) => n > 1).map(([k, n]) => `${k}×${n}`);
  return res;
}

const navegador = await chromium.launch(), informe = [];
for (const [perfil, opciones] of PERFILES) for (const tema of ['light', 'dark']) {
  const ctx = await navegador.newContext({ ...opciones, colorScheme: tema, reducedMotion: 'reduce' });
  for (const [nombre, ruta] of PAGINAS) {
    const p = await ctx.newPage(); await p.goto(base + ruta, { waitUntil: 'load' }); await p.waitForTimeout(nombre.startsWith('lector') ? 2500 : 1500);
    const r = await p.evaluate(auditar); informe.push({ pagina: nombre, perfil, tema, ...r }); await p.close();
    console.log(`${nombre} · ${perfil} · ${tema === 'light' ? 'claro' : 'oscuro'}: contraste ${r.contraste.length} fallos de ${r.evaluados} (no evaluables ${r.no_evaluable}) · objetivos < 24 px ${r.objetivos.length} · sin nombre ${r.sin_nombre.length} · img sin alt ${r.img_sin_alt.length} · ids repetidos ${r.ids_repetidos.length} · lang ${r.lang}`);
  }
  await ctx.close();
}
await navegador.close();
if (salida) await writeFile(salida, JSON.stringify(informe, null, 1));
