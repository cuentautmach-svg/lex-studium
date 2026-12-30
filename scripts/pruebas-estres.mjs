/* Pruebas de estrés y de fallos: lo que una persona real provoca sin querer y lo que el navegador o la red pueden hacer
   en el peor momento.
   - datos guardados dañados o con formas inesperadas; almacenamiento lleno; almacenamiento bloqueado;
   - importar una copia: confirmación antes de reemplazar y «todo o nada» si el espacio se acaba a mitad;
   - abrir y devolver libros muy rápido, decenas de veces (sin bloqueos y sin crecimiento de memoria, nodos ni oyentes);
   - cambiar de vista muchas veces seguidas, atrás y adelante, recargar en cada ruta;
   - alternar Original y Texto en el lector muchas veces;
   - red lenta, catálogo o texto que no llegan, PDF que falla;
   - en todos los casos: sin errores de JavaScript ni promesas rechazadas sin atender.
   Servidor, navegador y comprobaciones: scripts/apoyo-pruebas.mjs.
   Uso: npm run test:estres (o LEX_URL=https://… npm run test:estres) */
import { iniciar, devices } from './apoyo-pruebas.mjs';
const { base, check, grupo, pagina, pulsar, fin } = await iniciar();
const MOVIL = devices['Pixel 7'], ESCRITORIO = { viewport: { width: 1366, height: 860 } };
const espera = ms => new Promise(r => setTimeout(r, ms));

/* promesas rechazadas sin atender: se registran desde antes de que cargue la página */
const RECHAZOS = 'window.__rech=[];addEventListener("unhandledrejection",e=>__rech.push(String(e.reason&&(e.reason.message||e.reason))));';
async function abrir(opciones, init = '') {
  const p = await pagina(opciones);
  await p.context().addInitScript(RECHAZOS + init);
  return p;
}
const problemas = async p => [...p.errores, ...(await p.evaluate(() => window.__rech || []).catch(() => []))];
const aviso = p => p.evaluate(() => document.querySelector('#toast')?.textContent || '');
const listo = p => p.waitForFunction(() => document.querySelector('.hall .sp'), null, { timeout: 15000 });
const portada = p => p.evaluate(() => ({
  escenario: !document.querySelector('#stage').hidden, vuelos: document.querySelectorAll('.fly').length,
  inertes: ['header.top', 'main', 'footer.foot', 'nav.tabs'].filter(s => document.querySelector(s)?.inert)
}));
const visibles = p => p.evaluate(() => [...new Set([...document.querySelectorAll('[data-vista]')].filter(s => getComputedStyle(s).display !== 'none').map(s => s.dataset.vista))].join());
async function memoria(p) {
  const c = await p.context().newCDPSession(p);
  await c.send('Performance.enable'); await c.send('HeapProfiler.collectGarbage'); await espera(200); await c.send('HeapProfiler.collectGarbage');
  const { metrics } = await c.send('Performance.getMetrics'); await c.detach();
  const m = Object.fromEntries(metrics.map(x => [x.name, x.value]));
  return { heap_mb: +(m.JSHeapUsedSize / 1048576).toFixed(2), nodos: m.Nodes, oyentes: m.JSEventListeners };
}

{
  grupo('datos guardados dañados');
  /* valores imposibles en todas las claves que usan la biblioteca y el lector */
  const p = await abrir(ESCRITORIO, `try{const malos=['{','"x"','123','null','[1,{','{"__proto__":{"a":1}}','"<img src=x onerror=alert(1)>"','[]','true'];
    ['favs','recent','ucols','profile','theme','motion','note.n1','lectorpref','lectorfs','view','migrated','lectura','marcadores','notasart','subrayados']
    .forEach((k,i)=>localStorage.setItem('lexv2.'+k,malos[i%malos.length]));localStorage.setItem('lexData','{"profile":7}')}catch(e){}`);
  await p.goto(base, { waitUntil: 'load' }); await listo(p); await espera(600);
  check('la Sala se construye', (await p.$$('.hall .sp')).length > 5);
  await p.evaluate(() => { location.hash = '#mi-espacio'; }); await espera(900);
  check('Mi espacio se construye', (await visibles(p)) === 'espacio');
  await p.evaluate(() => { location.hash = '#ficha-n1'; }); await espera(1200);
  check('la ficha abre', await p.evaluate(() => !!document.querySelector('#ficha #notes')));
  await p.goto(base + 'lector.html?n=n1', { waitUntil: 'load' }); await espera(1500);
  check('el lector muestra el texto', await p.evaluate(() => document.querySelectorAll('#texto p').length > 20));
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();
}

