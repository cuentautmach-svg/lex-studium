/* Pruebas del globo de la Sala internacional (js/biblioteca/globo.js).
   Se carga solo al abrir la vista; se anima mientras está a la vista y se detiene fuera de ella; Quito queda quieto mientras
   el globo oscila; las conexiones se trazan de nuevo al entrar; los organismos se iluminan desde los filtros y con el cursor;
   con movimiento reducido no hay animación y el globo se ve completo. Servidor y navegador: scripts/apoyo-pruebas.mjs.
   Uso: npm run test:globo (o LEX_URL=https://cuentautmach-svg.github.io/lex-studium/ npm run test:globo) */
import { iniciar, devices } from './apoyo-pruebas.mjs';
const { base, check, grupo, pagina, pulsar, fin } = await iniciar();
const MOVIL = devices['Pixel 7'], ESCRITORIO = { viewport: { width: 1366, height: 860 } };

/* cuenta los requestAnimationFrame pedidos desde el módulo del globo */
const contarCuadros = () => {
  const o = window.requestAnimationFrame.bind(window); window.__globo = 0;
  window.requestAnimationFrame = f => { if (/globo\.js/.test(new Error().stack || '')) window.__globo++; return o(f); };
};
/* lectura de la capa base: centro del punto de Quito (dorado) y de la sede de la OIT, y cantidad de píxeles de color (los arcos) */
const lienzo = p => p.evaluate(() => {
  const c = document.querySelector('#globe canvas'); if (!c || !c.width) return null;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, k = c.width / c.clientWidth;
  /* tolerancias estrechas: el arco de la OIT (#e0a77c) tiene un tono cercano al de su sede (#e6b996) */
  /* Quito: punto marfil; Ecuador: territorio dorado */
  const P = { quito: [255, 244, 214, 12], oit: [230, 185, 150, 5] }, S = {}; let color = 0, oro = 0;
  for (const q in P) S[q] = [[], []];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3], j = i / 4;
    for (const q in P) if (a > 250 && Math.abs(r - P[q][0]) < P[q][3] && Math.abs(g - P[q][1]) < P[q][3] && Math.abs(b - P[q][2]) < P[q][3]) { S[q][0].push(j % c.width); S[q][1].push(Math.floor(j / c.width)); }
    /* píxeles de color de los arcos y las sedes: saturados y claros, sin contar el azul del mar (rojo bajo y azul dominante) */
    if (Math.max(r, g, b) - Math.min(r, g, b) > 45 && Math.max(r, g, b) > 120 && !(r < 90 && b > r + 40)) color++;
    if (a > 250 && Math.abs(r - 230) < 10 && Math.abs(g - 197) < 10 && Math.abs(b - 122) < 10) oro++;
  }
  /* mediana: algún píxel suelto del brillo de Quito puede caer en el tono de la OIT */
  const med = v => v.sort((a, b) => a - b)[v.length >> 1] / k, centro = ([x, y]) => x.length > 8 ? [med(x), med(y)] : null;
  return { quito: centro(S.quito), oit: centro(S.oit), color, oro };
});
const anim = p => p.$eval('#globe', g => g.dataset.anim || '');
const tab = h => `nav.tabs a[href="${h}"], header.top a[href="${h}"]`;
const visibleTab = async (p, h) => { for (const el of await p.$$(tab(h))) if (await el.isVisible()) return el; };

