/* Genera assets/og/lex-studium-1200x630.jpg, la imagen que muestran WhatsApp y las redes al compartir el enlace.
   Fotografía la estantería real de la Sala (las dos bahías, a 2×) y la compone con el emblema y el nombre en
   Newsreader y Archivo, las mismas fuentes del sitio. Sin servicios externos.
   Uso:  node scripts/imagen-compartir.mjs            (necesita Playwright y Pillow: python3 -m pip install pillow)
   Después, si la imagen cambió, WhatsApp puede tardar en mostrarla: guarda en caché la vista previa de cada enlace. */
import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { iniciar } from './apoyo-pruebas.mjs';
const raiz = fileURLToPath(new URL('../', import.meta.url));
const destino = join(raiz, 'assets/og/lex-studium-1200x630.jpg'), tmp = destino.replace(/\.jpg$/, '.tmp.png');
const { base, pagina, fin } = await iniciar();
const p = await pagina({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
await p.goto(base, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
const caja = await p.evaluate(() => { const a = document.querySelector('#bayL').getBoundingClientRect(), c = document.querySelector('#bayR').getBoundingClientRect(); return { x: a.left - 14, y: a.top - 30, width: c.right - a.left + 28, height: a.height + 44 } });
const estante = (await p.screenshot({ clip: caja })).toString('base64');
const f = async n => (await readFile(join(raiz, 'assets/fuentes', n))).toString('base64');
const emblema = (await readFile(join(raiz, 'assets/marca/emblema.svg'))).toString('base64');
const html = `<!doctype html><meta charset=utf-8><style>
@font-face{font-family:N;src:url(data:font/woff2;base64,${await f('newsreader.woff2')}) format('woff2');font-weight:200 800}
@font-face{font-family:N;font-style:italic;src:url(data:font/woff2;base64,${await f('newsreader-italic.woff2')}) format('woff2');font-weight:200 800}
@font-face{font-family:A;src:url(data:font/woff2;base64,${await f('archivo.woff2')}) format('woff2');font-weight:100 900;font-stretch:62% 125%}
html,body{margin:0;width:1200px;height:630px;overflow:hidden;background:#0f0e0c}
.est{position:absolute;right:-40px;top:0;height:630px;width:760px;background:url(data:image/png;base64,${estante}) left top/auto 690px no-repeat;-webkit-mask:linear-gradient(90deg,transparent,#000 110px)}
.txt{position:absolute;left:72px;top:0;bottom:0;width:420px;display:flex;flex-direction:column;justify-content:center;color:#ece6da}
.marca{display:flex;align-items:center;gap:18px}
.marca img{width:31px;height:60px}
.marca b{font:500 58px/1 N;letter-spacing:-.02em}
hr{width:64px;border:0;border-top:1.5px solid #b8975a;margin:30px 0 26px}
.lema{font:italic 400 34px/1.15 N;color:#e3c682;margin:0}
.det{font:600 13px/1.6 A;letter-spacing:.16em;text-transform:uppercase;color:#a7a094;margin:22px 0 0}
</style><div class=est></div><div class=txt><div class=marca><img src="data:image/svg+xml;base64,${emblema}"><b>Lex Studium</b></div><hr><p class=lema>Biblioteca jurídica<br>del Ecuador</p><p class=det>Normas · Códigos · Tratados<br>Consulta gratuita</p></div>`;
const q = await pagina({ viewport: { width: 1200, height: 630 } });
await q.setContent(html); await q.evaluate(() => document.fonts.ready); await q.waitForTimeout(300);
await q.screenshot({ path: tmp, type: 'png' });
/* JPEG progresivo de calidad 84 (unos 100 kB): el PNG pesaría más de 1 MB */
execFileSync('python3', ['-I', '-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],"JPEG",quality=84,optimize=True,progressive=True)', tmp, destino]);
await unlink(tmp);
console.log('✓ ' + destino);
await fin();