{
  grupo('almacenamiento lleno');
  const LLENO = `const q=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(String(k).startsWith('lexv2.')&&!window.__libre)throw new DOMException('lleno','QuotaExceededError');return q.call(this,k,v)};`;
  const p = await abrir(ESCRITORIO, LLENO);
  await p.goto(base + '#ficha-n1', { waitUntil: 'load' }); await espera(1500);
  await p.fill('#notes', 'nota que no cabe'); await espera(700);
  check('la nota de la ficha no dice «Guardado» si no se guardó', /No se pudo guardar/.test(await p.$eval('#saved', e => e.textContent)), await p.$eval('#saved', e => e.textContent));
  await espera(8200);
  await pulsar(p, '#favb'); await espera(300);
  check('guardar en favoritos avisa de que no se pudo guardar', /No se pudo guardar/.test(await aviso(p)), await aviso(p));
  await p.goto(base + 'lector.html?n=n1', { waitUntil: 'load' }); await espera(1200);
  await pulsar(p, '#fav'); await espera(300);
  check('en el lector, el aviso aparece y el botón no se marca', /No se pudo guardar/.test(await aviso(p)) && (await p.$eval('#fav', b => b.getAttribute('aria-pressed'))) === 'false', { aviso: await aviso(p) });
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();
}

{
  grupo('almacenamiento bloqueado');
  const p = await abrir(MOVIL, `Object.defineProperty(window,'localStorage',{get(){throw new DOMException('bloqueado','SecurityError')}});`);
  await p.goto(base, { waitUntil: 'load' }); await listo(p); await espera(500);
  check('la Sala funciona', (await p.$$('.hall .sp')).length > 5);
  await p.evaluate(() => { location.hash = '#mi-espacio'; }); await espera(900);
  check('Mi espacio se abre', (await visibles(p)) === 'espacio');
  await p.goto(base + 'lector.html?n=n1', { waitUntil: 'load' }); await espera(1500);
  check('el lector muestra el texto', await p.evaluate(() => document.querySelectorAll('#texto p').length > 20));
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();
}

{
  grupo('importar una copia');
  const p = await abrir(ESCRITORIO, `if(!sessionStorage.getItem('sembrado')){sessionStorage.setItem('sembrado','1');localStorage.setItem('lexv2.note.n1',JSON.stringify('mi nota'));localStorage.setItem('lexv2.migrated','true')}`);
  const copia = datos => ({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'Lex Studium', version: 1, datos })) });
  const nota = k => p.evaluate(k => localStorage.getItem('lexv2.' + k), k);
  await p.goto(base + '#mi-espacio', { waitUntil: 'load' }); await espera(1200);
  const archivo = copia({ 'note.n1': JSON.stringify('nota de la copia'), 'note.n2': JSON.stringify('otra'), favs: JSON.stringify(['n1', 'n2']) });
  let dialogo = '';
  p.once('dialog', d => { dialogo = d.message(); d.dismiss(); });
  await p.setInputFiles('#dimp', archivo); await espera(600);
  check('si la copia reemplaza datos, pide confirmación', /reemplazará 1 dato/.test(dialogo), dialogo);
  check('al cancelar no cambia nada', (await nota('note.n1')) === '"mi nota"' && (await nota('note.n2')) === null && /cancelada/.test(await aviso(p)));
  /* el espacio se acaba a mitad de la importación (al llegar a «favs»): se restaura lo que había */
  await p.evaluate(() => { const q = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'lexv2.favs') throw new DOMException('lleno', 'QuotaExceededError'); return q.call(this, k, v); }; });
  p.once('dialog', d => d.accept());
  await p.setInputFiles('#dimp', archivo); await espera(600);
  check('si el espacio se acaba a mitad, no queda una importación a medias', (await nota('note.n1')) === '"mi nota"' && (await nota('note.n2')) === null && (await nota('favs')) === null, { n1: await nota('note.n1'), n2: await nota('note.n2') });
  check('y lo explica', /No se pudo importar/.test(await aviso(p)), await aviso(p));
  await p.reload({ waitUntil: 'load' }); await espera(1000);
  p.once('dialog', d => d.accept());
  await p.setInputFiles('#dimp', archivo); await espera(2600);
  check('al confirmar, la copia se importa entera', (await nota('note.n1')) === '"nota de la copia"' && (await nota('note.n2')) === '"otra"' && (await nota('favs')) === '["n1","n2"]');
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();
}