{
  grupo('globo · escritorio');
  const p = await pagina(ESCRITORIO, contarCuadros);
  const pedidos = []; p.on('request', r => { if (/biblioteca\/globo\.js/.test(r.url())) pedidos.push(r.url()); });
  await p.goto(base, { waitUntil: 'load' });
  await p.waitForTimeout(1200);
  check('no se descarga ni se dibuja hasta abrir la Sala internacional', pedidos.length === 0 && !(await p.$('#globe canvas')), pedidos);
  await pulsar(p, await visibleTab(p, '#tratados'));
  await p.waitForSelector('#globe canvas');
  await p.waitForTimeout(250);
  const temprano = await lienzo(p);
  await p.waitForTimeout(3600);
  const a = await lienzo(p);
  check('se carga una sola vez, al abrir la vista', pedidos.length === 1, pedidos);
  check('las conexiones aparecen de forma progresiva', temprano && a && a.color > temprano.color + 400, { temprano: temprano?.color, despues: a?.color });
  check('se anima mientras está a la vista', (await anim(p)) === '1');
  await p.waitForTimeout(4500);
  const b = await lienzo(p);
  /* entre el primer cuadro y el segundo vistazo el vaivén gira unos 3,5°: la sede de la OIT se desplaza y Quito no */
  const d = (u, v, q) => u?.[q] && v?.[q] ? Math.hypot(u[q][0] - v[q][0], u[q][1] - v[q][1]) : null;
  const dq = d(temprano, a, 'quito'), doit = d(temprano, a, 'oit');
  const distinto = await p.evaluate(() => { const c = document.querySelector('#globe canvas'), u1 = c.toDataURL(); return new Promise(r => setTimeout(() => r(u1 !== c.toDataURL()), 1200)); });
  check('el globo oscila con el tiempo', distinto);
  check('Quito (Ecuador) queda fijo mientras el resto del globo oscila', dq !== null && doit !== null && dq < 2 && doit > 5, { quito: dq?.toFixed(2), oit: doit?.toFixed(2) });
  const caja = await (await p.$('#globe')).boundingBox();
  await p.mouse.move(caja.x + caja.width * .5, caja.y + caja.height * .5);
  /* señalar un organismo con el cursor sobre su botón de filtro o sobre su sede */
  const chip = await p.$('#orgs [data-org="OIT"]');
  await chip.scrollIntoViewIfNeeded();
  const cb = await chip.boundingBox();
  await p.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2, { steps: 3 });
  await p.waitForTimeout(150);
  check('pasar el cursor por un organismo lo ilumina en el globo', (await p.$eval('#globe', g => g.dataset.resaltado)) === 'OIT');
  await p.mouse.move(5, cb.y + cb.height / 2 + 60);
  await p.waitForTimeout(150);
  check('al retirar el cursor se apaga', (await p.$eval('#globe', g => g.dataset.resaltado || '')) === '');
  await pulsar(p, '#orgs [data-org="ONU"]');
  await p.mouse.move(5, 5);
  await p.waitForTimeout(150);
  check('el organismo elegido en el filtro queda iluminado', (await p.$eval('#globe', g => g.dataset.resaltado)) === 'ONU');
  await pulsar(p, '#orgs [data-org="all"]');
  await p.mouse.move(5, 5);
  await p.waitForTimeout(1600);
  /* mapa: continentes, costas y Ecuador con las Galápagos en dorado */
  const m0 = await lienzo(p);
  check('el mapa se dibuja: Ecuador destacado en dorado', (await p.$eval('#globe', g => g.dataset.geo)) === '1' && m0?.oro > 15, m0);
  /* elegir un organismo encuadra su conexión con Quito: el globo gira y Quito cambia de sitio */
  await pulsar(p, '#orgs [data-org="OIT"]'); await p.mouse.move(5, 5); await p.waitForTimeout(1900);
  const m1 = await lienzo(p);
  check('elegir un organismo encuadra su conexión', m0?.quito && m1?.quito && Math.hypot(m1.quito[0] - m0.quito[0], m1.quito[1] - m0.quito[1]) > 20, { antes: m0?.quito, despues: m1?.quito });
  /* tocar una sede en el globo elige su organismo (y tocarla otra vez lo quita) */
  /* la caja del globo se mide justo antes de cada gesto: pulsar un filtro puede desplazar la página */
  const cajaGlobo = async () => { const g = await p.$('#globe'); await g.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await p.waitForTimeout(150); return g.boundingBox(); };
  await pulsar(p, '#orgs [data-org="all"]'); await p.mouse.move(5, 5); await p.waitForTimeout(1900);
  let gc = await cajaGlobo(); await p.mouse.move(5, 5); await p.waitForTimeout(300);
  const m2 = await lienzo(p);
  if (m2?.oit) await p.mouse.click(gc.x + m2.oit[0], gc.y + m2.oit[1]);
  await p.waitForTimeout(300);
  check('tocar una sede elige su organismo', (await p.$eval('#orgs [data-org="OIT"]', b => b.getAttribute('aria-pressed'))) === 'true', m2?.oit);
  await pulsar(p, '#orgs [data-org="all"]'); await p.mouse.move(5, 5); await p.waitForTimeout(1900);
  /* arrastrar gira el globo; el límite elástico mantiene Ecuador en la cara visible */
  gc = await cajaGlobo(); await p.mouse.move(5, 5); await p.waitForTimeout(300);
  const m3 = await lienzo(p);
  await p.mouse.move(gc.x + gc.width / 2, gc.y + gc.height / 2); await p.mouse.down();
  for (let k = 1; k <= 12; k++) await p.mouse.move(gc.x + gc.width / 2 + k * 45, gc.y + gc.height / 2 + k * 6);
  await p.waitForTimeout(120);
  const m4 = await lienzo(p);
  await p.mouse.up(); await p.mouse.move(5, 5); await p.waitForTimeout(900);
  const m5 = await lienzo(p);
  check('arrastrar gira el globo', m3?.quito && m4?.quito && Math.hypot(m4.quito[0] - m3.quito[0], m4.quito[1] - m3.quito[1]) > 25, { antes: m3?.quito, arrastrando: m4?.quito });
  check('Ecuador no sale de la cara visible al arrastrar', !!m4?.quito && !!m5?.quito, { arrastrando: m4?.quito, soltado: m5?.quito });
  check('el botón «Centrar en Ecuador» aparece al apartar la vista', await p.$eval('.globo-centrar', b => !b.hidden));
  await pulsar(p, '.globo-centrar'); await p.mouse.move(5, 5); await p.waitForTimeout(2200);
  const m6 = await lienzo(p);
  check('«Centrar en Ecuador» devuelve el globo a su encuadre', m3?.quito && m6?.quito && Math.hypot(m6.quito[0] - m3.quito[0], m6.quito[1] - m3.quito[1]) < 3 && await p.$eval('.globo-centrar', b => b.hidden), { inicio: m3?.quito, final: m6?.quito });
  /* soltar fuera del globo un botón pulsado sobre él (sin capturar todavía el puntero) no deja el arrastre colgado */
  gc = await cajaGlobo();
  await p.mouse.move(gc.x + gc.width / 2, gc.y + gc.height / 2); await p.mouse.down();
  await p.mouse.move(gc.x + gc.width + 400, 5, { steps: 1 }); await p.mouse.up(); await p.waitForTimeout(200);
  /* el cursor sobre una sede del propio globo (no sobre su botón de filtro) debe volver a iluminarla */
  gc = await cajaGlobo(); const m7 = await lienzo(p);
  if (m7?.oit) await p.mouse.move(gc.x + m7.oit[0], gc.y + m7.oit[1], { steps: 4 }); await p.waitForTimeout(250);
  check('tras soltar el botón fuera del globo, el cursor vuelve a iluminar las sedes', (await p.$eval('#globe', g => g.dataset.resaltado)) === 'OIT', m7?.oit);
  await p.mouse.move(5, 5); await p.waitForTimeout(300);
  /* arrastrar, quedarse quieto y soltar: el globo no sale disparado */
  gc = await cajaGlobo();
  await p.mouse.move(gc.x + gc.width / 2, gc.y + gc.height / 2); await p.mouse.down();
  for (let k = 1; k <= 6; k++) await p.mouse.move(gc.x + gc.width / 2 + k * 20, gc.y + gc.height / 2);
  await p.waitForTimeout(400); const q1 = await lienzo(p); await p.mouse.up(); await p.waitForTimeout(250); const q2 = await lienzo(p);
  check('soltar tras quedarse quieto no lanza el globo con inercia', q1?.quito && q2?.quito && Math.hypot(q2.quito[0] - q1.quito[0], q2.quito[1] - q1.quito[1]) < 6, { quieto: q1?.quito, soltado: q2?.quito });
  await pulsar(p, '.globo-centrar').catch(() => {}); await p.mouse.move(5, 5); await p.waitForTimeout(1500);
  /* fuera de la vista: ni cuadros ni animación */
  await p.evaluate(() => scrollTo({ top: document.querySelector('#tgrid').getBoundingClientRect().bottom + scrollY, behavior: 'instant' }));
  await p.waitForTimeout(400);
  await p.evaluate(() => { window.__globo = 0; });
  await p.waitForTimeout(1000);
  check('se detiene al desplazarse fuera del globo', (await anim(p)) === '0' && (await p.evaluate(() => window.__globo)) === 0, await p.evaluate(() => window.__globo));
  await pulsar(p, await visibleTab(p, '#catalogo'));
  await p.waitForTimeout(600);
  await p.evaluate(() => { window.__globo = 0; });
  await p.waitForTimeout(1000);
  check('se detiene en otra vista', (await anim(p)) === '0' && (await p.evaluate(() => window.__globo)) === 0);
  /* al volver: la vista recupera su posición; arriba, las conexiones se trazan de nuevo */
  await pulsar(p, await visibleTab(p, '#tratados'));
  await p.waitForTimeout(400);
  await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await pulsar(p, await visibleTab(p, '#catalogo'));
  await p.waitForTimeout(500);
  await pulsar(p, await visibleTab(p, '#tratados'));
  await p.waitForTimeout(200);
  const re = await lienzo(p);
  await p.waitForTimeout(3000);
  const re2 = await lienzo(p);
  check('al volver a entrar, las conexiones se trazan otra vez', re && re2 && re2.color > re.color + 400, { al_entrar: re?.color, despues: re2?.color });
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

