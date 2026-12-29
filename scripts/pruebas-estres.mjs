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
  await p.goto(base, { waitUntil: 'load' }).catch(() => {});
  check('sin red, la biblioteca abre con su estantería', await p.waitForFunction(() => document.querySelector('.hall .sp'), null, { timeout: 10000 }).then(() => true).catch(() => false));
  await p.goto(base + 'normas/coip/', { waitUntil: 'load' }).catch(() => {});
  check('sin red, la página propia de una norma ya abierta se vuelve a abrir', await p.evaluate(() => /Código Orgánico Integral Penal/.test(document.querySelector('h1')?.textContent || '')).catch(() => false));
  check('y dice que es la copia guardada y de qué fecha', await p.waitForFunction(() => /copia de esta ficha guardada el \d/.test(document.querySelector('.sin-red')?.textContent || ''), null, { timeout: 4000 }).then(() => true).catch(() => false));
  await p.goto(base + 'normas/cogep/', { waitUntil: 'load' }).catch(() => {});
  check('sin red, la página de una norma nunca abierta lleva a su ficha en la biblioteca', await p.waitForFunction(() => /index\.html#ficha-n4$/.test(location.href) && /COGEP|General de Procesos/.test(document.querySelector('#ficha h1')?.textContent || ''), null, { timeout: 10000 }).then(() => true).catch(() => false));
  await p.goto(base + 'lector.html?n=n12', { waitUntil: 'load' }).catch(() => {});
  await espera(2500);
  check('una norma nunca abierta no muestra texto inventado', await p.evaluate(() => !document.querySelector('#texto .art')));
  await p.context().setOffline(false);
  await espera(300);
  check('al volver la red, el aviso desaparece', await p.evaluate(() => !document.querySelector('.sin-red')));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

await fin();
