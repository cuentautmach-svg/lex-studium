/* Genera assets/og/normas/<nombre>.jpg (1200 × 630), la imagen que muestran WhatsApp y las redes al compartir la página
   propia de una norma: su portada de Lex Studium, la signatura, la materia y el título en Newsreader sobre la noche de la
   Sala. No muestra el estado de verificación ni fechas (cambian; la imagen se guarda en caché fuera de nuestro control).
   Solo rehace las imágenes que faltan o cuyo título o portada cambiaron (assets/og/normas/indice.json guarda la huella).
   Uso:  node scripts/imagen-normas.mjs            (necesita Playwright; sin servicios externos)
         node scripts/imagen-normas.mjs --todas    las rehace todas */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { iniciar } from './apoyo-pruebas.mjs';
import * as F from '../js/nucleo/fichas.js';
import { esc } from '../js/nucleo/util.js';
import { cejaImagen, huellaImagen } from './imagen-normas-datos.mjs';

const raiz = new URL('../', import.meta.url), todas = process.argv.includes('--todas');
const json = async r => JSON.parse(await readFile(new URL(r, raiz), 'utf8'));
F.build(await json('biblioteca/catalogo.json'), await json('biblioteca/verificacion.json'));
const mapa = await json('biblioteca/enlaces.json').catch(() => { throw new Error('falta biblioteca/enlaces.json: ejecuta antes node scripts/paginas-normas.mjs'); });
let indice = {};
try { indice = await json('assets/og/normas/indice.json'); } catch { indice = {}; }
const pendientes = F.ALL.filter(d => mapa[d.id] && (todas || indice[mapa[d.id]] !== huellaImagen(d) || !existsSync(new URL(`assets/og/normas/${mapa[d.id]}.jpg`, raiz))));
if (!pendientes.length) { console.log('Imágenes de las normas al día.'); process.exit(0); }
await mkdir(new URL('assets/og/normas/', raiz), { recursive: true });

const { base, pagina, fin } = await iniciar();
const p = await pagina({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
const plantilla = d => `<!doctype html><html lang="es"><head><meta charset="utf-8"><base href="${base}">
<link rel="stylesheet" href="css/norma.css"><style>
html,body{margin:0;width:1200px;height:630px;overflow:hidden;background:#100e0c;color-scheme:dark}
.lam{position:absolute;inset:0;background:radial-gradient(60% 90% at 24% 30%,rgba(214,180,106,.22),transparent 62%),radial-gradient(50% 80% at 96% 110%,rgba(92,29,34,.45),transparent 70%)}
.fil{position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,transparent,rgba(214,180,106,.7) 20%,rgba(214,180,106,.7) 80%,transparent)}
.lib{position:absolute;left:92px;top:78px;width:318px;filter:drop-shadow(0 30px 34px rgba(0,0,0,.65)) drop-shadow(0 6px 10px rgba(0,0,0,.5))}
.lib .cvr{width:100%}
.txt{position:absolute;left:490px;right:74px;top:84px;bottom:66px;display:flex;flex-direction:column;color:#f4ecdc}
.ey{display:flex;flex-wrap:wrap;gap:0 14px;margin:0 0 26px;font:600 17px/1.4 var(--sans);letter-spacing:.17em;text-transform:uppercase;color:#d6b46a}
.ey span+span::before{content:"·";margin-right:14px;color:rgba(214,180,106,.55)}
h1{margin:0;font:500 var(--t,64px)/1.04 var(--serif);letter-spacing:-.02em;text-wrap:balance}
.ab{align-self:flex-start;margin-top:24px;padding:5px 12px 4px;border:1.5px solid rgba(244,236,220,.55);font:600 18px/1 var(--sans);letter-spacing:.14em;color:#f4ecdc}
.pie{margin-top:auto;display:flex;align-items:center;gap:16px;padding-top:24px;border-top:1px solid rgba(236,230,218,.16)}
.pie img{width:20px;height:39px}
.pie b{font:500 30px/1 var(--serif)}
.pie span{margin-left:auto;font:600 13px/1.4 var(--sans);letter-spacing:.14em;text-transform:uppercase;color:#a9a091;text-align:right}
</style></head><body><div class="lam"></div><div class="fil"></div>
<div class="lib">${F.cvr(d)}</div>
<div class="txt"><p class="ey">${cejaImagen(d).map(x => `<span>${esc(x)}</span>`).join('')}</p><h1 style="--t:${d.t.length > 70 ? 46 : d.t.length > 44 ? 54 : 64}px">${esc(d.t)}</h1>${d.ab ? `<span class="ab">${esc(d.ab)}</span>` : ''}
<div class="pie"><img src="assets/marca/emblema.svg" alt=""><b>Lex Studium</b><span>Ficha documental<br>Representación no oficial</span></div></div>
</body></html>`;
/* una página del propio servidor antes de escribir la plantilla: así las fuentes se piden desde el mismo origen (desde
   about:blank serían peticiones de otro origen y fallarían) */
await p.goto(base + 'metodologia.html', { waitUntil: 'load' });
let n = 0;
for (const d of pendientes) {
  const nombre = mapa[d.id];
  await p.setContent(plantilla(d), { waitUntil: 'load' });
  /* las fuentes del sitio se piden al usarlas: se cargan antes de fotografiar para no retratar la de respaldo */
  await p.evaluate(() => Promise.all(['500 64px Newsreader', '600 17px Archivo', '600 12px Archivo'].map(f => document.fonts.load(f))).then(() => document.fonts.ready));
  if (!(await p.evaluate(() => document.fonts.check('500 64px Newsreader') && document.fonts.check('600 17px Archivo')))) throw new Error('no se cargaron las fuentes del sitio');
  /* el título nunca se corta: si no cabe, se reduce hasta que quepa */
  await p.evaluate(() => { const h = document.querySelector('h1'), t = document.querySelector('.txt'); let s = parseFloat(getComputedStyle(h).fontSize); while (t.scrollHeight > t.clientHeight + 1 && s > 34) { s -= 2; h.style.setProperty('--t', s + 'px'); } });
  await p.screenshot({ path: new URL(`assets/og/normas/${nombre}.jpg`, raiz).pathname, type: 'jpeg', quality: 82 });
  indice[nombre] = huellaImagen(d); n++;
}
const orden = Object.fromEntries(Object.entries(indice).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(new URL('assets/og/normas/indice.json', raiz), JSON.stringify(orden, null, 1) + '\n');
console.log(`✓ ${n} imágenes en assets/og/normas/`);
await fin();
