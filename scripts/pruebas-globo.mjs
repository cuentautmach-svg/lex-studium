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
  /* tolerancias estrechas: el arco de la OIT tiene un tono cercano al de su sede */
  const P = { quito: [230, 197, 122, 14], oit: [195, 135, 106, 5] }, S = {}; let color = 0;
  for (const q in P) S[q] = [[], []];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3], j = i / 4;
    for (const q in P) if (a > 250 && Math.abs(r - P[q][0]) < P[q][3] && Math.abs(g - P[q][1]) < P[q][3] && Math.abs(b - P[q][2]) < P[q][3]) { S[q][0].push(j % c.width); S[q][1].push(Math.floor(j / c.width)); }
    if (Math.max(r, g, b) - Math.min(r, g, b) > 45 && Math.max(r, g, b) > 120) color++;
  }
  /* mediana: algún píxel suelto del brillo de Quito puede caer en el tono de la OIT */
  const med = v => v.sort((a, b) => a - b)[v.length >> 1] / k, centro = ([x, y]) => x.length > 8 ? [med(x), med(y)] : null;
  return { quito: centro(S.quito), oit: centro(S.oit), color };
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
  await p.waitForTimeout(3500);
  const a = await lienzo(p);
  check('se dibuja y se anima', a && a.quito && a.color > 400 && (await anim(p)) === '1', a);
  await pulsar(p, '#orgs [data-org="CAN"]');
  await p.waitForTimeout(150);
  check('el filtro ilumina su organismo', (await p.$eval('#globe', g => g.dataset.resaltado)) === 'CAN');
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
  await p.waitForTimeout(400);
  const a = await lienzo(p);
  check('el globo se ve completo desde el principio', a && a.quito && a.color > 400, a);
  await p.waitForTimeout(1200);
  const b = await lienzo(p);
  check('no hay animación', (await anim(p)) !== '1' && JSON.stringify(a) === JSON.stringify(b));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

await fin();
