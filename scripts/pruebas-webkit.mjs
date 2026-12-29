/* Pruebas en WebKit (el motor de Safari y del iPhone) con WebKitGTK por WebDriver W3C, sin dependencias de npm.
   Requiere, solo en un equipo o contenedor Linux de pruebas: apt-get install webkit2gtk-driver xvfb
   (Playwright no puede descargar su WebKit en este entorno). No sustituye a un iPhone real: WebKitGTK comparte el motor de
   maquetación con Safari, no su capa de sistema ni su pantalla.
   Uso: node scripts/pruebas-webkit.mjs [--capturas <carpeta>] */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { existsSync } from 'node:fs';
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const raiz = resolve(new URL('..', import.meta.url).pathname), capturas = arg('--capturas');
const MINI = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser';
if (!existsSync(MINI)) { console.log('WebKitGTK no está instalado (apt-get install webkit2gtk-driver xvfb): prueba omitida.'); process.exit(0); }
if (capturas) await mkdir(capturas, { recursive: true });
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf', '.mjs': 'text/javascript' };
const srv = createServer(async (q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; const f = normalize(join(raiz, p)); if (!f.startsWith(raiz)) { r.writeHead(403); return r.end(); } try { const b = await readFile(f); r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream' }); r.end(b) } catch { r.writeHead(404); r.end() } });
await new Promise(d => srv.listen(0, '127.0.0.1', d));
const base = `http://127.0.0.1:${srv.address().port}/`, puerto = 4400 + Math.floor(Math.random() * 500), pantalla = ':' + (90 + Math.floor(Math.random() * 9));
const xvfb = spawn('Xvfb', [pantalla, '-screen', '0', '1440x1000x24'], { stdio: 'ignore' });
const drv = spawn('WebKitWebDriver', [`--port=${puerto}`, '--host=127.0.0.1'], { stdio: 'ignore', env: { ...process.env, DISPLAY: pantalla } });
const espera = ms => new Promise(r => setTimeout(r, ms));
await espera(1500);
const pedir = async (m, ruta, cuerpo) => { const r = await fetch(`http://127.0.0.1:${puerto}${ruta}`, { method: m, headers: { 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined }); const j = await r.json(); if (j.value && j.value.error && j.value.message !== undefined && r.status >= 400) throw new Error(j.value.error + ': ' + j.value.message); return j.value; };
let fallos = 0, sid;
const check = (nombre, ok, info) => { console.log(`${ok ? '✓' : '✗'} [webkit] ${nombre}${ok ? '' : ' → ' + JSON.stringify(info)}`); if (!ok) fallos++; };
try {
  const s = await pedir('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: MINI, args: ['--automation'] } } } });
  sid = s.sessionId; console.log(`Navegador: ${s.capabilities.browserName} ${s.capabilities.browserVersion} (WebKitGTK)`);
  const S = `/session/${sid}`;
  await pedir('POST', S + '/window/rect', { width: 1366, height: 900, x: 0, y: 0 }).catch(() => {});
  const js = (code) => pedir('POST', S + '/execute/sync', { script: code, args: [] });
  const ir = async (u, ms = 3500) => { await pedir('POST', S + '/url', { url: base + u }); await espera(ms); };
  const foto = async n => { if (!capturas) return; const b64 = await pedir('GET', S + '/screenshot'); await writeFile(join(capturas, n + '.png'), Buffer.from(b64, 'base64')); };

  await ir('');
  const sala = await js(`return { lomos: document.querySelectorAll('#inicio .sp').length, cortados: [...document.querySelectorAll('#inicio .sp .tt')].filter(t=>t.scrollWidth>t.clientWidth+1||t.scrollHeight>t.clientHeight+1).length, fuentes: [...document.fonts].some(f=>f.family==='Newsreader'&&f.status==='loaded') }`);
  check('la Sala construye la estantería con las fuentes propias', sala.lomos > 30 && sala.fuentes, sala);
  check('ningún título de lomo desborda', sala.cortados === 0, sala);
  await foto('webkit-sala');
  await ir('#tratados', 6000);
  const globo = await js(`const c=document.querySelector('#tratados canvas, canvas'); if(!c) return {canvas:false}; const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=0;i<d.length;i+=4*97) if(d[i+3]>0) n++; return {canvas:true, pintado:n}`);
  check('el globo se dibuja', globo.canvas && globo.pintado > 100, globo);
  await foto('webkit-tratados');
  await ir('lector.html?n=n1', 4000);
  const lec = await js(`return { arts: document.querySelectorAll('#texto .art').length, aviso: !document.querySelector('#aviso').hidden }`);
  check('el lector muestra el texto y el aviso', lec.arts > 100 && lec.aviso, lec);
  await js(`const q=document.querySelector('#q'); q.value='76'; document.querySelector('#sf').requestSubmit();`); await espera(2000);
  const t76 = await js(`return Math.round(document.getElementById('art-76').getBoundingClientRect().top)`);
  check('buscar «76» deja el artículo 76 arriba (sin anclaje de desplazamiento)', t76 >= 0 && t76 < 300, t76);
  await js(`location.hash='#art-140'`); await espera(2000);
  const t140 = await js(`return Math.round(document.getElementById('art-140').getBoundingClientRect().top)`);
  check('un enlace a #art-140 deja el artículo arriba', t140 >= 0 && t140 < 300, t140);
  await js(`location.hash='#art-30'; setTimeout(()=>{location.hash='#art-300'},60)`); await espera(2200);
  const dos = await js(`return Math.round(document.getElementById('art-300').getBoundingClientRect().top)`);
  check('dos saltos seguidos terminan en el segundo artículo', dos >= 0 && dos < 300, dos);
  await foto('webkit-lector');
  await ir('lector.html?n=n1&vista=original', 7000);
  const ori = await js(`return { paginas: document.querySelectorAll('#pdfv canvas').length }`);
  check('la vista Original dibuja páginas del PDF', ori.paginas > 0, ori);
  await foto('webkit-original');
} catch (e) { check('la sesión de WebKit funciona', false, String(e.message || e)); }
finally { if (sid) await pedir('DELETE', `/session/${sid}`).catch(() => {}); drv.kill(); xvfb.kill(); srv.close(); }
console.log(fallos ? `\n${fallos} comprobaciones fallaron` : '\nTodas las comprobaciones pasaron');
process.exit(fallos ? 1 : 0);