for (const [nombre, opciones] of [['escritorio', ESCRITORIO], ['celular', MOVIL]]) {
  grupo('libros abiertos y devueltos muy rápido · ' + nombre);
  const p = await abrir(opciones);
  await p.goto(base, { waitUntil: 'load' }); await listo(p); await espera(800);
  const ciclo = async (i, pausa) => {
    const libros = await p.$$('.hall .sp'); await pulsar(p, libros[i % Math.min(6, libros.length)]); await espera(pausa);
    if (i % 3 === 0) { const b = await p.$('#sback'); if (b && await b.isVisible()) await pulsar(p, b); else await p.keyboard.press('Escape'); }
    else await p.keyboard.press('Escape');
    await espera(pausa);
  };
  for (let i = 0; i < 4; i++) await ciclo(i, 500);
  await espera(1200);
  const m0 = await memoria(p);
  for (let i = 0; i < 24; i++) await ciclo(i, [0, 60, 160, 420][i % 4]);
  await espera(1800);
  const e = await portada(p), m1 = await memoria(p);
  check('tras 24 aperturas interrumpidas, el escenario queda cerrado y nada inerte', !e.escenario && e.vuelos === 0 && e.inertes.length === 0, e);
  check('la página sigue respondiendo', await p.evaluate(() => { scrollTo({ top: 400, behavior: 'instant' }); return scrollY > 0; }));
  check('sin crecimiento de memoria, nodos ni oyentes', m1.heap_mb - m0.heap_mb < 3 && m1.nodos - m0.nodos < 400 && m1.oyentes - m0.oyentes < 40, { antes: m0, despues: m1 });
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();
}

{
  grupo('vistas: cambios seguidos, atrás, adelante y recarga');
  const p = await abrir(ESCRITORIO);
  await p.goto(base, { waitUntil: 'load' }); await listo(p); await espera(500);
  const rutas = ['#catalogo', '#tratados', '#mi-espacio', '#inicio'];
  for (let i = 0; i < 40; i++) { await p.evaluate(h => { location.hash = h; }, rutas[i % 4]); if (i % 5 === 0) await espera(30); }
  await p.evaluate(() => { location.hash = '#catalogo'; }); await espera(1400);
  check('tras 40 cambios seguidos queda la última vista pedida', (await visibles(p)) === 'catalogo', await visibles(p));
  check('el catálogo está construido', await p.evaluate(() => document.querySelector('#results').childElementCount > 0));
  check('el globo no se anima fuera de su vista', await p.evaluate(() => document.querySelector('#globe')?.dataset.anim !== '1'));
  await p.goBack(); await espera(500); await p.goBack(); await espera(500); await p.goForward(); await espera(900);
  check('atrás y adelante dejan una sola vista a la vista', (await visibles(p)).split(',').length === 1, await visibles(p));
  for (const [h, v] of [['#catalogo', 'catalogo'], ['#tratados', 'tratados'], ['#mi-espacio', 'espacio'], ['#inicio', 'sala']]) {
    await p.goto(base + h, { waitUntil: 'load' }); await espera(900);
    check(`recargar en ${h} abre esa vista`, (await visibles(p)) === v, await visibles(p));
  }
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();
}