{
  grupo('globo · celular');
  const p = await pagina(MOVIL, contarCuadros);
  await p.goto(base + '#tratados', { waitUntil: 'load' });
  await p.waitForSelector('#globe canvas');
  await p.waitForSelector('#globe[data-geo="1"]');
  await p.waitForTimeout(3500);
  const a = await lienzo(p);
  check('se dibuja y se anima', a && a.quito && a.color > 400 && (await anim(p)) === '1', a);
  await pulsar(p, '#orgs [data-org="CAN"]');
  await p.waitForTimeout(150);
  check('el filtro ilumina su organismo', (await p.$eval('#globe', g => g.dataset.resaltado)) === 'CAN');
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* rótulos (data-cajas pide al globo sus cajas) y gestos táctiles: el dedo en horizontal gira el globo; en vertical, desplaza
   la página, también después de haberlo girado */
const cajasGlobo = p => p.$eval('#globe', g => JSON.parse(g.dataset.cajas || 'null'));
function revisarCajas(c) {
  const f = [], todas = [...c.sedes.map((b, i) => ['sede ' + i, b]), ['Galápagos', c.gal], ['Quito', c.quito], ...c.oceanos.map((b, i) => ['océano ' + i, b]), ['botón', c.boton]].filter(([, b]) => b);
  for (let i = 0; i < todas.length; i++) for (let j = i + 1; j < todas.length; j++) { const [n1, a] = todas[i], [n2, b] = todas[j]; if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) f.push(`${n1} pisa ${n2}`); }
  for (const b of c.oceanos.filter(Boolean)) if ([[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].some(([x, y]) => Math.hypot(x - c.cx, y - c.cy) > c.R - 4)) f.push('un océano se sale del planeta');
  for (const [n, b] of todas) if (b[0] < 0 || b[2] > c.W) f.push(`${n} se sale del lienzo`);
  return f;
}
async function deslizar(p, cdp, [x0, y0], [x1, y1]) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
  for (let k = 1; k <= 14; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * k / 14, y: y0 + (y1 - y0) * k / 14 }] }); await p.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(500);
}
async function abrirConCajas(p) {
  await p.goto(base, { waitUntil: 'load' }); await p.evaluate(() => { document.querySelector('#globe').dataset.cajas = ''; });
  await pulsar(p, await visibleTab(p, '#tratados')); await p.waitForSelector('#globe[data-geo="1"]'); await p.waitForTimeout(3500);
}