for (const [nombre, opciones] of [['escritorio', ESCRITORIO], ['celular', MOVIL]]) {
  grupo('lector: Original y Texto alternados muy rápido · ' + nombre);
  const p = await abrir(opciones);
  await p.goto(base + 'lector.html?n=n1', { waitUntil: 'load' }); await espera(1500);
  for (let i = 0; i < 12; i++) { await pulsar(p, i % 2 ? '[data-vista="texto"]' : '[data-vista="original"]'); await espera([0, 40, 150, 500][i % 4]); }
  await espera(2500);
  const e = await p.evaluate(() => ({ texto: !document.querySelector('#texto')?.hidden && document.querySelector('#texto').getBoundingClientRect().height > 500,
    pdf: !!document.querySelector('#pdfv') && !document.querySelector('#pdfv').hidden, lienzos: document.querySelectorAll('#pages canvas').length, url: location.search }));
  check('termina en Texto, como se pidió la última vez', e.texto && !e.pdf && !/vista=original/.test(e.url), e);
  check('sin lienzos del PDF en memoria con el original oculto', e.lienzos === 0, e);
  await pulsar(p, '[data-vista="original"]'); await espera(3500);
  check('el original se puede abrir después', await p.evaluate(() => document.querySelectorAll('#pages canvas').length > 0));
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();
}

{
  grupo('red lenta y recursos que no llegan');
  let p = await abrir({ ...MOVIL });
  await p.route(/biblioteca\/catalogo\.json/, async r => { await espera(2500); await r.continue(); });
  await p.goto(base + '#catalogo', { waitUntil: 'domcontentloaded' }); await espera(4200);
  check('con el catálogo lento, termina de construirse', await p.evaluate(() => document.querySelector('#results').childElementCount > 0));
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();

  p = await abrir(ESCRITORIO);
  await p.route(/compilaciones\/n1\/texto\.json/, r => r.fulfill({ status: 503, body: '' }));
  await p.goto(base + 'lector.html?n=n1', { waitUntil: 'load' }); await espera(1800);
  const t = await p.evaluate(() => ({ tit: document.querySelector('#tit').textContent, cuerpo: document.querySelector('#texto')?.textContent.slice(0, 200) }));
  check('si el texto no llega, el lector lo dice', /no disponible|No se pudo/i.test(t.tit + ' ' + t.cuerpo), t);
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();

  p = await abrir(ESCRITORIO);
  await p.route(/\.pdf(\?|$)/, r => r.fulfill({ status: 404, body: '' }));
  await p.goto(base + 'lector.html?n=n1&vista=original', { waitUntil: 'load' }); await espera(3000);
  const o = await p.evaluate(() => document.querySelector('#pdfv')?.textContent.replace(/\s+/g, ' ').slice(0, 300) || '');
  check('si el PDF no llega, se explica y se ofrece el texto', /no se pudo|no está disponible|error/i.test(o), o);
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();
}

/* carga progresiva: en una red lenta, el primer bloque del COIP aparece antes de que llegue el texto completo; es idéntico
   al definitivo; mientras tanto no se puede interactuar con él a medias, y una búsqueda escrita durante la carga se hace al
   terminar. Con un enlace a un artículo (#art-…) se espera al texto completo, como antes. */
{
  grupo('carga progresiva del texto en red lenta');
  const lenta = async p => { const s = await p.context().newCDPSession(p); await s.send('Network.enable');
    await s.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 2.4e6 / 8, uploadThroughput: 2.4e6 / 8 }); };
  const sinActual = h => h.replace(/ actual(?=")/g, '').replace(/ tabindex="-1"/g, '');
  let p = await abrir({ ...MOVIL });
  await lenta(p);
  await p.goto(base + 'lector.html?n=n3', { waitUntil: 'commit' });
  const prov = await p.waitForFunction(() => { const t = document.querySelector('#texto'); const b = t?.querySelector('.blq');
    return t?.getAttribute('aria-busy') === 'true' && b ? { arts: t.querySelectorAll('.art').length, html: b.outerHTML, carga: /Cargando el resto del texto/.test(t.textContent),
      inerte: t.inert, tit: document.querySelector('#tit').textContent, listo: document.documentElement.classList.contains('listo'),
      visible: getComputedStyle(t.querySelector('.art')).visibility === 'visible' && getComputedStyle(document.querySelector('#q')).visibility === 'visible' } : null; }, null, { timeout: 40000, polling: 40 })
    .then(h => h.jsonValue()).catch(() => null);
  check('el primer bloque aparece antes de que llegue el texto completo', !!prov && prov.arts > 10 && prov.carga && !prov.listo, prov && { ...prov, html: prov.html.length });
  check('y se ve (no queda oculto hasta el final), con el buscador a mano', !!prov && prov.visible === true, prov && prov.visible);
  check('con el título de la norma y sin poder tocar el texto a medias', !!prov && /Código Orgánico Integral Penal/.test(prov.tit) && prov.inerte === true, prov && prov.tit);
  /* una búsqueda escrita mientras llega el resto se hace al terminar */
  if (prov) { await p.fill('#q', 'femicidio'); await p.press('#q', 'Enter'); }
  const espera1 = await p.evaluate(() => document.querySelector('#res')?.textContent || '');
  check('una búsqueda escrita durante la carga avisa que se hará al terminar', /se hará en cuanto termine/.test(espera1), espera1.slice(0, 120));
  await p.waitForFunction(() => document.documentElement.classList.contains('listo'), null, { timeout: 60000 });
  await espera(600);
  const fin1 = await p.evaluate(() => { const t = document.querySelector('#texto');
    return { busy: t.getAttribute('aria-busy'), inerte: t.inert, html: t.querySelector('.blq').outerHTML, carga: !!t.querySelector('.msg.carga'), res: document.querySelector('#res')?.textContent || '' }; });
  check('al terminar, el bloque provisional es idéntico al definitivo', !!prov && sinActual(prov.html) === sinActual(fin1.html), prov && [prov.html.length, fin1.html.length]);
  check('y el texto deja de estar inerte', fin1.busy === null && !fin1.inerte && !fin1.carga, fin1);
  check('y la búsqueda pendiente da sus resultados', /141|Femicidio/i.test(fin1.res) && !/se hará en cuanto termine/.test(fin1.res), fin1.res.slice(0, 160));
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();

  /* un enlace a un artículo abre ese artículo, aunque esté lejos del primer bloque */
  p = await abrir({ ...MOVIL });
  await lenta(p);
  await p.goto(base + 'lector.html?n=n3#art-520', { waitUntil: 'commit' });
  await p.waitForFunction(() => document.documentElement.classList.contains('listo'), null, { timeout: 60000 }); await espera(900);
  const ir = await p.evaluate(() => { const a = document.getElementById('art-520'), r = a?.getBoundingClientRect(); return { hay: !!a, top: r ? Math.round(r.top) : null, alto: innerHeight }; });
  check('un enlace a un artículo lejano lo abre a la vista', ir.hay && ir.top >= 0 && ir.top < ir.alto * 0.6, ir);
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();

  /* si la descarga se corta, se dice y se ofrece volver a intentarlo */
  p = await abrir(ESCRITORIO);
  await p.route(/biblioteca\/textos\/n3\.json/, r => r.abort('internetdisconnected'));
  await p.goto(base + 'lector.html?n=n3', { waitUntil: 'load' }); await espera(1500);
  const corte = await p.evaluate(() => document.querySelector('#texto')?.textContent.replace(/\s+/g, ' ') || '');
  check('si el texto no se puede descargar, lo dice y ofrece volver a intentarlo', /no hay conexión|se interrumpió/.test(corte) && /Volver a intentarlo/.test(corte), corte.slice(0, 200));
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();
}

/* actualizaciones del texto o del sitio: nada de lo guardado se pierde. Datos como los que dejaría una versión anterior:
   un subrayado intacto, uno cuyo inciso cambió de lugar, uno de un artículo que ya no existe, otro cuyo texto cambió; un
   marcador y una nota de un artículo retirado; anotaciones en la otra edición de una norma; favoritos, colecciones y apuntes. */
{
  grupo('actualizaciones: lo guardado se conserva');
  const texto = await (await fetch(base + 'biblioteca/textos/n3.json')).json();
  const parte = id => texto.partes.find(x => x.id === id);
  const t1 = 'pena privativa de libertad de veintidós a veintiséis años', s1 = parte('art-140').p[0].indexOf(t1);
  const t3 = 'relaciones de poder', s3 = parte('art-141').p[0].indexOf(t3);
  const datos = {
    favs: ['n3', 'n1', 't-cadh'], ucols: [{ id: 'u1700000000000', n: 'Penal', ids: ['n3', 'n4'] }], 'note.n3': 'Apunte de la ficha del COIP',
    marcadores: { n3: ['art-2', 'art-9999'] },
    subrayados: { n3: [
      { k: 'a1', a: 'art-140', i: 0, s: s1, e: s1 + t1.length, c: 'am', t: t1, f: '2026-01-02' },
      { k: 'a2', a: 'art-9999', i: 0, s: 0, e: 11, c: 've', t: 'texto viejo', f: '2025-03-04' },
      { k: 'a3', a: 'art-141', i: 0, s: s3 + 4, e: s3 + 4 + t3.length, c: 'az', t: t3, f: '2026-01-02' },
      { k: 'a4', a: 'art-140', i: 1, s: 0, e: 22, c: 'ro', t: 'texto que ya no existe', f: '2025-03-04' }] },
    notasart: { n3: { 'art-140': { t: 'Mi nota del asesinato', f: '2026-01-02' }, 'art-9999': { t: 'Nota de un artículo retirado', f: '2025-03-04' } },
      n1: { 'art-66': { t: 'Nota en la fuente documental', f: '2025-01-01' } } },
    lectura: { n3: 'art-140' }
  };
  const sembrar = `if(!sessionStorage.getItem('sembrado')){sessionStorage.setItem('sembrado','1');${Object.entries(datos).map(([k, v]) => `localStorage.setItem(${JSON.stringify('lexv2.' + k)},${JSON.stringify(JSON.stringify(v))});`).join('')}}`;
  const p = await abrir(ESCRITORIO, sembrar);
  const leer = () => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('lexv2.')).map(k => [k.slice(6), JSON.parse(localStorage.getItem(k))])));
  await p.goto(base + 'lector.html?n=n3#art-140', { waitUntil: 'load' });
  await p.waitForSelector('html.listo'); await espera(700);
  const pint = await p.evaluate(() => ({ a1: document.querySelector('#art-140 mark[data-h="a1"]')?.textContent, a3: document.querySelector('#art-141 mark[data-h="a3"]')?.textContent,
    a4: !!document.querySelector('mark[data-h="a4"]'), nota: document.querySelector('#art-140 .anot')?.textContent || '' }));
  check('un subrayado de la versión anterior se pinta sobre su texto', pint.a1 === t1, pint.a1);
  check('si su inciso cambió de lugar, se busca su texto y se pinta allí', pint.a3 === t3, pint.a3);
  check('si su texto ya no está, no se marca un texto distinto', pint.a4 === false);
  check('la nota de un artículo que sigue existiendo se ve', /Mi nota del asesinato/.test(pint.nota), pint.nota.slice(0, 80));
  /* subrayar algo nuevo no borra lo que esta versión no puede mostrar (antes se perdía en silencio) */
  await p.evaluate(() => { const q = document.querySelector('#art-141 p[data-i="0"]'), w = document.createTreeWalker(q, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode()) && !n.textContent.includes('muerte a una mujer'));
    const i = n.textContent.indexOf('muerte a una mujer'), r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 18); q.scrollIntoView({ block: 'center' }); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await espera(600);
  await pulsar(p, '#selbar [data-c=ve]'); await espera(500);
  let g = await leer();
  const ks = (g.subrayados?.n3 || []).map(h => h.k);
  check('subrayar algo nuevo guarda el subrayado', ks.length === 5, ks);
  check('y conserva los que esta versión del texto no puede mostrar', ['a1', 'a2', 'a3', 'a4'].every(k => ks.includes(k)), ks);
  /* lo que no se puede mostrar queda en el panel de marcas, con su texto, y se puede quitar a mano */
  await pulsar(p, '#bMarcas'); await espera(400);
  await pulsar(p, '#marcas [data-tab=sb]'); await espera(300);
  const panel = await p.evaluate(() => document.querySelector('#mlist').textContent.replace(/\s+/g, ' '));
  check('el panel muestra lo guardado en una versión anterior del texto', /Guardado en una versión anterior/.test(panel) && /texto viejo/.test(panel) && /texto que ya no existe/.test(panel) && /Nota de un artículo retirado/.test(panel), panel.slice(0, 300));
  check('sin repetir arriba lo que no se puede mostrar', (panel.match(/texto que ya no existe/g) || []).length === 1, panel.slice(0, 300));
  await pulsar(p, '#mlist [data-qnota="art-9999"]'); await espera(300);
  g = await leer();
  check('quitar a mano una nota de un artículo retirado no toca las demás', !g.notasart.n3['art-9999'] && g.notasart.n3['art-140']?.t === 'Mi nota del asesinato' && g.notasart.n1['art-66'], g.notasart);
  await pulsar(p, '#marcas [data-tab=bm]'); await espera(300);
  check('y los marcadores de partes retiradas también se ven', /art-9999/.test(await p.evaluate(() => document.querySelector('#mlist').textContent)));
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  /* la otra edición: si la principal cambia (como pasó con la Constitución), lo anotado en la anterior se señala */
  await p.goto(base + 'lector.html?n=n1', { waitUntil: 'load' }); await p.waitForSelector('html.listo'); await espera(500);
  const otra = await p.evaluate(() => ({ t: document.querySelector('#cont-ed')?.textContent || '', href: document.querySelector('#cont-ed a')?.getAttribute('href') }));
  check('lo anotado en la otra edición de una norma se señala al abrirla', /1 nota en el texto de la fuente documental/.test(otra.t) && otra.href === '?n=n1&ed=fuente', otra);
  /* la biblioteca no reescribe ni recorta nada al abrirse, y Mi espacio cuenta todo */
  await p.goto(base + '#espacio', { waitUntil: 'load' }); await espera(1500);
  const g2 = await leer();
  check('abrir la biblioteca conserva favoritos, colecciones y apuntes tal cual', JSON.stringify([g2.favs, g2.ucols, g2['note.n3']]) === JSON.stringify([datos.favs, datos.ucols, datos['note.n3']]), [g2.favs, g2.ucols]);
  const esp = await p.evaluate(() => document.querySelector('#enlector')?.textContent.replace(/\s+/g, ' ') || '');
  check('Mi espacio cuenta también la edición que ya no es la principal', /fuente documental histórica/.test(esp) && /1 nota/.test(esp), esp.slice(0, 300));
  /* copia de seguridad: exportar y volver a importar deja exactamente lo mismo */
  const [bajada] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => document.querySelector('#dexp').click())]);
  const copia = JSON.parse(await (await import('node:fs/promises')).readFile(await bajada.path(), 'utf8'));
  const antes = await leer();
  await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('lexv2.') && k !== 'lexv2.migrated').forEach(k => localStorage.removeItem(k)));
  const ruta = (await import('node:path')).join((await import('node:os')).tmpdir(), `lex-copia-${process.pid}.json`);
  await (await import('node:fs/promises')).writeFile(ruta, JSON.stringify(copia));
  await p.setInputFiles('#dimp', ruta); await espera(2600);
  await p.waitForLoadState('load'); await espera(800);
  const despues = await leer();
  const claves = ['favs', 'ucols', 'note.n3', 'marcadores', 'subrayados', 'notasart', 'lectura'];
  check('exportar e importar la copia devuelve las mismas notas, favoritos, subrayados y marcadores', claves.every(k => JSON.stringify(antes[k]) === JSON.stringify(despues[k])), claves.filter(k => JSON.stringify(antes[k]) !== JSON.stringify(despues[k])));
  await (await import('node:fs/promises')).rm(ruta, { force: true });
  check('sin errores de JavaScript ni promesas sin atender', (await problemas(p)).length === 0, await problemas(p));
  await p.context().close();
}