{
  grupo('globo · celular: rótulos y gestos');
  const p = await pagina(MOVIL);
  await abrirConCajas(p);
  const g = await p.$('#globe');
  await p.evaluate(() => scrollTo({ top: document.querySelector('#globe').getBoundingClientRect().top + scrollY - 90, behavior: 'instant' })); await p.waitForTimeout(400);
  const reposo = await cajasGlobo(p);
  check('en reposo, ningún rótulo pisa a otro ni se sale, y los océanos quedan dentro del planeta', !!reposo && revisarCajas(reposo).length === 0, reposo && revisarCajas(reposo));
  check('en reposo se rotula el Atlántico, entero en el mar', !!reposo?.oceanos?.[1]);
  const cdp = await p.context().newCDPSession(p), centro = async () => { const b = await g.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  let [cx, cy] = await centro(); const y0 = await p.evaluate(() => scrollY);
  await deslizar(p, cdp, [cx, cy + 50], [cx, cy - 110]);
  const y1 = await p.evaluate(() => scrollY);
  check('deslizar en vertical sobre el globo desplaza la página', y1 - y0 > 60, { antes: y0, despues: y1 });
  check('y no gira el globo', await p.$eval('#globe .globo-centrar', b => b.hidden));
  await p.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y0); await p.waitForTimeout(400); [cx, cy] = await centro();
  await deslizar(p, cdp, [cx - 45, cy + 10], [cx + 45, cy + 10]); await p.waitForTimeout(600);
  const y2 = await p.evaluate(() => scrollY);
  check('deslizar en horizontal gira el globo sin mover la página', !(await p.$eval('#globe .globo-centrar', b => b.hidden)) && Math.abs(y2 - y0) < 4, { y0, y2 });
  const girado = await cajasGlobo(p);
  check('girado, ningún rótulo pisa a otro ni al botón «Centrar en Ecuador»', !!girado && revisarCajas(girado).length === 0, girado && revisarCajas(girado));
  await deslizar(p, cdp, [cx, cy + 50], [cx, cy - 110]);
  const y3 = await p.evaluate(() => scrollY);
  check('después de girarlo, la página se sigue desplazando sobre el globo', y3 - y2 > 60, { antes: y2, despues: y3 });
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

{
  grupo('globo · celular estrecho (320 px)');
  const p = await pagina({ ...MOVIL, viewport: { width: 320, height: 640 } });
  await abrirConCajas(p);
  const c = await cajasGlobo(p);
  check('los rótulos caben en el lienzo sin pisarse (Galápagos incluido)', !!c?.gal && revisarCajas(c).length === 0, c && revisarCajas(c));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

{
  grupo('globo · reposo');
  const p = await pagina(ESCRITORIO, contarCuadros);
  await p.goto(base, { waitUntil: 'load' });
  await p.evaluate(() => { document.querySelector('#globe').dataset.reposo = '4'; });
  await pulsar(p, await visibleTab(p, '#tratados'));
  await p.waitForSelector('#globe canvas'); await p.mouse.move(5, 5);
  await p.waitForTimeout(3000);
  const antes = await anim(p);
  await p.waitForTimeout(6500);
  await p.evaluate(() => { window.__globo = 0; }); await p.waitForTimeout(1000);
  check('sin interacción, el movimiento ambiental se apaga y no hay cuadros', antes === '1' && (await anim(p)) === '0' && (await p.evaluate(() => window.__globo)) === 0, { antes, cuadros: await p.evaluate(() => window.__globo) });
  const g = await (await p.$('#globe')).boundingBox();
  await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2, { steps: 4 }); await p.waitForTimeout(1500);
  check('al volver el cursor, se reanuda', (await anim(p)) === '1');
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

{
  grupo('globo · sin <canvas>');
  const p = await pagina(ESCRITORIO, () => { HTMLCanvasElement.prototype.getContext = () => null; });
  await p.goto(base + '#tratados', { waitUntil: 'load' });
  await p.waitForSelector('#globe .globo-texto li', { timeout: 8000 }).catch(() => {});
  const items = await p.$$eval('#globe .globo-texto li', l => l.map(x => x.textContent));
  check('se muestra la relación de conexiones en texto', items.length === 5 && items.every(t => /Quito → .+ km/.test(t)), items);
  check('la relación no queda oculta dentro de una imagen para los lectores de pantalla', await p.$eval('#globe', g => !g.hasAttribute('role') && !g.hasAttribute('aria-label')));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

{
  grupo('globo · el mapa no carga');
  const p = await pagina(ESCRITORIO);
  await p.route(/assets\/geo\/mundo\.json/, r => r.fulfill({ status: 503, body: '' }));
  await p.goto(base + '#tratados', { waitUntil: 'load' });
  await p.waitForSelector('#globe[data-geo="0"]', { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(3500);
  const a = await lienzo(p);
  check('el globo sigue con su retícula, los arcos y Quito', (await p.$eval('#globe', g => g.dataset.geo)) === '0' && a?.quito && a.color > 400, a);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

for (const [nombre, opciones, init] of [
  ['movimiento reducido del sistema', { ...MOVIL, reducedMotion: 'reduce' }, contarCuadros],
  ['movimiento reducido de Mi espacio', ESCRITORIO, () => { try { localStorage.setItem('lexv2.motion', '"reduce"'); } catch {} }]]) {
  grupo('globo · ' + nombre);
  const p = await pagina(opciones, init);
  await p.goto(base + '#tratados', { waitUntil: 'load' });
  await p.waitForSelector('#globe canvas');
  await p.waitForSelector('#globe[data-geo="1"]');
  await p.waitForTimeout(400);
  const a = await lienzo(p);
  check('el globo se ve completo desde el principio', a && a.quito && a.color > 400 && a.oro > 15, a);
  await p.waitForTimeout(1200);
  const b = await lienzo(p);
  check('no hay animación', (await anim(p)) !== '1' && JSON.stringify(a) === JSON.stringify(b));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

await fin();