/* sin conexión: con el trabajador de servicio activo (en las pruebas solo se registra si se pide), lo ya abierto se
   vuelve a abrir sin red, con un aviso; lo nunca abierto no se inventa */
{
  grupo('sin conexión');
  const p = await pagina(MOVIL, () => { try { localStorage.setItem('lex.pruebaSW', '1'); } catch {} });
  await p.goto(base, { waitUntil: 'load' });
  await listo(p);
  const activo = await p.evaluate(() => navigator.serviceWorker.ready.then(r => !!r.active)).catch(() => false);
  await p.reload({ waitUntil: 'load' }); await listo(p);
  check('el trabajador de servicio queda activo y controla la página', activo && await p.evaluate(() => !!navigator.serviceWorker.controller));
  await p.goto(base + 'normas/coip/', { waitUntil: 'load' }); await espera(400);
  await p.goto(base + 'lector.html?n=n3', { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelector('#texto .art'), null, { timeout: 15000 });
  await espera(500);
  await p.context().setOffline(true);
  await p.reload({ waitUntil: 'load' }).catch(() => {});
  const ok = await p.waitForFunction(() => document.querySelector('#texto .art'), null, { timeout: 10000 }).then(() => true).catch(() => false);
  check('sin red, la norma ya leída se vuelve a abrir', ok);
  check('y un aviso dice que no hay conexión', await p.evaluate(() => /Sin conexión/.test(document.querySelector('.sin-red')?.textContent || '')));
  const copiaL = await p.evaluate(() => document.querySelector('#copia:not([hidden])')?.textContent || '');
  check('el lector dice que el texto es la copia guardada y de qué fecha', /Copia guardada en este dispositivo el \d{1,2} de [a-z]+ de \d{4}/.test(copiaL) && /no se puede comprobar/.test(copiaL), copiaL);
  await p.goto(base, { waitUntil: 'load' }).catch(() => {});
  check('sin red, la biblioteca abre con su estantería', await p.waitForFunction(() => document.querySelector('.hall .sp'), null, { timeout: 10000 }).then(() => true).catch(() => false));
  check('y su aviso dice de qué fecha son los datos guardados', await p.waitForFunction(() => /guardados en este dispositivo el \d/.test(document.querySelector('.sin-red')?.textContent || ''), null, { timeout: 4000 }).then(() => true).catch(() => false),
    await p.evaluate(() => document.querySelector('.sin-red')?.textContent || ''));
  await p.goto(base + 'normas/coip/', { waitUntil: 'load' }).catch(() => {});
  check('sin red, la página propia de una norma ya abierta se vuelve a abrir', await p.evaluate(() => /Código Orgánico Integral Penal/.test(document.querySelector('h1')?.textContent || '')).catch(() => false));
  check('y dice que es la copia guardada y de qué fecha', await p.waitForFunction(() => /copia de esta ficha guardada el \d/.test(document.querySelector('.sin-red')?.textContent || ''), null, { timeout: 4000 }).then(() => true).catch(() => false));
  await p.goto(base + 'normas/cogep/', { waitUntil: 'load' }).catch(() => {});
  check('sin red, la página de una norma nunca abierta lleva a su ficha en la biblioteca', await p.waitForFunction(() => /index\.html#ficha-n4$/.test(location.href) && /COGEP|General de Procesos/.test(document.querySelector('#ficha h1')?.textContent || ''), null, { timeout: 10000 }).then(() => true).catch(() => false));
  await p.goto(base + 'lector.html?n=n12', { waitUntil: 'load' }).catch(() => {});
  await espera(2500);
  check('una norma nunca abierta no muestra texto inventado', await p.evaluate(() => !document.querySelector('#texto .art')));
  await p.goto(base + 'lector.html?n=n3', { waitUntil: 'load' }).catch(() => {});
  await p.waitForFunction(() => document.querySelector('#texto .art'), null, { timeout: 10000 }).catch(() => {});
  await p.context().setOffline(false);
  await espera(300);
  check('al volver la red, el aviso desaparece', await p.evaluate(() => !document.querySelector('.sin-red')));
  /* al volver la red, la huella de la copia se compara con la del texto publicado (sin descargarlo) */
  const vuelta = await p.waitForFunction(() => /coincide con el texto publicado/.test(document.querySelector('#copia')?.textContent || ''), null, { timeout: 5000 }).then(() => true).catch(() => false);
  check('y el lector comprueba que su copia coincide con el texto publicado', vuelta, await p.evaluate(() => document.querySelector('#copia')?.textContent || ''));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

await fin();
